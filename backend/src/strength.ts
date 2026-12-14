/**
 * Strength forecast: for each lift, should next week be heavier, the same, or lighter?
 *
 * Built on standard training rules, applied to the member's own numbers:
 *  - Strength = estimated one-rep max (Epley: weight × (1 + reps ÷ 30)) of the best set each session.
 *  - Trend: least-squares line through the last 6 sessions (up to 12 weeks), as % change per week.
 *  - Recovery (last 7 days): sleep debt, heavy drinking, smoking, protein vs target, eating far under the
 *    calorie goal. Each lowers a 0–100 readiness score; the reasons are listed.
 *  - Go heavier when strength is rising or steady and readiness is good: +2.5% for upper body, +5% for
 *    lower body (NSCA progression guideline), rounded to plates (2.5 kg; 1.25 kg under 20 kg).
 *  - Lift lighter (deload, ~10% less) when strength is dropping, readiness is poor, or after 6 hard
 *    weeks in a row: muscles and joints need a lighter week to recover and come back stronger.
 *  - Otherwise hold the weight and aim for 1–2 more reps.
 * A guide, not a coach: listen to pain and form.
 */
import { addDays, formatDay, parseDay, prisma, round } from "./lib.js";
import { goalsFor, HEAVY_DRINKING_DAY, loadDays } from "./analysis.js";
import { isLowerBody } from "./muscles.js";
import { e1rm } from "./routes/myexercises.js";

const HISTORY_WEEKS = 12;
const DELOAD_AFTER_WEEKS = 6;

type Action = "heavier" | "hold" | "lighter";

const plates = (kg: number) => {
  const step = kg < 20 ? 1.25 : 2.5;
  return Math.max(step, Math.round(kg / step) * step);
};

function slope(pts: { x: number; y: number }[]) {
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n;
  const my = pts.reduce((s, p) => s + p.y, 0) / n;
  let a = 0;
  let b = 0;
  for (const p of pts) {
    a += (p.x - mx) * (p.y - my);
    b += (p.x - mx) ** 2;
  }
  return b ? a / b : 0;
}

/** Monday of the week (UTC), as a day number, for counting training weeks. */
const weekOf = (d: Date) => Math.floor((d.getTime() / 86400000 + 3) / 7);

export async function strengthForecast(userId: string, todayStr: string) {
  const today = parseDay(todayStr);
  const since = addDays(today, -HISTORY_WEEKS * 7);
  const [rows, profile] = await Promise.all([
    prisma.exerciseLog.findMany({ where: { userId, weightKg: { not: null }, date: { gte: since, lte: today } }, orderBy: [{ date: "asc" }, { createdAt: "asc" }] }),
    prisma.profile.findUnique({ where: { userId } }),
  ]);

  // ---------- Recovery over the last 7 days ----------
  const goals = goalsFor(profile);
  const week = await loadDays(userId, addDays(today, -6), today, goals);
  const reasons: { text: string; penalty: number }[] = [];
  const good: string[] = [];
  const nights = week.filter((d) => d.sleepHours != null);
  const debt = nights.reduce((s, d) => s + Math.max(0, goals.sleepGoalHours - d.sleepHours!), 0);
  if (nights.length >= 2) {
    if (debt >= 5) reasons.push({ text: `${round(debt, 1)} h sleep debt this week: muscles repair mostly during deep sleep`, penalty: 20 });
    else if (debt >= 2.5) reasons.push({ text: `${round(debt, 1)} h short on sleep this week`, penalty: 10 });
    else good.push("Sleep on target");
  }
  const heavy = week.filter((d) => d.standardDrinks >= HEAVY_DRINKING_DAY).length;
  const drinks = week.reduce((s, d) => s + d.standardDrinks, 0);
  if (heavy) reasons.push({ text: `${heavy} heavy drinking day${heavy > 1 ? "s" : ""}: heavy drinking cuts muscle building after training by up to a third`, penalty: 15 });
  else if (drinks > 7) reasons.push({ text: `${round(drinks, 1)} standard drinks this week slow recovery`, penalty: 10 });
  else if (drinks === 0) good.push("No alcohol");
  const cigs = week.reduce((s, d) => s + d.cigarettes, 0);
  if (cigs >= 7) reasons.push({ text: `${cigs} cigarettes this week: carbon monoxide means less oxygen to working muscles`, penalty: 5 });
  else if (cigs === 0) good.push("No smoking");
  const foodDays = week.filter((d) => d.calories > 0);
  if (foodDays.length >= 3) {
    const protein = foodDays.reduce((s, d) => s + d.protein, 0) / foodDays.length;
    const kcal = foodDays.reduce((s, d) => s + d.calories, 0) / foodDays.length;
    if (goals.proteinG && protein < goals.proteinG * 0.8) {
      reasons.push({ text: `Protein ${Math.round(protein)} g/day vs ${goals.proteinG} g target: not enough to rebuild muscle`, penalty: 10 });
    } else if (goals.proteinG) good.push("Protein on target");
    if (kcal < goals.calorieGoal * 0.75) reasons.push({ text: `Eating ${Math.round(kcal)} kcal/day, well under your ${goals.calorieGoal} kcal goal`, penalty: 10 });
  }
  const readiness = Math.max(0, 100 - reasons.reduce((s, r) => s + r.penalty, 0));

  // ---------- Weeks of training in a row ----------
  const weeks = new Set(rows.map((r) => weekOf(r.date)));
  // Counted back from this week (or last week, if nothing logged yet this week)
  let streak = 0;
  for (let w = weeks.has(weekOf(today)) ? weekOf(today) : weekOf(today) - 1; weeks.has(w); w--) streak++;
  const deloadDue = streak >= DELOAD_AFTER_WEEKS;

  // ---------- Each lift ----------
  const byName = new Map<string, typeof rows>();
  for (const r of rows) byName.set(r.name, [...(byName.get(r.name) ?? []), r]);

  const lifts = [...byName.entries()].map(([name, logs]) => {
    // Best set per session day
    const perDay = new Map<string, { date: string; weightKg: number; reps: number; e1rm: number; x: number }>();
    for (const l of logs) {
      const reps = l.reps ?? 1;
      const est = e1rm(l.weightKg!, reps);
      const key = formatDay(l.date);
      const cur = perDay.get(key);
      if (!cur || est > cur.e1rm) perDay.set(key, { date: key, weightKg: l.weightKg!, reps, e1rm: est, x: l.date.getTime() / 86400000 });
    }
    const sessions = [...perDay.values()];
    const last = sessions.at(-1)!;
    const prev = sessions.at(-2);
    const best = sessions.reduce((a, b) => (b.e1rm > a.e1rm ? b : a));
    const recent = sessions.slice(-6);
    const mean = recent.reduce((s, p) => s + p.e1rm, 0) / recent.length;
    const trendPctWeek = recent.length >= 2 ? round(((slope(recent.map((p) => ({ x: p.x, y: p.e1rm }))) * 7) / mean) * 100, 1) : null;
    const muscle = logs.at(-1)!.muscle;
    const step = isLowerBody(muscle) ? 0.05 : 0.025;

    const why: string[] = [];
    let action: Action;
    let nextWeightKg: number;
    let nextReps = last.reps;
    const trendDown = trendPctWeek != null && recent.length >= 3 && trendPctWeek < -1.5;
    const lastDrop = prev != null && last.e1rm < prev.e1rm * 0.97 ? Math.round((1 - last.e1rm / prev.e1rm) * 100) : 0;
    const dropping = trendDown || lastDrop > 0;

    if (sessions.length < 2) {
      action = "hold";
      nextWeightKg = last.weightKg;
      nextReps = last.reps + 1;
      why.push("Only one session logged: repeat it and try one more rep. The forecast sharpens after two.");
    } else if (readiness < 60 || dropping || deloadDue) {
      action = "lighter";
      nextWeightKg = plates(last.weightKg * 0.9);
      if (trendDown) why.push(`Strength is dropping (${trendPctWeek}% a week): a sign of fatigue, not weakness`);
      else if (lastDrop) why.push(`Last session was ${lastDrop}% weaker than the one before (${prev!.weightKg} kg × ${prev!.reps} → ${last.weightKg} kg × ${last.reps}): a sign of fatigue`);
      if (deloadDue) why.push(`${streak} weeks of training in a row: time for a lighter week`);
      if (readiness < 60) why.push("Recovery is low this week (see below)");
      why.push("A lighter week lets muscles and joints recover; most people come back stronger the week after.");
    } else if (readiness >= 75 && prev != null && last.e1rm >= prev.e1rm) {
      action = "heavier";
      nextWeightKg = Math.max(plates(last.weightKg * (1 + step)), last.weightKg + (last.weightKg < 20 ? 1.25 : 2.5));
      why.push(`Strength is ${trendPctWeek != null && trendPctWeek > 0 ? `rising ${trendPctWeek}% a week` : "holding"} and recovery is good`);
      why.push(`+${step * 100}% for ${isLowerBody(muscle) ? "lower" : "upper"} body; keep the same reps (${last.reps}).`);
    } else {
      action = "hold";
      nextWeightKg = last.weightKg;
      nextReps = last.reps + 1;
      why.push(readiness < 75 ? "Recovery is only fair this week: keep the weight and add a rep" : "Strength hasn't moved since last time: add a rep before adding weight");
    }

    // What the member should be capable of next week, if they follow it
    const weekly = Math.max(-5, Math.min(3, trendPctWeek ?? 0)) / 100;
    const predicted = action === "lighter" ? last.e1rm : last.e1rm * (1 + Math.max(0, weekly) * (readiness / 100));

    return {
      name,
      muscle,
      sessions: sessions.map((s) => ({ date: s.date, weightKg: s.weightKg, reps: s.reps, e1rm: round(s.e1rm, 1) })),
      last: { date: last.date, weightKg: last.weightKg, reps: last.reps, e1rm: round(last.e1rm, 1) },
      best: { date: best.date, weightKg: best.weightKg, reps: best.reps, e1rm: round(best.e1rm, 1) },
      trendPctWeek,
      action,
      nextWeightKg,
      nextReps,
      predictedE1rm: round(predicted, 1),
      why,
    };
  });

  lifts.sort((a, b) => (a.last.date < b.last.date ? 1 : -1));
  return {
    today: todayStr,
    readiness: { score: readiness, reasons, good },
    weeksInARow: streak,
    deloadDue,
    lifts,
  };
}
