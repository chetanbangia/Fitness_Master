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
 * Re-sending the same day overwrites that day's values (no duplicates).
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

healthRouter.post(
  "/sync",
  requireApiKey,
  ah(async (req, res) => {
    const body = req.body ?? {};
    let byDay: Map<string, Partial<Record<Metric, number>>>;

    if (body.data?.metrics) {
      byDay = parseHealthAutoExport(body);
    } else {
      const date = typeof body.date === "string" && body.date ? body.date.slice(0, 10) : formatDay(new Date());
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
    if (saved === 0) throw new HttpError(400, "No health values found in the request");

    await prisma.user.update({ where: { id: userId }, data: { lastSyncAt: new Date() } });
    res.json({ ok: true, saved, days: [...byDay.keys()] });
  }),
);
