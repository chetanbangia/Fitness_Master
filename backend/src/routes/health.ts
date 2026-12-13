/**
 * Apple Health sync endpoint. Accepts two formats:
 *
 * 1) Simple (what our iOS Shortcut sends):
 *    { "date": "2026-12-13", "steps": 8123, "distance_km": 5.4, "active_energy_kcal": 420,
 *      "flights": 12, "sleep_hours": 7.2, "weight_kg": 74.5, "exercise_minutes": 35 }
 *    Values may be numbers or strings like "8,123" (Shortcuts sometimes sends text).
 *
 * 2) "Health Auto Export" app REST format:
 *    { "data": { "metrics": [ { "name": "step_count", "units": "count",
 *        "data": [ { "date": "2026-12-13 00:00:00 +0530", "qty": 812 }, ... ] } ] } }
 *
 *    Workouts from the Fitness app come in `data.workouts`.
 *
 * Workouts (either format) become exercise entries marked as coming from the Fitness app.
 * Simple format: "workouts": [{ "name": "Outdoor Walk", "start": "2026-12-13 07:30",
 *   "duration_min": 32, "calories_kcal": 180, "distance_km": 3.1 }]
 *
 * Re-sending the same day overwrites that day's values, and the same workout is never added twice.
 *
 * Easiest setup: each person has a personal sync link, /health/sync/<key>. It needs no headers, and
 * values can also be sent in the query string with short names, so an iPhone Shortcut only has to
 * open one link:  /health/sync/<key>?steps=8123&km=5.4&kcal=420&floors=12&tz=Asia/Kolkata
 * Opening the link with no values (e.g. in Safari) just confirms it works.
 */
import os from "node:os";
import { Router, type Request, type Response } from "express";
import { ah, formatDay, HttpError, parseDay, prisma } from "../lib.js";
import { z } from "zod";
import { requireApiKey, requireMember, requireUser } from "../auth.js";

export const healthRouter = Router();

const METRICS = ["steps", "distance_km", "active_energy_kcal", "flights", "sleep_hours", "weight_kg", "exercise_minutes"] as const;
type Metric = (typeof METRICS)[number];

// Health Auto Export metric name -> our metric, and how to combine samples within a day
const HAE_MAP: Record<string, { metric: Metric; agg: "sum" | "last" }> = {
  step_count: { metric: "steps", agg: "sum" },
  walking_running_distance: { metric: "distance_km", agg: "sum" },
  active_energy: { metric: "active_energy_kcal", agg: "sum" },
  flights_climbed: { metric: "flights", agg: "sum" },
  apple_exercise_time: { metric: "exercise_minutes", agg: "sum" },
  sleep_analysis: { metric: "sleep_hours", agg: "sum" },
  weight_body_mass: { metric: "weight_kg", agg: "last" },
};

/** Short names accepted in the personal link, so a Shortcut URL stays readable. */
const ALIASES: Record<string, Metric> = {
  km: "distance_km",
  distance: "distance_km",
  kcal: "active_energy_kcal",
  move: "active_energy_kcal",
  active_kcal: "active_energy_kcal",
  floors: "flights",
  sleep: "sleep_hours",
  weight: "weight_kg",
  exercise: "exercise_minutes",
};

/** Today in the phone's time zone (sent as tz=Area/City), so late-night syncs land on the right day. */
function todayIn(tz: unknown): string {
  if (typeof tz === "string" && tz) {
    try {
      return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    } catch {
      /* unknown zone: fall back to the server date */
    }
  }
  return formatDay(new Date());
}

function toNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const n = Number(v.replace(/[,\s]/g, "").replace(/[^\d.\-]/g, ""));
    return v.trim() !== "" && Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Local calendar day from "2026-12-13 07:30:00 +0530" or ISO strings. */
function dayOf(s: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  return m ? m[1] : null;
}

function parseHealthAutoExport(body: any): Map<string, Partial<Record<Metric, number>>> {
  const byDay = new Map<string, Partial<Record<Metric, number>>>();
  for (const m of body?.data?.metrics ?? []) {
    const map = HAE_MAP[m?.name];
    if (!map) continue;
    const units = String(m.units ?? "").toLowerCase();
    for (const s of m.data ?? []) {
      const d = dayOf(String(s.date ?? ""));
      let v = toNumber(s.qty ?? s.totalSleep ?? s.asleep);
      if (!d || v == null) continue;
      if (map.metric === "active_energy_kcal" && units === "kj") v = v / 4.184;
      if (map.metric === "distance_km" && units === "mi") v = v * 1.60934;
      if (map.metric === "distance_km" && units === "m") v = v / 1000;
      if (map.metric === "weight_kg" && units === "lb") v = v * 0.453592;
      if (map.metric === "sleep_hours" && units === "min") v = v / 60;
      const day = byDay.get(d) ?? {};
      day[map.metric] = map.agg === "sum" ? (day[map.metric] ?? 0) + v : v;
      byDay.set(d, day);
    }
  }
  return byDay;
}

// ---------- Workouts ----------

interface Workout {
  key: string;
  day: string;
  name: string;
  durationMin: number;
  kcal: number | null;
  distanceKm: number | null;
}

/** A number, or a Health Auto Export quantity like { qty: 300, units: "kcal" }, converted to kcal / km. */
function quantity(v: unknown, kind: "energy" | "distance"): number | null {
  const obj = v && typeof v === "object" ? (v as { qty?: unknown; units?: unknown }) : null;
  let n = toNumber(obj ? obj.qty : v);
  if (n == null) return null;
  const units = String(obj?.units ?? "").toLowerCase();
  if (kind === "energy" && units === "kj") n = n / 4.184;
  if (kind === "distance" && units === "mi") n = n * 1.60934;
  if (kind === "distance" && units === "m") n = n / 1000;
  return n;
}

/** "2026-12-13 07:30:00 +0530" or ISO → epoch ms. */
function timeOf(s: string): number | null {
  const iso = s.trim().replace(" ", "T").replace(/\s*([+-]\d{2}):?(\d{2})$/, "$1:$2");
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

function parseWorkouts(list: unknown, fallbackDay: string, minutesField: boolean): Workout[] {
  if (!Array.isArray(list)) return [];
  const out: Workout[] = [];
  for (const w of list) {
    if (!w || typeof w !== "object") continue;
    const name = String(w.name ?? w.type ?? "Workout").trim().slice(0, 80) || "Workout";
    const start = typeof w.start === "string" ? w.start : "";
    const day = dayOf(start) ?? fallbackDay;
    // Simple format sends minutes; Health Auto Export sends seconds (or start/end)
    let minutes = minutesField ? toNumber(w.duration_min ?? w.duration) : (toNumber(w.duration) ?? 0) / 60;
    const s = start ? timeOf(start) : null;
    const e = typeof w.end === "string" ? timeOf(w.end) : null;
    if (!minutes && s != null && e != null && e > s) minutes = (e - s) / 60000;
    if (!minutes || minutes < 1 || minutes > 600) continue;
    out.push({
      key: "apple:" + String(w.id ?? `${start || day}|${name}`).slice(0, 150),
      day,
      name,
      durationMin: Math.round(minutes),
      kcal: quantity(w.calories_kcal ?? w.active_energy_kcal ?? w.activeEnergyBurned ?? w.activeEnergy ?? w.totalEnergy, "energy"),
      distanceKm: quantity(w.distance_km ?? w.distance, "distance"),
    });
  }
  return out;
}

async function saveWorkouts(userId: string, workouts: Workout[]) {
  if (!workouts.length) return 0;
  const profile = await prisma.profile.findUnique({ where: { userId } });
  const weight = profile?.weightKg ?? 70;
  for (const w of workouts) {
    // No calories from the phone? Estimate with a moderate MET of 5.
    const kcal = w.kcal ?? 5 * weight * (w.durationMin / 60);
    const perMin = kcal / w.durationMin;
    const data = {
      date: parseDay(w.day),
      name: w.name,
      durationMin: w.durationMin,
      intensity: perMin >= 10 ? "high" : perMin <= 4 ? "low" : "moderate",
      caloriesBurned: Math.round(kcal),
      notes: w.distanceKm ? `${Math.round(w.distanceKm * 100) / 100} km` : null,
    };
    await prisma.exerciseLog.upsert({
      where: { userId_externalId: { userId, externalId: w.key } },
      create: { userId, ...data, source: "apple", externalId: w.key },
      update: data,
    });
  }
  return workouts.length;
}

async function sync(req: Request, res: Response) {
  // Values can come in the JSON body, the query string of the personal link, or both
  const query: Record<string, unknown> = { ...(req.query as Record<string, unknown>) };
  delete query.key;
  const body: any = { ...query, ...(req.body && typeof req.body === "object" ? req.body : {}) };
  for (const [alias, metric] of Object.entries(ALIASES)) {
    if (body[metric] == null && body[alias] != null) body[metric] = body[alias];
  }
  let byDay: Map<string, Partial<Record<Metric, number>>>;
  let workouts: Workout[];
  const today = typeof body.date === "string" && dayOf(body.date) ? dayOf(body.date)! : todayIn(body.tz);

  if (body.data?.metrics || body.data?.workouts) {
    byDay = parseHealthAutoExport(body);
    workouts = parseWorkouts(body.data?.workouts, today, false);
  } else {
    workouts = parseWorkouts(body.workouts, today, true);
    const values: Partial<Record<Metric, number>> = {};
    for (const k of METRICS) {
      const v = toNumber(body[k]);
      if (v != null) values[k] = v;
    }
    byDay = new Map([[today, values]]);
  }

  const userId = req.user!.id;
  let saved = 0;
  for (const [day, values] of byDay) {
    const date = parseDay(day);
    for (const [metric, value] of Object.entries(values)) {
      if (value == null || value < 0) continue;
      await prisma.healthMetric.upsert({
        where: { userId_date_metric: { userId, date, metric } },
        create: { userId, date, metric, value },
        update: { value },
      });
      saved++;
    }
  }
  const workoutCount = await saveWorkouts(userId, workouts);

  if (saved === 0 && workoutCount === 0) {
    // Opening the personal link in a browser is a handy "does my link work?" check
    if (req.method === "GET") return linkWorks(req, res);
    throw new HttpError(400, "No health values found in the request");
  }

  await prisma.user.update({ where: { id: userId }, data: { lastSyncAt: new Date() } });
  res.json({ ok: true, saved, workouts: workoutCount, days: [...byDay.keys()] });
}

function linkWorks(req: Request, res: Response) {
  const name = req.user!.name;
  if (!req.accepts("html") || req.accepts(["json", "html"]) === "json") {
    return res.json({ ok: true, message: `This sync link works and belongs to ${name}. No values were sent, so nothing was saved.` });
  }
  const safe = name.replace(/[<>&"']/g, "");
  res.type("html").send(
    `<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>Vitals link works</title>` +
      `<body style="font:17px -apple-system,system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;background:#f2f2f7;color:#111;text-align:center">` +
      `<div style="background:#fff;border-radius:24px;padding:32px 28px;max-width:320px;box-shadow:0 10px 40px #0001">` +
      `<div style="width:64px;height:64px;margin:0 auto 16px;border-radius:50%;background:#34c759;color:#fff;font-size:34px;line-height:64px">&#10003;</div>` +
      `<h2 style="margin:0 0 8px">Your link works</h2><p style="margin:0;color:#666">This is ${safe}'s Vitals sync link. Your iPhone can send data to it.</p></div>`,
  );
}

healthRouter.post("/sync", requireApiKey, ah(sync));
healthRouter.post("/sync/:key", requireApiKey, ah(sync));
healthRouter.get("/sync/:key", requireApiKey, ah(sync));

/**
 * Import from the iPhone Health app's "Export All Health Data" file. The web app reads the export
 * on the phone and sends only daily totals and workouts here, in batches, as the logged-in member.
 */
const importSchema = z.object({
  days: z
    .array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        values: z.record(z.string(), z.number().nonnegative().finite()),
      }),
    )
    .max(400),
  workouts: z.array(z.record(z.string(), z.unknown())).max(3000).default([]),
});

healthRouter.post(
  "/import",
  requireUser,
  requireMember,
  ah(async (req, res) => {
    const body = importSchema.parse(req.body);
    const userId = req.user!.id;
    const known = new Set<string>(METRICS);
    const upserts = body.days.flatMap((d) => {
      const date = parseDay(d.date);
      return Object.entries(d.values)
        .filter(([metric]) => known.has(metric))
        .map(([metric, value]) =>
          prisma.healthMetric.upsert({
            where: { userId_date_metric: { userId, date, metric } },
            create: { userId, date, metric, value },
            update: { value },
          }),
        );
    });
    // One transaction per batch is much faster than a commit per value
    if (upserts.length) await prisma.$transaction(upserts);
    const workouts = await saveWorkouts(userId, parseWorkouts(body.workouts, formatDay(new Date()), true));
    if (upserts.length || workouts) await prisma.user.update({ where: { id: userId }, data: { lastSyncAt: new Date() } });
    res.json({ ok: true, saved: upserts.length, workouts, days: body.days.length });
  }),
);

/**
 * Development only: this computer's Wi-Fi addresses, so the Connect page can tell you
 * which address to open on your iPhone (an iPhone can't reach "localhost").
 */
healthRouter.get("/network", (_req, res) => {
  if (process.env.NODE_ENV === "production" || process.env.RENDER) return res.json({ addresses: [] });
  const addresses = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))
    .map((i) => i!.address);
  res.json({ addresses: [...new Set(addresses)] });
});
