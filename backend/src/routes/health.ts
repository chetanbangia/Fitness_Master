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
 */
import { Router } from "express";
import { ah, formatDay, HttpError, parseDay, prisma } from "../lib.js";
import { requireApiKey } from "../auth.js";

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

healthRouter.post(
  "/sync",
  requireApiKey,
  ah(async (req, res) => {
    const body = req.body ?? {};
    let byDay: Map<string, Partial<Record<Metric, number>>>;
    let workouts: Workout[];
    const today = typeof body.date === "string" && dayOf(body.date) ? dayOf(body.date)! : formatDay(new Date());

    if (body.data?.metrics || body.data?.workouts) {
      byDay = parseHealthAutoExport(body);
      workouts = parseWorkouts(body.data?.workouts, today, false);
    } else {
      workouts = parseWorkouts(body.workouts, today, true);
      const date = today;
      const values: Partial<Record<Metric, number>> = {};
      for (const k of METRICS) {
        const v = toNumber(body[k]);
        if (v != null) values[k] = v;
      }
      byDay = new Map([[date, values]]);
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
    if (saved === 0 && workoutCount === 0) throw new HttpError(400, "No health values found in the request");

    await prisma.user.update({ where: { id: userId }, data: { lastSyncAt: new Date() } });
    res.json({ ok: true, saved, workouts: workoutCount, days: [...byDay.keys()] });
  }),
);
