/**
 * What cigarettes, alcohol and short sleep did to this member's fitness, from their own logs.
 *
 * Each comparison splits the member's days into two groups and compares the averages:
 *  - Alcohol: the day after a drinking day vs. the day after an alcohol-free day (sleep that night,
 *    next-day workout, steps, mood, food and daily score).
 *  - Smoking: smoking days vs. smoke-free days (workout, steps, mood, stress, sleep that night).
 *  - Sleep: days after a short night (more than 1 h under goal) vs. days after a good night (within
 *    half an hour of goal or more): food eaten, workout, steps, mood, stress.
 * A comparison is shown only with at least 2 days in each group. It's the member's own pattern,
 * not proof of cause: the app says how many days each side is based on.
 */
import { addDays, formatDay, parseDay, prisma, round } from "./lib.js";
import { goalsFor, HEAVY_DRINKING_DAY, KCAL_PER_KG, loadDays, type DayStats } from "./analysis.js";

const MIN_PER_GROUP = 2;
const MIN_LIFE_PER_CIGARETTE = 20;

type Metric = { key: string; label: string; unit: string; digits: number; better: "higher" | "lower"; get: (d: DayStats) => number | null };

/** Smaller differences than these are normal day-to-day noise and aren't shown. */
const NOISE: Record<string, number> = { sleep: 0.3, score: 3, workout: 5, steps: 500, calories: 100, mood: 0.3, stress: 0.3 };

const M = {
  sleep: { key: "sleep", label: "Sleep that night", unit: "h", digits: 1, better: "higher" },
  score: { key: "score", label: "Daily health score", unit: "", digits: 0, better: "higher", get: (d: DayStats) => d.score },
  workout: { key: "workout", label: "Workout", unit: "min", digits: 0, better: "higher", get: (d: DayStats) => (d.hasData ? d.exerciseMin : null) },
  steps: { key: "steps", label: "Steps", unit: "", digits: 0, better: "higher", get: (d: DayStats) => d.steps },
  calories: { key: "calories", label: "Food eaten", unit: "kcal", digits: 0, better: "lower", get: (d: DayStats) => (d.calories > 0 ? d.calories : null) },
  mood: { key: "mood", label: "Mood (1–5)", unit: "", digits: 1, better: "higher", get: (d: DayStats) => d.mood },
  stress: { key: "stress", label: "Stress (1–5)", unit: "", digits: 1, better: "lower", get: (d: DayStats) => d.stress },
} as const;

export interface Comparison {
  key: string;
  label: string;
  unit: string;
  better: "higher" | "lower";
  /** The habit days (after drinking, smoking days, after short nights) */
  with: number;
  /** The other days */
  without: number;
  nWith: number;
  nWithout: number;
  diff: number;
  /** true when the habit days come out worse */
  worse: boolean;
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function compare(metric: Omit<Metric, "get">, pairs: { habit: boolean; value: number | null }[]): Comparison | null {
  const a = pairs.filter((p) => p.habit && p.value != null).map((p) => p.value!);
  const b = pairs.filter((p) => !p.habit && p.value != null).map((p) => p.value!);
  if (a.length < MIN_PER_GROUP || b.length < MIN_PER_GROUP) return null;
  const w = round(avg(a), metric.digits);
  const wo = round(avg(b), metric.digits);
  const diff = round(w - wo, metric.digits);
  return {
    key: metric.key,
    label: metric.label,
    unit: metric.unit,
    better: metric.better,
    with: w,
    without: wo,
    nWith: a.length,
    nWithout: b.length,
    diff,
    worse: metric.better === "higher" ? diff < 0 : diff > 0,
  };
}

const fmt = (n: number, unit: string) => `${Math.abs(n).toLocaleString("en-IN")}${unit ? (unit === "h" ? " h" : ` ${unit}`) : ""}`;

/** "you slept 1.2 h less" */
function sentence(c: Comparison, when: string) {
  const more = c.diff > 0;
  const what: Record<string, string> = {
    sleep: `you slept ${fmt(c.diff, "h")} ${more ? "more" : "less"}`,
    score: `your daily score was ${fmt(c.diff, "")} points ${more ? "higher" : "lower"}`,
    workout: `you trained ${fmt(c.diff, "min")} ${more ? "more" : "less"}`,
    steps: `you walked ${fmt(c.diff, "")} steps ${more ? "more" : "less"}`,
    calories: `you ate ${fmt(c.diff, "kcal")} ${more ? "more" : "less"}`,
    mood: `your mood was ${fmt(c.diff, "")} ${more ? "higher" : "lower"}`,
    stress: `your stress was ${fmt(c.diff, "")} ${more ? "higher" : "lower"}`,
  };
  return `${when} ${what[c.key]}.`;
}

export async function effects(userId: string, endDay: string, days: number) {
  const to = parseDay(endDay);
  const from = addDays(to, -(days - 1));
  const profile = await prisma.profile.findUnique({ where: { userId } });
  const goals = goalsFor(profile);
  // One extra day before, so the first day has a "night before"
  const all = await loadDays(userId, addDays(from, -1), to, goals);
  const window = all.slice(1);
  const logged = window.filter((d) => d.hasData);
  const next = (i: number) => all[i + 1]; // i indexes `all`

  // ---------- Alcohol: day D (drank or not) → night of D and day D+1 ----------
  const alcoholPairs = all.slice(0, -1).flatMap((d, i) => (d.hasData && i >= 1 ? [{ habit: d.standardDrinks > 0, d, n: next(i) }] : []));
  const alcohol = [
    compare(M.sleep, alcoholPairs.map((p) => ({ habit: p.habit, value: p.n.sleepHours }))),
    compare(M.score, alcoholPairs.map((p) => ({ habit: p.habit, value: p.n.score }))),
    compare(M.workout, alcoholPairs.map((p) => ({ habit: p.habit, value: M.workout.get(p.n) }))),
    compare(M.steps, alcoholPairs.map((p) => ({ habit: p.habit, value: p.n.steps }))),
    compare(M.calories, alcoholPairs.map((p) => ({ habit: p.habit, value: M.calories.get(p.n) }))),
    compare(M.mood, alcoholPairs.map((p) => ({ habit: p.habit, value: p.n.mood }))),
  ].filter((c): c is Comparison => !!c);

  // ---------- Smoking: same day, and the night after ----------
  const smokePairs = all.slice(1).flatMap((d, j) => (d.hasData ? [{ habit: d.cigarettes > 0, d, n: all[j + 2] as DayStats | undefined }] : []));
  const smoking = [
    compare(M.workout, smokePairs.map((p) => ({ habit: p.habit, value: M.workout.get(p.d) }))),
    compare(M.steps, smokePairs.map((p) => ({ habit: p.habit, value: p.d.steps }))),
    compare(M.mood, smokePairs.map((p) => ({ habit: p.habit, value: p.d.mood }))),
    compare(M.stress, smokePairs.map((p) => ({ habit: p.habit, value: p.d.stress }))),
    compare(M.sleep, smokePairs.map((p) => ({ habit: p.habit, value: p.n?.sleepHours ?? null }))),
  ].filter((c): c is Comparison => !!c);

  // ---------- Sleep: the night before day D ----------
  const g = goals.sleepGoalHours;
  const sleepPairs = window.flatMap((d) => {
    if (d.sleepHours == null) return [];
    if (d.sleepHours < g - 1) return [{ habit: true, d }];
    if (d.sleepHours >= g - 0.5) return [{ habit: false, d }];
    return [];
  });
  const sleep = [
    compare(M.calories, sleepPairs.map((p) => ({ habit: p.habit, value: M.calories.get(p.d) }))),
    compare(M.workout, sleepPairs.map((p) => ({ habit: p.habit, value: M.workout.get(p.d) }))),
    compare(M.steps, sleepPairs.map((p) => ({ habit: p.habit, value: p.d.steps }))),
    compare(M.mood, sleepPairs.map((p) => ({ habit: p.habit, value: p.d.mood }))),
    compare(M.stress, sleepPairs.map((p) => ({ habit: p.habit, value: p.d.stress }))),
  ].filter((c): c is Comparison => !!c);

  // ---------- Totals ----------
  const drinks = window.reduce((s, d) => s + d.standardDrinks, 0);
  const drinkingDays = window.filter((d) => d.standardDrinks > 0).length;
  const emptyKcal = Math.round(drinks * 70);
  const sticks = window.reduce((s, d) => s + d.cigarettes, 0);
  const tarMg = window.reduce((s, d) => s + d.tarMg, 0);
  const nicotineMg = window.reduce((s, d) => s + d.nicotineMg, 0);
  const nights = window.filter((d) => d.sleepHours != null);
  const debt = nights.reduce((s, d) => s + Math.max(0, g - d.sleepHours!), 0);

  // Weekly trend, oldest first
  const weeks: { from: string; drinks: number; cigarettes: number; sleepHours: number | null; score: number | null }[] = [];
  for (let i = 0; i < window.length; i += 7) {
    const wk = window.slice(i, i + 7);
    const sl = wk.filter((d) => d.sleepHours != null).map((d) => d.sleepHours!);
    const sc = wk.filter((d) => d.score != null).map((d) => d.score!);
    weeks.push({
      from: wk[0].date,
      drinks: round(wk.reduce((s, d) => s + d.standardDrinks, 0), 1),
      cigarettes: wk.reduce((s, d) => s + d.cigarettes, 0),
      sleepHours: sl.length ? round(avg(sl), 1) : null,
      score: sc.length ? Math.round(avg(sc)) : null,
    });
  }

  const say = (list: Comparison[], when: string) => list.filter((c) => Math.abs(c.diff) >= NOISE[c.key]).map((c) => ({ ...c, text: sentence(c, when) }));

  return {
    range: { from: formatDay(from), to: formatDay(to), days },
    daysLogged: logged.length,
    sleepGoalHours: g,
    alcohol: {
      total: round(drinks, 1),
      drinkingDays,
      heavyDays: window.filter((d) => d.standardDrinks >= HEAVY_DRINKING_DAY).length,
      emptyKcal,
      // The same calories as this much body fat, if not burned off
      fatKg: round(emptyKcal / KCAL_PER_KG, 2),
      comparisons: say(alcohol, "The day after drinking,"),
    },
    smoking: {
      total: sticks,
      smokingDays: window.filter((d) => d.cigarettes > 0).length,
      lifeLostMin: sticks * MIN_LIFE_PER_CIGARETTE,
      tarG: round(tarMg / 1000, 2),
      nicotineMg: round(nicotineMg, 0),
      comparisons: say(smoking, "On smoking days"),
    },
    sleep: {
      nights: nights.length,
      avgHours: nights.length ? round(avg(nights.map((d) => d.sleepHours!)), 1) : null,
      shortNights: nights.filter((d) => d.sleepHours! < g - 1).length,
      debtHours: round(debt, 1),
      comparisons: say(sleep, "After a short night"),
    },
    weeks,
  };
}
