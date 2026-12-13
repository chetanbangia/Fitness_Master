/**
 * Rule-based health analysis.
 *
 * Every day with any data gets a 0–100 score built from six components.
 * A component with no data that day is left out (null) and the remaining
 * weights are re-balanced, so not logging water doesn't wreck the score.
 *
 * Guidelines used (simplified, NOT medical advice):
 *  - Activity: WHO 150 min/week moderate activity (~30 min on 5 days)
 *  - Alcohol: 1 standard drink = 10 g alcohol; low-risk ≤ 10 standard drinks/week
 *  - Smoking: no safe level
 *  - Sleep: adults 7–9 h
 */
import { addDays, formatDay, parseDay, prisma, round } from "./lib.js";

export const WEIGHTS = {
  nutrition: 0.2,
  hydration: 0.1,
  activity: 0.25,
  sleep: 0.15,
  alcohol: 0.15,
  smoking: 0.15,
} as const;
export type Component = keyof typeof WEIGHTS;

export interface DayStats {
  date: string;
  hasData: boolean;
  score: number | null;
  components: Record<Component, number | null>;
  calories: number;
  protein: number;
  caloriesBurned: number;
  waterMl: number;
  standardDrinks: number;
  cigarettes: number;
  exerciseMin: number;
  steps: number | null;
  sleepHours: number | null;
  mood: number | null;
  stress: number | null;
  weightKg: number | null;
}

interface Goals {
  calorieGoal: number;
  stepGoal: number;
  waterGoalMl: number;
  sleepGoalHours: number;
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));

function nutritionScore(cal: number, goal: number) {
  if (cal <= 0) return null;
  const ratio = cal / goal;
  // Eating under goal is penalised more gently than over (people often forget to log a snack)
  if (ratio < 1) {
    const dev = 1 - ratio;
    return dev <= 0.15 ? 100 : clamp(100 - ((dev - 0.15) / 0.45) * 100);
  }
  const dev = ratio - 1;
  return dev <= 0.1 ? 100 : clamp(100 - ((dev - 0.1) / 0.4) * 100);
}
function hydrationScore(ml: number, goal: number, logged: boolean) {
  return logged ? clamp((ml / goal) * 100) : null;
}
function activityScore(exerciseMin: number, steps: number | null, stepGoal: number) {
  const ex = clamp((exerciseMin / 30) * 100);
  if (steps == null) return ex;
  const st = clamp((steps / stepGoal) * 100);
  // Whichever is better counts more: a long walk day or a gym day are both "active"
  return round(Math.max(ex, st) * 0.7 + Math.min(ex, st) * 0.3, 0);
}
function sleepScore(h: number | null, goal: number) {
  if (h == null) return null;
  const low = goal - 0.5;
  const high = goal + 1.5;
  if (h >= low && h <= high) return 100;
  const off = h < low ? low - h : h - high;
  return clamp(100 - off * 25);
}
function alcoholScore(sd: number) {
  if (sd <= 0) return 100;
  if (sd <= 1) return 80;
  if (sd <= 2) return 60;
  if (sd <= 4) return 35;
  return 10;
}
function smokingScore(c: number) {
  if (c <= 0) return 100;
  if (c <= 2) return 60;
  if (c <= 5) return 40;
  if (c <= 10) return 20;
  return 0;
}

function weightedScore(c: Record<Component, number | null>) {
  let sum = 0;
  let w = 0;
  for (const k of Object.keys(WEIGHTS) as Component[]) {
    const v = c[k];
    if (v == null) continue;
    sum += v * WEIGHTS[k];
    w += WEIGHTS[k];
  }
  return w === 0 ? null : Math.round(sum / w);
}

async function loadDays(userId: string, from: Date, to: Date, goals: Goals): Promise<DayStats[]> {
  const where = { userId, date: { gte: from, lte: to } };
  const [food, drinks, alcohol, smoking, exercise, other, checkins, metrics] = await Promise.all([
    prisma.foodLog.findMany({ where }),
    prisma.drinkLog.findMany({ where }),
    prisma.alcoholLog.findMany({ where }),
    prisma.smokingLog.findMany({ where }),
    prisma.exerciseLog.findMany({ where }),
    prisma.otherActivity.findMany({ where, select: { date: true } }),
    prisma.checkin.findMany({ where }),
    prisma.healthMetric.findMany({ where }),
  ]);

  const out: DayStats[] = [];
  for (let d = new Date(from); d <= to; d = addDays(d, 1)) {
    const key = formatDay(d);
    const on = <T extends { date: Date }>(rows: T[]) => rows.filter((r) => formatDay(r.date) === key);

    const f = on(food);
    const dr = on(drinks);
    const al = on(alcohol);
    const sm = on(smoking);
    const ex = on(exercise);
    const ck = on(checkins)[0];
    const mt = Object.fromEntries(on(metrics).map((m) => [m.metric, m.value])) as Record<string, number>;

    const calories = f.reduce((s, r) => s + r.calories, 0);
    const waterMl = dr.filter((r) => r.type !== "soft_drink").reduce((s, r) => s + r.quantityMl, 0);
    const standardDrinks = al.reduce((s, r) => s + r.standardDrinks, 0);
    const cigarettes = sm.reduce((s, r) => s + r.count, 0);
    const manualExercise = ex.reduce((s, r) => s + r.durationMin, 0);
    // Manual gym logs and iPhone workouts often describe the same session: take the larger, don't add
    const exerciseMin = Math.max(manualExercise, mt.exercise_minutes ?? 0);
    const steps = mt.steps ?? null;
    const sleepHours = ck?.sleepHours ?? mt.sleep_hours ?? null;

    const hasData =
      f.length + dr.length + al.length + sm.length + ex.length + on(other).length + on(metrics).length > 0 || !!ck;

    const components: Record<Component, number | null> = hasData
      ? {
          nutrition: nutritionScore(calories, goals.calorieGoal),
          hydration: hydrationScore(waterMl, goals.waterGoalMl, dr.length > 0),
          activity: activityScore(exerciseMin, steps, goals.stepGoal),
          sleep: sleepScore(sleepHours, goals.sleepGoalHours),
          alcohol: alcoholScore(standardDrinks),
          smoking: smokingScore(cigarettes),
        }
      : { nutrition: null, hydration: null, activity: null, sleep: null, alcohol: null, smoking: null };

    for (const k of Object.keys(components) as Component[]) {
      if (components[k] != null) components[k] = Math.round(components[k]!);
    }

    out.push({
      date: key,
      hasData,
      score: hasData ? weightedScore(components) : null,
      components,
      calories: round(calories, 0),
      protein: round(f.reduce((s, r) => s + r.protein, 0), 0),
      // iPhone "active energy" already includes logged workouts, so take the larger of the two
      caloriesBurned: round(Math.max(ex.reduce((s, r) => s + r.caloriesBurned, 0), mt.active_energy_kcal ?? 0), 0),
      waterMl: round(waterMl, 0),
      standardDrinks: round(standardDrinks, 1),
      cigarettes,
      exerciseMin: round(exerciseMin, 0),
      steps: steps == null ? null : Math.round(steps),
      sleepHours: sleepHours == null ? null : round(sleepHours, 1),
      mood: ck?.mood ?? null,
      stress: ck?.stress ?? null,
      weightKg: ck?.weightKg ?? mt.weight_kg ?? null,
    });
  }
  return out;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

function summarize(days: DayStats[]) {
  const logged = days.filter((d) => d.hasData);
  const comp = {} as Record<Component, number | null>;
  for (const k of Object.keys(WEIGHTS) as Component[]) {
    const v = avg(logged.map((d) => d.components[k]).filter((x): x is number => x != null));
    comp[k] = v == null ? null : Math.round(v);
  }
  const score = avg(logged.map((d) => d.score).filter((x): x is number => x != null));
  const perWeek = (n: number) => round((n / days.length) * 7, 1);
  const nn = (xs: (number | null)[]) => xs.filter((x): x is number => x != null);
  const r = (n: number | null, digits = 0) => (n == null ? null : round(n, digits));
  return {
    score: score == null ? null : Math.round(score),
    components: comp,
    daysLogged: logged.length,
    totals: {
      standardDrinks: round(sum(days.map((d) => d.standardDrinks)), 1),
      cigarettes: sum(days.map((d) => d.cigarettes)),
      exerciseMin: round(sum(days.map((d) => d.exerciseMin)), 0),
      caloriesBurned: round(sum(days.map((d) => d.caloriesBurned)), 0),
    },
    perWeek: {
      standardDrinks: perWeek(sum(days.map((d) => d.standardDrinks))),
      cigarettes: perWeek(sum(days.map((d) => d.cigarettes))),
      exerciseMin: perWeek(sum(days.map((d) => d.exerciseMin))),
    },
    averages: {
      calories: r(avg(nn(logged.map((d) => (d.calories > 0 ? d.calories : null))))),
      waterMl: r(avg(nn(logged.map((d) => (d.waterMl > 0 ? d.waterMl : null))))),
      steps: r(avg(nn(days.map((d) => d.steps)))),
      sleepHours: r(avg(nn(days.map((d) => d.sleepHours))), 1),
      mood: r(avg(nn(days.map((d) => d.mood))), 1),
      stress: r(avg(nn(days.map((d) => d.stress))), 1),
    },
    drinkingDays: days.filter((d) => d.standardDrinks > 0).length,
    smokingDays: days.filter((d) => d.cigarettes > 0).length,
    activeDays: days.filter((d) => d.exerciseMin >= 20).length,
  };
}

type Insight = { tone: "good" | "warn" | "info"; title: string; text: string };

function buildInsights(
  days: DayStats[],
  cur: ReturnType<typeof summarize>,
  prev: ReturnType<typeof summarize>,
  goals: Goals,
): Insight[] {
  const out: Insight[] = [];
  const n = days.length;
  if (cur.daysLogged === 0) {
    return [{ tone: "info", title: "No data yet", text: "Start logging your meals, drinks and workouts to see your analysis." }];
  }

  // Alcohol
  if (cur.totals.standardDrinks === 0) {
    out.push({ tone: "good", title: "Alcohol-free", text: `No alcohol in the last ${n} days. Your liver and sleep thank you.` });
  } else {
    const wk = cur.perWeek.standardDrinks;
    out.push({
      tone: wk > 10 ? "warn" : "info",
      title: "Alcohol",
      text:
        `${cur.totals.standardDrinks} standard drinks on ${cur.drinkingDays} of ${n} days (≈${wk}/week). ` +
        (wk > 10
          ? "That's above the low-risk limit of 10 per week. Try adding more alcohol-free days."
          : "Within the low-risk limit, but less is always better."),
    });
  }

  // Smoking
  if (cur.totals.cigarettes > 0) {
    const diff = cur.totals.cigarettes - prev.totals.cigarettes;
    out.push({
      tone: diff < 0 ? "good" : "warn",
      title: "Smoking",
      text:
        `${cur.totals.cigarettes} cigarettes in ${n} days (≈${round(cur.totals.cigarettes / n, 1)}/day). ` +
        (prev.totals.cigarettes > 0
          ? diff < 0
            ? `That's ${-diff} fewer than the previous period. Keep cutting down!`
            : diff > 0
              ? `That's ${diff} more than the previous period.`
              : "Same as the previous period."
          : "There is no safe level of smoking. Cutting down even a few a day helps."),
    });
  } else if (prev.totals.cigarettes > 0) {
    out.push({ tone: "good", title: "Smoke-free", text: `No cigarettes this period, down from ${prev.totals.cigarettes}. Great work!` });
  }

  // Activity
  const exWeek = cur.perWeek.exerciseMin;
  out.push({
    tone: exWeek >= 150 ? "good" : "warn",
    title: "Exercise",
    text:
      exWeek >= 150
        ? `≈${exWeek} active minutes per week, meeting the WHO target of 150. ${cur.activeDays} active days.`
        : `≈${exWeek} active minutes per week. The WHO recommends at least 150 (e.g. 30 min × 5 days).`,
  });
  if (cur.averages.steps != null) {
    out.push({
      tone: cur.averages.steps >= goals.stepGoal ? "good" : "info",
      title: "Steps",
      text: `Average ${cur.averages.steps.toLocaleString("en-IN")} steps/day (goal ${goals.stepGoal.toLocaleString("en-IN")}).`,
    });
  }

  // Sleep
  if (cur.averages.sleepHours != null) {
    const s = cur.averages.sleepHours;
    out.push({
      tone: s >= 7 && s <= 9 ? "good" : "warn",
      title: "Sleep",
      text: `Average ${s} h per night. ${s < 7 ? "Adults need 7–9 h; short sleep affects mood, weight and recovery." : s > 9 ? "Consistently sleeping over 9 h can be a sign of poor sleep quality." : "Right in the healthy 7–9 h range."}`,
    });
  }

  // Alcohol → next night's sleep correlation
  const afterDrink: number[] = [];
  const afterNone: number[] = [];
  days.forEach((d, i) => {
    const next = days[i + 1];
    if (!next || next.sleepHours == null) return;
    (d.standardDrinks > 0 ? afterDrink : afterNone).push(next.sleepHours);
  });
  if (afterDrink.length >= 2 && afterNone.length >= 2) {
    const diff = round(avg(afterNone)! - avg(afterDrink)!, 1);
    if (Math.abs(diff) >= 0.3) {
      out.push({
        tone: diff > 0 ? "warn" : "info",
        title: "Alcohol & sleep",
        text:
          diff > 0
            ? `After drinking days you sleep ${diff} h less on average.`
            : `Your sleep after drinking days is ${-diff} h longer, but alcohol still lowers sleep quality.`,
      });
    }
  }

  // Exercise → mood
  const moodEx = days.filter((d) => d.mood != null && d.exerciseMin >= 20).map((d) => d.mood!);
  const moodNo = days.filter((d) => d.mood != null && d.exerciseMin < 20).map((d) => d.mood!);
  if (moodEx.length >= 2 && moodNo.length >= 2) {
    const diff = round(avg(moodEx)! - avg(moodNo)!, 1);
    if (diff >= 0.3) {
      out.push({ tone: "good", title: "Exercise & mood", text: `Your mood is ${diff} points higher on days you exercise.` });
    }
  }

  // Nutrition
  if (cur.averages.calories != null) {
    const ratio = cur.averages.calories / goals.calorieGoal;
    out.push({
      tone: ratio > 1.15 || ratio < 0.7 ? "warn" : "good",
      title: "Calories",
      text:
        `Average ${cur.averages.calories} kcal/day on logged days (goal ${goals.calorieGoal}). ` +
        (ratio > 1.15 ? "Consistently above your goal." : ratio < 0.7 ? "Well below your goal; make sure you're logging every meal." : "Close to your goal."),
    });
  }

  // Hydration
  if (cur.averages.waterMl != null && cur.averages.waterMl < goals.waterGoalMl * 0.8) {
    out.push({
      tone: "warn",
      title: "Hydration",
      text: `Average ${cur.averages.waterMl} ml fluids/day, below your ${goals.waterGoalMl} ml goal.`,
    });
  }

  // Consistency
  if (cur.daysLogged < n * 0.6) {
    out.push({
      tone: "info",
      title: "Logging",
      text: `You logged on ${cur.daysLogged} of ${n} days. More complete logs give a more accurate analysis.`,
    });
  }

  return out;
}

export async function analyze(userId: string, endDay: string, days: number) {
  const to = parseDay(endDay);
  const from = addDays(to, -(days - 1));
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));

  const profile = await prisma.profile.findUnique({ where: { userId } });
  const goals: Goals = {
    calorieGoal: profile?.calorieGoal ?? 2000,
    stepGoal: profile?.stepGoal ?? 8000,
    waterGoalMl: profile?.waterGoalMl ?? 2500,
    sleepGoalHours: profile?.sleepGoalHours ?? 7.5,
  };

  const [cur, prev] = await Promise.all([loadDays(userId, from, to, goals), loadDays(userId, prevFrom, prevTo, goals)]);
  const curSum = summarize(cur);
  const prevSum = summarize(prev);

  return {
    range: { from: formatDay(from), to: formatDay(to), days },
    goals,
    days: cur,
    summary: curSum,
    previous: { score: prevSum.score, totals: prevSum.totals, daysLogged: prevSum.daysLogged },
    insights: buildInsights(cur, curSum, prevSum, goals),
  };
}
