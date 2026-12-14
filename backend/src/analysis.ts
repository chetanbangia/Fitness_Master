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
 *  - Protein: ICMR-NIN 2020 RDA ≈ 0.83 g per kg body weight (more if training hard)
 *  - Energy: Mifflin-St Jeor BMR × 1.2 + logged/iPhone active calories ≈ daily burn;
 *    ~7700 kcal ≈ 1 kg body weight
 *  - Heavy drinking day: ≥ 6 standard drinks (60 g alcohol, WHO "heavy episodic")
 */
import { addDays, formatDay, parseDay, prisma, round } from "./lib.js";
import { sessionCalories, sessionMet, sessionMinutes } from "./workouts.js";
import { targetsFor } from "./targets.js";
import { FORMATS } from "./cigarettes.js";
import { addMicros, asMicros, MICRO_LABEL, MICRO_RDA, MICRO_UNIT, microTarget, SODIUM_LIMIT_MG, type MicroKey, type Micros } from "./micros.js";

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
  carbs: number;
  fat: number;
  caloriesBurned: number;
  waterMl: number;
  standardDrinks: number;
  cigarettes: number;
  /** Tar and blood nicotine from cigarettes and bidis that day (per-stick values of what was logged). */
  tarMg: number;
  nicotineMg: number;
  exerciseMin: number;
  steps: number | null;
  sleepHours: number | null;
  mood: number | null;
  stress: number | null;
  weightKg: number | null;
  /** Vitamins, minerals, fibre and sodium from the food logged that day (what is known). */
  micros: Micros | null;
  /** Share of the day's food entries that carry vitamin and mineral values (0-1); null with no food. */
  microCoverage: number | null;
}

export interface Goals {
  calorieGoal: number;
  stepGoal: number;
  waterGoalMl: number;
  sleepGoalHours: number;
  /** Daily protein target in grams; null when body weight is unknown. */
  proteinG: number | null;
  /** Grams of protein per kg the target is based on. */
  proteinPerKg: number;
  /** For the vitamin and mineral targets, which differ for men and women. */
  gender: string | null;
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));

export const HEAVY_DRINKING_DAY = 6; // standard drinks
export const KCAL_PER_KG = 7700;

export function nutritionScore(cal: number, goal: number, protein: number, proteinGoal: number | null) {
  if (cal <= 0) return null;
  const ratio = cal / goal;
  let calScore: number;
  // Eating under goal is penalised more gently than over (people often forget to log a snack)
  if (ratio < 1) {
    const dev = 1 - ratio;
    calScore = dev <= 0.15 ? 100 : clamp(100 - ((dev - 0.15) / 0.45) * 100);
  } else {
    const dev = ratio - 1;
    calScore = dev <= 0.1 ? 100 : clamp(100 - ((dev - 0.1) / 0.4) * 100);
  }
  if (!proteinGoal) return calScore;
  // Quality, not just quantity: a quarter of the nutrition score is hitting the protein target
  return calScore * 0.75 + clamp((protein / proteinGoal) * 100) * 0.25;
}

/** Mifflin-St Jeor resting energy, kcal/day. Needs age, height, weight; gender "other" uses the midpoint. */
export function bmr(p: { age: number | null; gender: string | null; heightCm: number | null; weightKg: number | null } | null) {
  if (!p?.age || !p.heightCm || !p.weightKg) return null;
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  return Math.round(base + (p.gender === "male" ? 5 : p.gender === "female" ? -161 : -78));
}
export function hydrationScore(ml: number, goal: number, logged: boolean) {
  return logged ? clamp((ml / goal) * 100) : null;
}
export function activityScore(exerciseMin: number, steps: number | null, stepGoal: number) {
  const ex = clamp((exerciseMin / 30) * 100);
  if (steps == null) return ex;
  const st = clamp((steps / stepGoal) * 100);
  // Whichever is better counts more: a long walk day or a gym day are both "active"
  return round(Math.max(ex, st) * 0.7 + Math.min(ex, st) * 0.3, 0);
}
export function sleepScore(h: number | null, goal: number) {
  if (h == null) return null;
  const low = goal - 0.5;
  const high = goal + 1.5;
  if (h >= low && h <= high) return 100;
  const off = h < low ? low - h : h - high;
  return clamp(100 - off * 25);
}
export function alcoholScore(sd: number) {
  if (sd <= 0) return 100;
  if (sd <= 1) return 80;
  if (sd <= 2) return 60;
  if (sd <= 4) return 35;
  return 10;
}
export function smokingScore(c: number) {
  if (c <= 0) return 100;
  if (c <= 2) return 60;
  if (c <= 5) return 40;
  if (c <= 10) return 20;
  return 0;
}

export function weightedScore(c: Record<Component, number | null>) {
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

export async function loadDays(userId: string, from: Date, to: Date, goals: Goals): Promise<DayStats[]> {
  const where = { userId, date: { gte: from, lte: to } };
  const [food, drinks, alcohol, smoking, exercise, other, checkins, metrics, sessions, profile] = await Promise.all([
    prisma.foodLog.findMany({ where }),
    prisma.drinkLog.findMany({ where }),
    prisma.alcoholLog.findMany({ where }),
    prisma.smokingLog.findMany({ where }),
    prisma.exerciseLog.findMany({ where }),
    prisma.otherActivity.findMany({ where, select: { date: true } }),
    prisma.checkin.findMany({ where }),
    prisma.healthMetric.findMany({ where }),
    prisma.workoutSession.findMany({ where }),
    prisma.profile.findUnique({ where: { userId }, select: { weightKg: true } }),
  ]);
  const weightKg = profile?.weightKg ?? 70;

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
    // Fluids: drinks, plus juices logged with their nutrition (as food)
    const waterMl = dr.filter((r) => r.type !== "soft_drink").reduce((s, r) => s + r.quantityMl, 0) + f.reduce((s, r) => s + (r.fluidMl ?? 0), 0);
    const foodMicros = f.map((r) => asMicros(r.micros));
    const standardDrinks = al.reduce((s, r) => s + r.standardDrinks, 0);
    const cigarettes = sm.reduce((s, r) => s + r.count, 0);
    // Older logs have no product: count them as a king-size cigarette or a bidi
    const sticks = sm.filter((r) => r.type === "cigarette" || r.type === "bidi");
    const fallback = (r: (typeof sm)[number]) => (r.type === "bidi" ? FORMATS.bidi : FORMATS.king);
    const tarMg = sticks.reduce((s, r) => s + r.count * (r.tarMg ?? fallback(r).tarMg), 0);
    const nicotineMg = sticks.reduce((s, r) => s + r.count * (r.nicotineMg ?? fallback(r).nicotineMg), 0);
    // Timed activities (cardio, sports, yoga) plus gym sessions (arrived to left; gym exercises have no time of their own)
    const gym = on(sessions)
      .map((x) => sessionMinutes(x))
      .filter((m): m is number => m != null);
    const gymMin = gym.reduce((s, m) => s + m, 0);
    const gymKcal = gymMin ? sessionCalories(gymMin, sessionMet(ex), weightKg) : 0;
    const manualExercise = ex.reduce((s, r) => s + (r.durationMin ?? 0), 0) + gymMin;
    // Manual gym logs and iPhone workouts often describe the same session: take the larger, don't add
    const exerciseMin = Math.max(manualExercise, mt.exercise_minutes ?? 0);
    const steps = mt.steps ?? null;
    const sleepHours = ck?.sleepHours ?? mt.sleep_hours ?? null;

    const hasData =
      f.length + dr.length + al.length + sm.length + ex.length + on(other).length + on(metrics).length + gym.length > 0 || !!ck;

    const components: Record<Component, number | null> = hasData
      ? {
          nutrition: nutritionScore(calories, goals.calorieGoal, f.reduce((s, r) => s + r.protein, 0), goals.proteinG),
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
      carbs: round(f.reduce((s, r) => s + r.carbs, 0), 0),
      fat: round(f.reduce((s, r) => s + r.fat, 0), 0),
      // iPhone "active energy" already includes logged workouts, so take the larger of the two
      caloriesBurned: round(Math.max(ex.reduce((s, r) => s + r.caloriesBurned, 0) + gymKcal, mt.active_energy_kcal ?? 0), 0),
      waterMl: round(waterMl, 0),
      standardDrinks: round(standardDrinks, 1),
      cigarettes,
      tarMg: round(tarMg, 0),
      nicotineMg: round(nicotineMg, 1),
      exerciseMin: round(exerciseMin, 0),
      steps: steps == null ? null : Math.round(steps),
      sleepHours: sleepHours == null ? null : round(sleepHours, 1),
      mood: ck?.mood ?? null,
      stress: ck?.stress ?? null,
      weightKg: ck?.weightKg ?? mt.weight_kg ?? null,
      micros: addMicros(foodMicros),
      microCoverage: f.length ? round(foodMicros.filter(Boolean).length / f.length, 2) : null,
    });
  }
  return out;
}

/** Consecutive logged days ending at the last day (today not logged yet doesn't break it). */
function loggingStreak(days: DayStats[]) {
  let i = days.length - 1;
  if (i >= 0 && !days[i].hasData) i--;
  let n = 0;
  for (; i >= 0 && days[i].hasData; i--) n++;
  return n;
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
      tarMg: round(sum(days.map((d) => d.tarMg)), 0),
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
      protein: r(avg(nn(logged.map((d) => (d.calories > 0 ? d.protein : null))))),
      waterMl: r(avg(nn(logged.map((d) => (d.waterMl > 0 ? d.waterMl : null))))),
      steps: r(avg(nn(days.map((d) => d.steps)))),
      sleepHours: r(avg(nn(days.map((d) => d.sleepHours))), 1),
      mood: r(avg(nn(days.map((d) => d.mood))), 1),
      stress: r(avg(nn(days.map((d) => d.stress))), 1),
    },
    drinkingDays: days.filter((d) => d.standardDrinks > 0).length,
    heavyDrinkingDays: days.filter((d) => d.standardDrinks >= HEAVY_DRINKING_DAY).length,
    streak: loggingStreak(days),
    smokingDays: days.filter((d) => d.cigarettes > 0).length,
    activeDays: days.filter((d) => d.exerciseMin >= 20).length,
  };
}

type Insight = { tone: "good" | "warn" | "info"; title: string; text: string };

/** Everyday Indian sources, for the advice when a nutrient runs low. */
const MICRO_SOURCES: Partial<Record<MicroKey, string>> = {
  calcium: "curd, milk, paneer, ragi, til (sesame)",
  magnesium: "bajra, ragi, rajma, chana, almonds, peanuts, pumpkin and flax seeds",
  iron: "dal, chana, rajma, palak and other greens, bajra, jaggery; with lemon or amla to absorb it",
  zinc: "chana, rajma, pumpkin seeds, cashews, eggs, chicken",
  potassium: "bananas, coconut water, potatoes, dal, curd",
  vitA: "carrots, papaya, mango, palak, methi",
  vitC: "amla, guava, oranges, mosambi, lemon",
  vitD: "mostly sunlight (15-20 min of midday sun on the arms); eggs and fish add a little",
  folate: "dal, chana, rajma, palak, methi, sprouts",
  b12: "milk, curd, paneer, eggs, fish, chicken; vegetarians often need a supplement (ask a doctor)",
  b1: "whole wheat atta, dal, peanuts",
  b2: "milk, curd, eggs, almonds",
  b3: "peanuts, chicken, fish, whole grains",
  b6: "bananas, chana, potatoes, chicken",
  selenium: "eggs, fish, whole wheat, sunflower seeds",
};

/**
 * Vitamins and minerals over the period, on days where the food logged is mostly from sources with these
 * values (3 in 4 entries) and is about a full day (at least half the calorie goal).
 */
function microInsight(days: DayStats[], goals: Goals): Insight | null {
  const full = days.filter((d) => d.micros && (d.microCoverage ?? 0) >= 0.75 && d.calories >= goals.calorieGoal * 0.5);
  if (full.length < 2) return null;
  const avgOf = (k: MicroKey) => {
    const v = full.map((d) => d.micros![k]).filter((x): x is number => x != null);
    return v.length >= full.length / 2 ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const fmt = (v: number) => (v >= 100 ? Math.round(v).toLocaleString("en-IN") : v >= 10 ? Math.round(v).toString() : String(round(v, 1)));
  const low: string[] = [];
  const tips: string[] = [];
  for (const k of Object.keys(MICRO_RDA) as (keyof typeof MICRO_RDA)[]) {
    const a = avgOf(k);
    const t = microTarget(k, goals.gender);
    if (a == null || a >= t * 0.6) continue;
    low.push(`${MICRO_LABEL[k].replace(/ \(.*\)/, "")} ${fmt(a)} of ${fmt(t)} ${MICRO_UNIT[k]}`);
    if (MICRO_SOURCES[k] && tips.length < 3) tips.push(`${MICRO_LABEL[k].replace(/ \(.*\)/, "")}: ${MICRO_SOURCES[k]}.`);
  }
  const sodium = avgOf("sodium");
  const salty = sodium != null && sodium > SODIUM_LIMIT_MG * 1.25;
  if (!low.length && !salty) {
    return { tone: "good", title: "Vitamins & minerals", text: `On ${full.length} fully logged days your food met at least 60% of the ICMR-NIN daily allowance for every vitamin and mineral tracked.` };
  }
  return {
    tone: "warn",
    title: "Vitamins & minerals",
    text: [
      low.length && `Low on average over ${full.length} fully logged days (ICMR-NIN 2020 daily allowance): ${low.slice(0, 5).join(", ")}.`,
      ...tips,
      salty && `Sodium averages ${fmt(sodium!)} mg a day, above the ${SODIUM_LIMIT_MG.toLocaleString("en-IN")} mg limit (about 5 g salt): go easy on pickles, papad, namkeen and added salt.`,
    ]
      .filter(Boolean)
      .join(" "),
  };
}

function buildInsights(
  days: DayStats[],
  cur: ReturnType<typeof summarize>,
  prev: ReturnType<typeof summarize>,
  goals: Goals,
  body: Body,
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
    const heavy = cur.heavyDrinkingDays;
    out.push({
      tone: wk > 10 || heavy > 0 ? "warn" : "info",
      title: "Alcohol",
      text:
        `${cur.totals.standardDrinks} standard drinks on ${cur.drinkingDays} of ${n} days (≈${wk}/week). ` +
        (wk > 10
          ? "That's above the low-risk limit of 10 per week. Try adding more alcohol-free days."
          : "Within the low-risk limit, but less is always better.") +
        (heavy > 0
          ? ` ${heavy} heavy drinking day${heavy > 1 ? "s" : ""} (${HEAVY_DRINKING_DAY}+ drinks in one day). Big single sessions are especially hard on your liver, heart and sleep.`
          : ""),
    });
  }

  // Smoking
  if (cur.totals.cigarettes > 0) {
    const diff = cur.totals.cigarettes - prev.totals.cigarettes;
    out.push({
      tone: diff < 0 ? "good" : "warn",
      title: "Smoking",
      text:
        `${cur.totals.cigarettes} cigarettes in ${n} days (≈${round(cur.totals.cigarettes / n, 1)}/day), ≈${round(cur.totals.tarMg / 1000, 2)} g of tar into your lungs. ` +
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

  const micro = microInsight(days, goals);
  if (micro) out.push(micro);

  // Protein
  if (goals.proteinG && cur.averages.protein != null) {
    const p = cur.averages.protein;
    const trains = cur.perWeek.exerciseMin >= 90 && cur.activeDays >= Math.min(3, n);
    out.push({
      tone: p >= goals.proteinG * 0.9 ? "good" : "warn",
      title: "Protein",
      text: [
        `Average ${p} g/day on logged days (target ${goals.proteinG} g, ${goals.proteinPerKg} g per kg).`,
        p < goals.proteinG * 0.9 && "Add dal, paneer, curd, eggs, chicken or soya to meals.",
        trains && goals.proteinPerKg < 1.6 && "Since you train regularly, setting your goal to “Build muscle” raises the target to help recovery.",
      ]
        .filter(Boolean)
        .join(" "),
    });
  }

  // Energy balance (needs age, gender, height, weight in the profile)
  if (body.energyBalance != null && body.maintenanceKcal != null && body.projectedKgPerWeek != null) {
    const bal = body.energyBalance;
    const kg = Math.abs(body.projectedKgPerWeek);
    const steady = Math.abs(bal) < 150;
    out.push({
      tone: bal < -1000 || (bal > 300 && (body.bmi ?? 0) >= 23) ? "warn" : "info",
      title: "Energy balance",
      text:
        `You burn ≈${body.maintenanceKcal} kcal/day (resting ${body.bmrKcal} + activity) and eat ` +
        (steady
          ? "about the same, so your weight should stay steady."
          : `≈${Math.abs(bal)} kcal ${bal < 0 ? "less" : "more"}, enough to ${bal < 0 ? "lose" : "gain"} about ${kg} kg a week.`) +
        (bal < -1000 ? " That's a steep deficit; aim for no more than ~500–750 kcal below." : ""),
    });
  } else if (body.bmrKcal == null && cur.averages.calories != null) {
    out.push({ tone: "info", title: "Energy balance", text: "Add your age, gender, height and weight in Profile to see how many calories you burn and your weight trend." });
  }

  // Weight trend from check-ins / iPhone
  if (body.weightChangeKg != null && Math.abs(body.weightChangeKg) >= 0.3) {
    const w = body.weightChangeKg;
    out.push({ tone: "info", title: "Weight", text: `${w > 0 ? "Up" : "Down"} ${Math.abs(w)} kg over this period (now ${body.weightKg} kg).` });
  }

  // Consistency
  if (cur.streak >= 3) {
    out.push({ tone: "good", title: "Streak", text: `🔥 ${cur.streak}-day logging streak. Keep it going!` });
  }
  if (cur.daysLogged < n * 0.6) {
    out.push({
      tone: "info",
      title: "Logging",
      text: `You logged on ${cur.daysLogged} of ${n} days. More complete logs give a more accurate analysis.`,
    });
  }

  // Lead with the single most useful thing to work on
  const focus = (Object.keys(WEIGHTS) as Component[])
    .filter((k) => cur.components[k] != null && cur.components[k]! < 60)
    .sort((a, b) => cur.components[a]! - cur.components[b]!)[0];
  if (focus) {
    out.unshift({
      tone: "warn",
      title: `Focus on ${FOCUS[focus].label}`,
      text: `${FOCUS[focus].label[0].toUpperCase() + FOCUS[focus].label.slice(1)} is your weakest area (${cur.components[focus]}/100). ${FOCUS[focus].tip}`,
    });
  }

  return out;
}

const FOCUS: Record<Component, { label: string; tip: string }> = {
  nutrition: { label: "nutrition", tip: "Log every meal, stay near your calorie goal and include protein at each meal." },
  hydration: { label: "hydration", tip: "Keep a bottle nearby and tap “+1 Glass water” on the Today screen each time." },
  activity: { label: "activity", tip: "A brisk 30-minute walk counts. Aim for 5 days a week." },
  sleep: { label: "sleep", tip: "Keep a fixed bedtime and put the phone away 30 minutes before." },
  alcohol: { label: "alcohol", tip: "Plan alcohol-free days and alternate each drink with a glass of water." },
  smoking: { label: "smoking", tip: "Delay each cigarette by 10 minutes and cut one a day each week." },
};

interface Body {
  weightKg: number | null;
  bmi: number | null;
  bmrKcal: number | null;
  /** Average estimated daily burn on logged days (BMR × 1.2 + active calories). */
  maintenanceKcal: number | null;
  /** Average intake minus burn on days with food logged (needs ≥ 3 such days). */
  energyBalance: number | null;
  projectedKgPerWeek: number | null;
  weightChangeKg: number | null;
}

type ProfileRow = Awaited<ReturnType<typeof prisma.profile.findUnique>>;

/** Daily goals from the profile, with the protein target from the member's plan. */
export function goalsFor(profile: ProfileRow): Goals {
  const goals: Goals = {
    calorieGoal: profile?.calorieGoal ?? 2000,
    stepGoal: profile?.stepGoal ?? 8000,
    waterGoalMl: profile?.waterGoalMl ?? 2500,
    sleepGoalHours: profile?.sleepGoalHours ?? 7.5,
    proteinG: null,
    proteinPerKg: 0.83,
    gender: profile?.gender ?? null,
  };
  const targets = profile ? targetsFor(profile) : null;
  if (targets) {
    goals.proteinG = targets.proteinG;
    goals.proteinPerKg = targets.proteinPerKg;
  } else if (profile?.weightKg) {
    goals.proteinG = Math.round(profile.weightKg * 0.83);
  }
  return goals;
}

export async function analyze(userId: string, endDay: string, days: number) {
  const to = parseDay(endDay);
  const from = addDays(to, -(days - 1));
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(prevTo, -(days - 1));

  const profile = await prisma.profile.findUnique({ where: { userId } });
  const goals = goalsFor(profile);

  const [cur, prev] = await Promise.all([loadDays(userId, from, to, goals), loadDays(userId, prevFrom, prevTo, goals)]);
  const curSum = summarize(cur);
  const prevSum = summarize(prev);

  const rest = bmr(profile);
  const burn = (d: DayStats) => rest! * 1.2 + d.caloriesBurned;
  const loggedDays = cur.filter((d) => d.hasData);
  const foodDays = cur.filter((d) => d.calories > 0);
  const maintenance = rest && loggedDays.length ? Math.round(avg(loggedDays.map(burn))!) : null;
  const balance = rest && foodDays.length >= 3 ? Math.round(avg(foodDays.map((d) => d.calories - burn(d)))!) : null;
  const weights = cur.map((d) => d.weightKg).filter((w): w is number => w != null);
  const weightKg = weights.at(-1) ?? profile?.weightKg ?? null;
  const body: Body = {
    weightKg,
    bmi: weightKg && profile?.heightCm ? round(weightKg / (profile.heightCm / 100) ** 2, 1) : null,
    bmrKcal: rest,
    maintenanceKcal: maintenance,
    energyBalance: balance,
    projectedKgPerWeek: balance == null ? null : round((balance * 7) / KCAL_PER_KG, 2),
    weightChangeKg: weights.length >= 2 ? round(weights.at(-1)! - weights[0], 1) : null,
  };

  return {
    range: { from: formatDay(from), to: formatDay(to), days },
    goals,
    body,
    days: cur,
    summary: curSum,
    previous: { score: prevSum.score, totals: prevSum.totals, daysLogged: prevSum.daysLogged },
    insights: buildInsights(cur, curSum, prevSum, goals, body),
  };
}
