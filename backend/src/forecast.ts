/**
 * Health forecast for the next 3–7 days.
 *
 * It works out your habits from the last 14 days, then projects them forward. There is no black box:
 *  - Habits: recency-weighted averages (yesterday counts most, each older day 15% less), mixed with
 *    what you usually do on that weekday, so gym days and weekend drinks show up on the right day.
 *    Today's food and activity are left out because the day isn't over (last night's sleep and today's
 *    weight are kept: they're complete).
 *  - Daily score: the same 0–100 score as Insights, computed on the projected day. Alcohol uses the
 *    chance you drink that weekday × how much you usually have.
 *  - Weight: if you weighed yourself 4+ times over a week or more, your real scale trend (least
 *    squares line) is used, because it already includes anything not logged. Otherwise energy balance:
 *    (average kcal eaten − resting burn × 1.2 − active kcal) ÷ 7700 kcal per kg. The ± range covers
 *    normal day-to-day water swings (~0.5 kg) and grows each day.
 *  - Sleep debt: hours under your goal over the last 7 nights, rolled forward.
 *  - Two scenarios: "current habits" and "follow my plan" (targets met, no alcohol, half the cigarettes).
 *    The plan's weight change is the one the calorie goal was built for (e.g. +150–300 kcal for muscle).
 * Short-term only, and not a medical prediction.
 */
import { addDays, formatDay, parseDay, prisma, round } from "./lib.js";
import {
  activityScore,
  alcoholScore,
  bmr,
  goalsFor,
  hydrationScore,
  KCAL_PER_KG,
  loadDays,
  nutritionScore,
  sleepScore,
  smokingScore,
  weightedScore,
  type Component,
  type DayStats,
} from "./analysis.js";
import { FORMATS } from "./cigarettes.js";
import { targetsFor } from "./targets.js";

export const HORIZONS = [3, 5, 7] as const;
const HISTORY_DAYS = 14;
const DECAY = 0.85;
export const MIN_DAYS = 3;
const MIN_LIFE_PER_CIGARETTE = 20;

type Pt = { v: number; age: number; dow: number };

/** Recency-weighted mean and spread. */
function wstats(pts: Pt[]) {
  if (!pts.length) return null;
  let sw = 0;
  let s = 0;
  for (const p of pts) {
    const w = DECAY ** p.age;
    sw += w;
    s += w * p.v;
  }
  const mean = s / sw;
  let sv = 0;
  for (const p of pts) sv += DECAY ** p.age * (p.v - mean) ** 2;
  return { mean, sd: Math.sqrt(sv / sw), n: pts.length };
}

/**
 * Expected value on a given weekday: that weekday's habit, mixed with the overall habit.
 * The more often that weekday was seen, the more it counts (seen once: 2/3, twice: 4/5).
 */
function onWeekday(pts: Pt[], dow: number) {
  const all = wstats(pts);
  if (!all) return null;
  const same = wstats(pts.filter((p) => p.dow === dow));
  if (!same) return all.mean;
  const w = same.n / (same.n + 0.5);
  return w * same.mean + (1 - w) * all.mean;
}

function slopePerDay(pts: { x: number; y: number }[]) {
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n;
  const my = pts.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of pts) {
    num += (p.x - mx) * (p.y - my);
    den += (p.x - mx) ** 2;
  }
  return den ? num / den : 0;
}

export interface ForecastDay {
  date: string;
  score: number | null;
  scoreLow: number | null;
  scoreHigh: number | null;
  weightKg: number | null;
  weightLow: number | null;
  weightHigh: number | null;
  sleepHours: number | null;
  sleepDebt: number | null;
  steps: number | null;
  exerciseMin: number;
  calories: number | null;
  protein: number | null;
  waterMl: number | null;
  standardDrinks: number;
  cigarettes: number;
}

type Alert = { tone: "good" | "warn" | "info"; title: string; text: string };

export async function forecast(userId: string, todayStr: string, horizon: number) {
  const today = parseDay(todayStr);
  const from = addDays(today, -HISTORY_DAYS);
  const profile = await prisma.profile.findUnique({ where: { userId } });
  const goals = goalsFor(profile);
  const all = await loadDays(userId, from, today, goals);
  const todayRow = all[all.length - 1];
  const past = all.slice(0, -1); // up to yesterday: complete days
  const logged = past.filter((d) => d.hasData);

  const base = { horizon, basedOn: { from: formatDay(from), to: formatDay(addDays(today, -1)) }, daysLogged: logged.length, minDays: MIN_DAYS };
  if (logged.length < MIN_DAYS) return { ...base, ready: false as const };

  const ageOf = (d: DayStats) => Math.round((today.getTime() - parseDay(d.date).getTime()) / 86400000) - 1;
  const dowOf = (d: DayStats) => parseDay(d.date).getUTCDay();
  const pts = (rows: DayStats[], f: (d: DayStats) => number | null) =>
    rows.flatMap((d) => {
      const v = f(d);
      return v == null ? [] : [{ v, age: Math.max(0, ageOf(d)), dow: dowOf(d) }];
    });

  // Habits. Sleep and weight include today (last night / this morning).
  const H = {
    calories: pts(logged, (d) => (d.calories > 0 ? d.calories : null)),
    protein: pts(logged, (d) => (d.calories > 0 ? d.protein : null)),
    water: pts(logged, (d) => (d.waterMl > 0 ? d.waterMl : null)),
    steps: pts(logged, (d) => d.steps),
    exercise: pts(logged, (d) => d.exerciseMin),
    burned: pts(logged, (d) => d.caloriesBurned),
    drinks: pts(logged, (d) => d.standardDrinks),
    cigs: pts(logged, (d) => d.cigarettes),
    tar: pts(logged, (d) => d.tarMg),
    sleep: pts([...past, todayRow], (d) => d.sleepHours),
  };
  const st = Object.fromEntries(Object.entries(H).map(([k, v]) => [k, wstats(v)])) as Record<keyof typeof H, ReturnType<typeof wstats>>;
  const drinkDays = H.drinks.filter((p) => p.v > 0);
  const perDrinkingDay = drinkDays.length ? drinkDays.reduce((s, p) => s + p.v, 0) / drinkDays.length : 0;
  /** Chance of drinking on a weekday: blend of overall and that weekday. */
  const drinkChance = (dow: number) => onWeekday(H.drinks.map((p) => ({ ...p, v: p.v > 0 ? 1 : 0 })), dow) ?? 0;

  // Weight
  const weighIns = [...past, todayRow]
    .filter((d) => d.weightKg != null)
    .map((d) => ({ x: -ageOf(d) - 1, y: d.weightKg! }));
  const startWeight = weighIns.at(-1)?.y ?? profile?.weightKg ?? null;
  const rest = bmr(profile ? { ...profile, weightKg: startWeight ?? profile.weightKg } : null);
  const span = weighIns.length ? weighIns.at(-1)!.x - weighIns[0].x : 0;
  const scaleTrend = weighIns.length >= 4 && span >= 7 ? Math.max(-0.2, Math.min(0.2, slopePerDay(weighIns))) : null;
  const intake = st.calories?.mean ?? null;
  const activeBurn = st.burned?.mean ?? 0;
  const burn = rest ? rest * 1.2 + activeBurn : null;
  const foodDays = H.calories.length;
  const underLogging = intake != null && rest != null && intake < rest * 0.9;
  const balance = intake != null && burn != null && foodDays >= 3 && !underLogging ? intake - burn : null;
  // The plan's own surplus or deficit: calorie goal vs. the maintenance it was set from
  const planned = profile ? targetsFor(profile) : null;
  const planKgPerDay = planned ? (goals.calorieGoal - planned.burnKcal) / KCAL_PER_KG : null;
  const weightMethod: "scale" | "energy" | null = scaleTrend != null ? "scale" : balance != null ? "energy" : null;

  // Sleep debt over the last 7 nights
  const lastWeek = [...past, todayRow].slice(-7);
  const sleepDebtNow = lastWeek.some((d) => d.sleepHours != null)
    ? lastWeek.reduce((s, d) => s + (d.sleepHours == null ? 0 : Math.max(0, goals.sleepGoalHours - d.sleepHours)), 0)
    : null;

  // How steady the daily score has been decides the ± band
  const scoreSd = wstats(pts(logged, (d) => d.score))?.sd ?? 10;
  const band = Math.max(4, Math.min(20, scoreSd));

  const confidence: "low" | "medium" | "high" = logged.length >= 10 && foodDays >= 7 ? "high" : logged.length >= 6 ? "medium" : "low";

  function scenario(plan: boolean) {
    const days: ForecastDay[] = [];
    let weight = startWeight;
    let debtWindow = lastWeek.map((d) => (d.sleepHours == null ? 0 : Math.max(0, goals.sleepGoalHours - d.sleepHours)));
    let cigTotal = 0;
    let tarTotal = 0;
    let drinkTotal = 0;
    const tarPerStick = st.cigs?.mean ? (st.tar?.mean ?? 0) / st.cigs.mean : FORMATS.king.tarMg;

    for (let i = 1; i <= horizon; i++) {
      const date = addDays(today, i);
      const dow = date.getUTCDay();
      const habit = (p: Pt[]) => onWeekday(p, dow);

      let calories = habit(H.calories);
      let protein = habit(H.protein);
      let water = habit(H.water);
      let steps = habit(H.steps);
      let exercise = habit(H.exercise) ?? 0;
      let sleep = st.sleep ? st.sleep.mean : null;
      let cigs = habit(H.cigs) ?? 0;
      let pDrink = drinkChance(dow);

      if (plan) {
        calories = goals.calorieGoal;
        protein = goals.proteinG ?? protein;
        water = goals.waterGoalMl;
        steps = Math.max(steps ?? 0, goals.stepGoal);
        exercise = Math.max(exercise, 30);
        sleep = Math.max(sleep ?? 0, goals.sleepGoalHours);
        cigs = cigs / 2;
        pDrink = 0;
      }

      const expDrinks = pDrink * perDrinkingDay;
      const components: Record<Component, number | null> = {
        nutrition: calories != null ? nutritionScore(calories, goals.calorieGoal, protein ?? 0, goals.proteinG) : null,
        hydration: water != null ? hydrationScore(water, goals.waterGoalMl, true) : null,
        activity: activityScore(exercise, steps, goals.stepGoal),
        sleep: sleepScore(sleep, goals.sleepGoalHours),
        // Expected score: chance of a drinking day × that day's score, plus the sober days at 100
        alcohol: pDrink * alcoholScore(perDrinkingDay) + (1 - pDrink) * 100,
        smoking: smokingScore(Math.round(cigs)),
      };
      const score = weightedScore(components);
      // Further out = a little less certain
      const b = band * (1 + (i - 1) * 0.08);

      // Weight
      let dailyKg: number | null = null;
      if (plan) dailyKg = planKgPerDay;
      else if (weightMethod === "scale") dailyKg = scaleTrend;
      else if (weightMethod === "energy") dailyKg = balance! / KCAL_PER_KG;
      if (weight != null && dailyKg != null) weight += dailyKg;
      const spread = 0.5 + 0.08 * i;

      // Sleep debt: roll the 7-night window forward
      if (sleep != null) debtWindow = [...debtWindow.slice(1), Math.max(0, goals.sleepGoalHours - sleep)];

      cigTotal += cigs;
      tarTotal += cigs * tarPerStick;
      drinkTotal += expDrinks;

      days.push({
        date: formatDay(date),
        score,
        scoreLow: score == null ? null : Math.max(0, Math.round(score - b)),
        scoreHigh: score == null ? null : Math.min(100, Math.round(score + b)),
        weightKg: weight != null && dailyKg != null ? round(weight, 1) : null,
        weightLow: weight != null && dailyKg != null ? round(weight - spread, 1) : null,
        weightHigh: weight != null && dailyKg != null ? round(weight + spread, 1) : null,
        sleepHours: sleep == null ? null : round(sleep, 1),
        sleepDebt: sleepDebtNow == null && sleep == null ? null : round(debtWindow.reduce((s, x) => s + x, 0), 1),
        steps: steps == null ? null : Math.round(steps),
        exerciseMin: Math.round(exercise),
        calories: calories == null ? null : Math.round(calories),
        protein: protein == null ? null : Math.round(protein),
        waterMl: water == null ? null : Math.round(water),
        standardDrinks: round(expDrinks, 1),
        cigarettes: round(cigs, 1),
      });
    }
    const scores = days.map((d) => d.score).filter((s): s is number => s != null);
    const lastW = days.at(-1)?.weightKg ?? null;
    return {
      days,
      avgScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
      weightChangeKg: lastW != null && startWeight != null ? round(lastW - startWeight, 2) : null,
      sleepDebtEnd: days.at(-1)?.sleepDebt ?? null,
      cigarettes: Math.round(cigTotal),
      lifeLostMin: Math.round(cigTotal * MIN_LIFE_PER_CIGARETTE),
      tarG: round(tarTotal / 1000, 2),
      standardDrinks: round(drinkTotal, 1),
    };
  }

  const current = scenario(false);
  const plan = scenario(true);

  // ---- What to expect ----
  const alerts: Alert[] = [];
  const n = horizon;
  const avgSleep = st.sleep?.mean ?? null;
  if (avgSleep != null && avgSleep < 6) {
    alerts.push({
      tone: "warn",
      title: "Higher chance of getting sick",
      text: `You average ${round(avgSleep, 1)} h of sleep. People sleeping under 6 h were about 4× more likely to catch a cold (Prather et al., Sleep 2015).`,
    });
  }
  if (current.sleepDebtEnd != null && current.sleepDebtEnd >= 5) {
    alerts.push({
      tone: "warn",
      title: `Sleep debt ≈ ${current.sleepDebtEnd} h by ${dayName(current.days.at(-1)!.date)}`,
      text: "Expect more hunger (people eat ~385 kcal more after short nights), weaker workouts and lower focus. Two early nights pay most of it back.",
    });
  } else if (current.sleepDebtEnd != null && current.sleepDebtEnd < 2 && avgSleep != null) {
    alerts.push({ tone: "good", title: "Well rested", text: `Sleep is on target: little to no sleep debt over the next ${n} days.` });
  }
  if (current.cigarettes > 0) {
    alerts.push({
      tone: "warn",
      title: `${current.cigarettes} cigarettes in ${n} days`,
      text: `At your current rate: about −${fmtMin(current.lifeLostMin)} of life and ${current.tarG} g of tar into your lungs. Halving it saves ${fmtMin(current.lifeLostMin - plan.lifeLostMin)}.`,
    });
  }
  if (current.standardDrinks >= 1) {
    const heavy = current.days.filter((d) => d.standardDrinks >= 3);
    alerts.push({
      tone: "warn",
      title: `≈${current.standardDrinks} standard drinks expected`,
      text:
        (heavy.length ? `Most likely on ${heavy.map((d) => dayName(d.date)).join(", ")}, based on your usual days. ` : "") +
        `That's ≈${Math.round(current.standardDrinks * 70)} empty kcal and worse sleep on those nights.`,
    });
  }
  if (profile?.goal === "muscle" && goals.proteinG && st.protein && st.protein.mean < goals.proteinG * 0.8) {
    alerts.push({
      tone: "warn",
      title: "Muscle growth will be slow",
      text: `You average ${Math.round(st.protein.mean)} g protein vs ${goals.proteinG} g needed. Below ~80% of target, muscle repair after training is limited.`,
    });
  }
  if (st.water && st.water.mean < goals.waterGoalMl * 0.7) {
    alerts.push({ tone: "info", title: "Low fluids", text: `≈${Math.round(st.water.mean)} ml a day: expect more tiredness and headaches on hot or training days.` });
  }
  if (underLogging) {
    alerts.push({
      tone: "info",
      title: "Weight forecast paused",
      text: `Logged food averages ${Math.round(intake!)} kcal, below your resting burn (${rest} kcal). Some meals are probably missing, so the weight forecast would be wrong. Log every meal, or weigh in 4+ times a week.`,
    });
  }

  const habits = {
    calories: r0(st.calories?.mean),
    protein: r0(st.protein?.mean),
    sleepHours: st.sleep ? round(st.sleep.mean, 1) : null,
    steps: r0(st.steps?.mean),
    exerciseMin: r0(st.exercise?.mean),
    waterMl: r0(st.water?.mean),
    drinksPerWeek: st.drinks ? round(st.drinks.mean * 7, 1) : 0,
    cigarettesPerDay: st.cigs ? round(st.cigs.mean, 1) : 0,
  };

  return {
    ...base,
    ready: true as const,
    confidence,
    today: todayStr,
    startWeightKg: startWeight,
    weight: {
      method: weightMethod,
      kgPerWeek: weightMethod === "scale" ? round(scaleTrend! * 7, 2) : weightMethod === "energy" ? round((balance! * 7) / KCAL_PER_KG, 2) : null,
      balanceKcal: balance == null ? null : Math.round(balance),
      burnKcal: burn == null ? null : Math.round(burn),
      intakeKcal: intake == null ? null : Math.round(intake),
      weighIns: weighIns.length,
    },
    sleepDebtNow: sleepDebtNow == null ? null : round(sleepDebtNow, 1),
    habits,
    scenarios: { current, plan },
    alerts,
  };
}

const r0 = (x: number | undefined) => (x == null ? null : Math.round(x));
const dayName = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" });
function fmtMin(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
