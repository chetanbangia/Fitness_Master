/**
 * Daily calorie and macro targets from body details, activity level and goal.
 *
 * Simplified sports-nutrition guidance, NOT medical advice:
 *  - Resting burn: Mifflin-St Jeor BMR; daily burn = BMR × activity factor
 *  - Build muscle: ~300 kcal above daily burn (lean bulk; 150 at BMI 23+, none at 27.5+), protein 1.8 g/kg
 *  - Lose fat: ~500 kcal below daily burn (never below resting burn), protein 1.6 g/kg to keep muscle
 *  - Stay fit: daily burn, protein 1.2 g/kg (above the ICMR-NIN 0.83 g/kg minimum, for active adults)
 *  - Fat: 25% of calories; carbs: the rest; fibre: 14 g per 1000 kcal; water: 35 ml per kg
 *  - Protein uses the weight at BMI 25 for heavier people, so the target stays realistic
 */
import { round } from "./lib.js";

export const GOALS = ["muscle", "lose", "fit"] as const;
export const ACTIVITY_LEVELS = ["sedentary", "light", "moderate", "active"] as const;
export type Goal = (typeof GOALS)[number];
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];

const ACTIVITY_FACTOR: Record<ActivityLevel, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725 };
const PROTEIN_PER_KG: Record<Goal, number> = { muscle: 1.8, lose: 1.6, fit: 1.2 };
const CALORIE_SHIFT: Record<Goal, number> = { muscle: 300, lose: -500, fit: 0 };

interface Body {
  age: number | null;
  gender: string | null;
  heightCm: number | null;
  weightKg: number | null;
  goal?: string | null;
  activityLevel?: string | null;
}

export interface Targets {
  goal: Goal;
  activityLevel: ActivityLevel;
  bmi: number;
  bmrKcal: number;
  /** Calories burned on a normal day at this activity level. */
  burnKcal: number;
  calories: number;
  proteinG: number;
  proteinPerKg: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  waterMl: number;
}

const isGoal = (g: unknown): g is Goal => GOALS.includes(g as Goal);
const isLevel = (a: unknown): a is ActivityLevel => ACTIVITY_LEVELS.includes(a as ActivityLevel);

export function bmrOf(b: Body): number | null {
  if (!b.weightKg || !b.heightCm || !b.age) return null;
  const base = 10 * b.weightKg + 6.25 * b.heightCm - 5 * b.age;
  const sex = b.gender === "male" ? 5 : b.gender === "female" ? -161 : -78;
  return Math.round(base + sex);
}

/** The recommended daily calories for this body and goal (null if details are missing). */
export function recommendedCalories(b: Body): number | null {
  const bmr = bmrOf(b);
  if (!bmr) return null;
  const goal = isGoal(b.goal) ? b.goal : "fit";
  const level = isLevel(b.activityLevel) ? b.activityLevel : "light";
  const burn = bmr * ACTIVITY_FACTOR[level];
  const floor = Math.max(bmr, b.gender === "female" ? 1200 : 1500);
  let shift = CALORIE_SHIFT[goal];
  // Building muscle with a higher BMI: a smaller surplus (or none), so the gain is muscle, not fat
  if (goal === "muscle") {
    const bmi = b.weightKg! / (b.heightCm! / 100) ** 2;
    shift = bmi >= 27.5 ? 0 : bmi >= 23 ? 150 : 300;
  }
  return Math.round(Math.max(burn + shift, floor) / 50) * 50;
}

/**
 * Targets for a day. `calorieGoal` is the member's current goal (it starts at the recommended
 * value and can be changed in Profile); protein is fixed by body weight, fat and carbs share the rest.
 */
export function targetsFor(b: Body & { calorieGoal: number; waterGoalMl?: number }): Targets | null {
  const bmr = bmrOf(b);
  if (!bmr) return null;
  const goal = isGoal(b.goal) ? b.goal : "fit";
  const level = isLevel(b.activityLevel) ? b.activityLevel : "light";
  const h2 = (b.heightCm! / 100) ** 2;
  const bmi = b.weightKg! / h2;
  const refWeight = Math.min(b.weightKg!, 25 * h2);
  const proteinG = Math.round(refWeight * PROTEIN_PER_KG[goal]);
  const calories = b.calorieGoal;
  const fatG = Math.round((calories * 0.25) / 9);
  const carbsG = Math.max(0, Math.round((calories - proteinG * 4 - fatG * 9) / 4));
  return {
    goal,
    activityLevel: level,
    bmi: round(bmi, 1),
    bmrKcal: bmr,
    burnKcal: Math.round(bmr * ACTIVITY_FACTOR[level]),
    calories,
    proteinG,
    proteinPerKg: PROTEIN_PER_KG[goal],
    carbsG,
    fatG,
    fiberG: Math.round((calories / 1000) * 14),
    waterMl: b.waterGoalMl ?? recommendedWaterMl(b.weightKg!),
  };
}

export function recommendedWaterMl(weightKg: number) {
  return Math.min(4500, Math.max(2000, Math.round((weightKg * 35) / 250) * 250));
}
