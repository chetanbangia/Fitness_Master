import { Unzip, UnzipInflate } from "fflate";

/**
 * Reads the iPhone Health app's "Export All Health Data" file (export.zip, or the export.xml inside it)
 * right on the phone, and turns it into daily totals and workouts.
 *
 * The file can be hundreds of MB, so it is streamed: unzipped and read a piece at a time, keeping only
 * the few record types Vitals uses. Nothing but the daily totals ever leaves the phone.
 */

export interface ImportedDay {
  date: string;
  values: Partial<Record<Metric, number>>;
}
export interface ImportedWorkout {
  name: string;
  start: string;
  duration_min: number;
  calories_kcal?: number;
  distance_km?: number;
}
export interface HealthImport {
  days: ImportedDay[];
  workouts: ImportedWorkout[];
}

type Metric = "steps" | "distance_km" | "active_energy_kcal" | "flights" | "exercise_minutes" | "weight_kg";

const TYPES: Record<string, { metric: Metric; agg: "sum" | "last" }> = {
  HKQuantityTypeIdentifierStepCount: { metric: "steps", agg: "sum" },
  HKQuantityTypeIdentifierDistanceWalkingRunning: { metric: "distance_km", agg: "sum" },
  HKQuantityTypeIdentifierActiveEnergyBurned: { metric: "active_energy_kcal", agg: "sum" },
  HKQuantityTypeIdentifierFlightsClimbed: { metric: "flights", agg: "sum" },
  HKQuantityTypeIdentifierAppleExerciseTime: { metric: "exercise_minutes", agg: "sum" },
  HKQuantityTypeIdentifierBodyMass: { metric: "weight_kg", agg: "last" },
};

/** Health records come in the unit the phone is set to; Vitals stores km, kcal and kg. */
function toStandard(metric: Metric, unit: string, v: number): number {
  const u = unit.toLowerCase();
  if (metric === "distance_km") return u === "mi" ? v * 1.60934 : u === "m" ? v / 1000 : u === "ft" ? v * 0.0003048 : v;
  if (metric === "active_energy_kcal") return u === "kj" ? v / 4.184 : v; // "kcal" and "Cal" are the same
  if (metric === "weight_kg") return u === "lb" ? v * 0.453592 : u === "g" ? v / 1000 : v;
  return v;
}

function attr(line: string, name: string): string | undefined {
  const key = ` ${name}="`;
  const i = line.indexOf(key);
  if (i < 0) return undefined;
  const start = i + key.length;
  const end = line.indexOf('"', start);
  return end < 0 ? undefined : line.slice(start, end);
}

/** "HKWorkoutActivityTypeTraditionalStrengthTraining" → "Traditional Strength Training" */
function workoutName(type: string | undefined): string {
  const t = (type ?? "").replace(/^HKWorkoutActivityType/, "") || "Workout";
  return t.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2");
}

class Collector {
  /** day → metric → source → running total. Several sources (iPhone + Watch) count the same steps,
   *  so for each day the largest single source is used instead of adding them up. */
  private sums = new Map<string, Map<Metric, Map<string, number>>>();
  private lasts = new Map<string, Map<Metric, { at: string; value: number }>>();
  workouts: ImportedWorkout[] = [];
  private current: { w: ImportedWorkout } | null = null;

  constructor(
    private since: string,
    private until: string,
  ) {}

  line(line: string) {
    if (line.includes("<Record ")) return this.record(line);
    if (line.includes("<Workout ")) return this.workoutStart(line);
    if (this.current && line.includes("<WorkoutStatistics ")) return this.workoutStat(line);
    if (this.current && line.includes("</Workout>")) this.workoutEnd();
  }

  private inRange(day: string) {
    return day >= this.since && day <= this.until;
  }

  private record(line: string) {
    const type = attr(line, "type");
    const spec = type && TYPES[type];
    if (!spec) return;
    const start = attr(line, "startDate") ?? "";
    const day = start.slice(0, 10);
    if (!this.inRange(day)) return;
    const raw = Number(attr(line, "value"));
    if (!Number.isFinite(raw)) return;
    const value = toStandard(spec.metric, attr(line, "unit") ?? "", raw);
    if (spec.agg === "last") {
      const byMetric = this.lasts.get(day) ?? new Map();
      const prev = byMetric.get(spec.metric);
      if (!prev || start >= prev.at) byMetric.set(spec.metric, { at: start, value });
      this.lasts.set(day, byMetric);
      return;
    }
    const source = attr(line, "sourceName") ?? "?";
    const byMetric = this.sums.get(day) ?? new Map<Metric, Map<string, number>>();
    const bySource = byMetric.get(spec.metric) ?? new Map<string, number>();
    bySource.set(source, (bySource.get(source) ?? 0) + value);
    byMetric.set(spec.metric, bySource);
    this.sums.set(day, byMetric);
  }

  private workoutStart(line: string) {
    const start = attr(line, "startDate") ?? "";
    if (!this.inRange(start.slice(0, 10))) return;
    let minutes = Number(attr(line, "duration"));
    const unit = (attr(line, "durationUnit") ?? "min").toLowerCase();
    if (unit.startsWith("s")) minutes /= 60;
    if (unit.startsWith("h")) minutes *= 60;
    const w: ImportedWorkout = { name: workoutName(attr(line, "workoutActivityType")), start, duration_min: Math.round(minutes) };
    // Older exports put the totals on the Workout line itself
    const kcal = Number(attr(line, "totalEnergyBurned"));
    if (Number.isFinite(kcal) && kcal > 0) w.calories_kcal = toStandard("active_energy_kcal", attr(line, "totalEnergyBurnedUnit") ?? "", kcal);
    const dist = Number(attr(line, "totalDistance"));
    if (Number.isFinite(dist) && dist > 0) w.distance_km = toStandard("distance_km", attr(line, "totalDistanceUnit") ?? "", dist);
    this.current = { w };
    if (line.trimEnd().endsWith("/>")) this.workoutEnd();
  }

  private workoutStat(line: string) {
    const w = this.current!.w;
    const type = attr(line, "type") ?? "";
    const sum = Number(attr(line, "sum"));
    if (!Number.isFinite(sum)) return;
    const unit = attr(line, "unit") ?? "";
    if (type === "HKQuantityTypeIdentifierActiveEnergyBurned") w.calories_kcal = toStandard("active_energy_kcal", unit, sum);
    else if (/Distance/.test(type) && w.distance_km == null) w.distance_km = toStandard("distance_km", unit, sum);
  }

  private workoutEnd() {
    const w = this.current?.w;
    this.current = null;
    if (w && w.duration_min >= 1 && w.duration_min <= 600) this.workouts.push(w);
  }

  result(): HealthImport {
    const days = new Map<string, ImportedDay>();
    const dayOf = (d: string) => days.get(d) ?? days.set(d, { date: d, values: {} }).get(d)!;
    for (const [day, byMetric] of this.sums) {
      for (const [metric, bySource] of byMetric) dayOf(day).values[metric] = round(metric, Math.max(...bySource.values()));
    }
    for (const [day, byMetric] of this.lasts) {
      for (const [metric, { value }] of byMetric) dayOf(day).values[metric] = round(metric, value);
    }
    return { days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)), workouts: this.workouts };
  }
}

function round(metric: Metric, v: number) {
  return metric === "steps" || metric === "flights" ? Math.round(v) : Math.round(v * 100) / 100;
}

/** Splits decoded text into lines, carrying a partial line over to the next piece. */
class LineReader {
  private decoder = new TextDecoder();
  private rest = "";
  constructor(private onLine: (l: string) => void) {}
  push(bytes: Uint8Array, final = false) {
    const text = this.rest + this.decoder.decode(bytes, { stream: !final });
    const lines = text.split("\n");
    this.rest = final ? "" : lines.pop()!;
    for (const l of lines) this.onLine(l);
  }
}

/** Is this the main health data file inside the zip? (Its name is translated on non-English iPhones.) */
function isMainXml(name: string) {
  const parts = name.split("/").filter(Boolean);
  return parts.length <= 2 && /\.xml$/i.test(name) && !/cda/i.test(name);
}

export async function readHealthExport(
  file: { name: string; size: number; stream(): ReadableStream<Uint8Array> },
  { days = 365, onProgress }: { days?: number; onProgress?: (fraction: number) => void } = {},
): Promise<HealthImport & { foundData: boolean }> {
  const today = new Date();
  const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const since = new Date(today);
  since.setDate(since.getDate() - days + 1);
  const collector = new Collector(fmt(since), fmt(today));

  let foundXml = false;
  const isZip = /\.zip$/i.test(file.name);
  const lines = new LineReader((l) => collector.line(l));
  let unzip: Unzip | null = null;
  if (isZip) {
    unzip = new Unzip();
    unzip.register(UnzipInflate);
    unzip.onfile = (f) => {
      if (!isMainXml(f.name)) return;
      foundXml = true;
      const reader = new LineReader((l) => collector.line(l));
      f.ondata = (err, chunk, final) => {
        if (err) throw err;
        reader.push(chunk, final);
      };
      f.start();
    };
  } else {
    foundXml = true;
  }

  const stream = file.stream().getReader();
  let read = 0;
  for (;;) {
    const { done, value } = await stream.read();
    if (done) {
      if (unzip) unzip.push(new Uint8Array(0), true);
      else lines.push(new Uint8Array(0), true);
      break;
    }
    read += value.length;
    if (unzip) unzip.push(value);
    else lines.push(value);
    onProgress?.(file.size ? Math.min(1, read / file.size) : 0);
  }

  if (!foundXml) throw new Error("This file isn't a Health export. Pick the export.zip file the Health app saved.");
  const result = collector.result();
  return { ...result, foundData: result.days.length > 0 || result.workouts.length > 0 };
}
