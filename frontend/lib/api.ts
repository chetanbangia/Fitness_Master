import type { Micros } from "./micros";
const CONFIGURED_API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/$/, "");

/**
 * The API address. When the API runs on this computer (localhost) but the app was opened from another
 * device on the same Wi-Fi (e.g. http://192.168.1.5:3000 on an iPhone), talk to the API at that same address.
 */
export const API_URL = (() => {
  if (typeof window === "undefined") return CONFIGURED_API_URL;
  try {
    const u = new URL(CONFIGURED_API_URL);
    const here = window.location.hostname;
    if ((u.hostname === "localhost" || u.hostname === "127.0.0.1") && here !== "localhost" && here !== "127.0.0.1") {
      u.hostname = here;
      return u.toString().replace(/\/$/, "");
    }
  } catch {
    /* keep the configured URL */
  }
  return CONFIGURED_API_URL;
})();

const TOKEN_KEY = "ht_token";

export const tokenStore = {
  get: () => (typeof window === "undefined" ? null : localStorage.getItem(TOKEN_KEY)),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = tokenStore.get();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: opts.method ?? (opts.body ? "POST" : "GET"),
      headers: {
        ...(opts.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. If it was asleep, try again in a few seconds.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) {
      tokenStore.clear();
      if (typeof window !== "undefined") {
        // Admin pages have their own sign-in screen at /admin
        const dest = location.pathname.startsWith("/admin") ? "/admin" : "/login";
        if (!location.pathname.startsWith(dest)) location.href = dest;
      }
    }
    throw new ApiError(res.status, data.error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

// ---------- Types (mirror the backend) ----------

export type Role = "USER" | "ADMIN";

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  lastSyncAt: string | null;
  avatarUrl: string | null;
  hasPassword: boolean;
  hasGoogle: boolean;
}

export interface Profile {
  userId: string;
  age: number | null;
  gender: "male" | "female" | "other" | null;
  heightCm: number | null;
  weightKg: number | null;
  calorieGoal: number;
  stepGoal: number;
  waterGoalMl: number;
  sleepGoalHours: number;
  moveGoalKcal: number;
  shareWithAdmin: boolean;
  goal: Goal | null;
  activityLevel: ActivityLevel | null;
  detailsConfirmedAt: string | null;
}

export type Goal = "muscle" | "lose" | "fit";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active";

/** Daily targets worked out from body details and goal (see backend/src/targets.ts). */
export interface Targets {
  goal: Goal;
  activityLevel: ActivityLevel;
  bmi: number;
  bmrKcal: number;
  burnKcal: number;
  calories: number;
  proteinG: number;
  proteinPerKg: number;
  carbsG: number;
  fatG: number;
  fiberG: number;
  waterMl: number;
}

export interface FoodItem {
  id: number;
  name: string;
  unit: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  category: string | null;
  /** Vitamins and minerals per unit (lib/micros.ts keys), from a typical recipe */
  micros: Micros | null;
}

export interface Exercise {
  id: number;
  name: string;
  met: number;
  category: string;
  muscle?: string | null;
  /** Library details (free-exercise-db and the app's own stretches) */
  secondary?: string[];
  equipment?: string | null;
  level?: string | null;
  kind?: string | null;
  holdSec?: number | null;
  reps?: number | null;
  perSide?: boolean;
  /** First picture: a path for exerciseImage() */
  image?: string | null;
  /** "vitals": the app's everyday list and classic stretches (listed first) */
  source?: string;
}

/** GET /catalog/exercises/:id */
export interface ExerciseDetail extends Omit<Exercise, "image"> {
  slug: string | null;
  mechanic: string | null;
  instructions: string[];
  images: string[];
}

export interface FoodLog {
  id: string;
  meal: string;
  name: string;
  quantity: number;
  unit: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  foodItemId: number | null;
  userFoodId: string | null;
  /** Vitamins, minerals, fibre and sodium for the whole entry; null when not known */
  micros: Micros | null;
  /** Juices: the ml, counted toward water */
  fluidMl: number | null;
}
export interface DrinkLog { id: string; type: string; quantityMl: number }
export interface AlcoholLog { id: string; drinkType: string; pegs: number; pegMl: number; abv: number; standardDrinks: number }
export interface SmokingLog {
  id: string;
  type: string;
  count: number;
  product: string | null;
  productName: string | null;
  /** Per stick */
  nicotineMg: number | null;
  tarMg: number | null;
  coMg: number | null;
}

/** A cigarette from GET /catalog/cigarettes: smoke per stick, as people actually smoke. */
export interface Cigarette {
  id: string;
  name: string;
  format: string;
  type: "cigarette" | "bidi";
  label: string;
  nicotineMg: number;
  tarMg: number;
  coMg: number;
  note: string;
}
/** One set: weight × reps, reps alone, or a hold in seconds. */
export interface ExerciseSet {
  weightKg: number | null;
  reps: number | null;
  holdSec: number | null;
}
export interface ExerciseLog {
  id: string;
  name: string;
  exerciseId: number | null;
  userExerciseId: string | null;
  category: string | null;
  /** Timed activities only (cardio, sports, yoga, iPhone workouts); gym exercises use the gym session */
  durationMin: number | null;
  intensity: string;
  caloriesBurned: number;
  notes: string | null;
  source: "manual" | "apple";
  muscle: string | null;
  /** Summary: the best set and how many sets */
  weightKg: number | null;
  reps: number | null;
  sets: number | null;
  holdSec: number | null;
  setList: (ExerciseSet & { position: number })[];
}
/** Time at the gym: arrived and left ("HH:MM"); endTime is null while still there. */
export interface WorkoutSession {
  id: string;
  startTime: string;
  endTime: string | null;
  notes: string | null;
  minutes: number | null;
  caloriesBurned: number | null;
}
export interface OtherActivity { id: string; name: string; durationMin: number | null; notes: string | null }
export interface Checkin { sleepHours: number | null; mood: number | null; stress: number | null; weightKg: number | null; notes: string | null }

export interface DayLog {
  date: string;
  food: FoodLog[];
  drink: DrinkLog[];
  alcohol: AlcoholLog[];
  smoking: SmokingLog[];
  exercise: ExerciseLog[];
  sessions: WorkoutSession[];
  other: OtherActivity[];
  checkin: Checkin | null;
  health: Record<string, number>;
}

export type Component = "nutrition" | "hydration" | "activity" | "sleep" | "alcohol" | "smoking";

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
  tarMg: number;
  nicotineMg: number;
  exerciseMin: number;
  steps: number | null;
  sleepHours: number | null;
  mood: number | null;
  stress: number | null;
  weightKg: number | null;
}

export interface Insight {
  tone: "good" | "warn" | "info";
  title: string;
  text: string;
}

export interface Summary {
  range: { from: string; to: string; days: number };
  goals: { calorieGoal: number; stepGoal: number; waterGoalMl: number; sleepGoalHours: number; proteinG: number | null; proteinPerKg: number };
  body: {
    weightKg: number | null;
    bmi: number | null;
    bmrKcal: number | null;
    maintenanceKcal: number | null;
    energyBalance: number | null;
    projectedKgPerWeek: number | null;
    weightChangeKg: number | null;
  };
  days: DayStats[];
  summary: {
    score: number | null;
    components: Record<Component, number | null>;
    daysLogged: number;
    totals: { standardDrinks: number; cigarettes: number; tarMg: number; exerciseMin: number; caloriesBurned: number };
    perWeek: { standardDrinks: number; cigarettes: number; exerciseMin: number };
    averages: {
      calories: number | null;
      protein: number | null;
      waterMl: number | null;
      steps: number | null;
      sleepHours: number | null;
      mood: number | null;
      stress: number | null;
    };
    drinkingDays: number;
    heavyDrinkingDays: number;
    streak: number;
    smokingDays: number;
    activeDays: number;
  };
  previous: { score: number | null; daysLogged: number; totals: Summary["summary"]["totals"] };
  insights: Insight[];
}

// ---------- Forecast ----------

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

export interface ForecastScenario {
  days: ForecastDay[];
  avgScore: number | null;
  weightChangeKg: number | null;
  sleepDebtEnd: number | null;
  cigarettes: number;
  lifeLostMin: number;
  tarG: number;
  standardDrinks: number;
}

interface ForecastBase {
  horizon: number;
  basedOn: { from: string; to: string };
  daysLogged: number;
  minDays: number;
}

export type Forecast =
  | (ForecastBase & { ready: false })
  | (ForecastBase & {
      ready: true;
      confidence: "low" | "medium" | "high";
      today: string;
      startWeightKg: number | null;
      weight: {
        method: "scale" | "energy" | null;
        kgPerWeek: number | null;
        balanceKcal: number | null;
        burnKcal: number | null;
        intakeKcal: number | null;
        weighIns: number;
      };
      sleepDebtNow: number | null;
      habits: {
        calories: number | null;
        protein: number | null;
        sleepHours: number | null;
        steps: number | null;
        exerciseMin: number | null;
        waterMl: number | null;
        drinksPerWeek: number;
        cigarettesPerDay: number;
      };
      scenarios: { current: ForecastScenario; plan: ForecastScenario };
      alerts: { tone: "good" | "warn" | "info"; title: string; text: string }[];
    });

// ---------- Online food lookup (Open Food Facts + USDA) ----------

export interface ExtFood {
  /** ifct = Indian Food Composition Tables 2017 (ICMR-NIN) */
  source: "ifct" | "off" | "usda";
  id: string;
  name: string;
  brand: string | null;
  /** per100 values are per 100 g, or per 100 ml for drinks sold by volume */
  basis: "g" | "ml";
  per100: { kcal: number; protein: number; carbs: number; fat: number; fiber: number | null; sugar: number | null; sodiumMg: number | null; micros?: Micros };
  portions: { label: string; amount: number }[];
  /** false: fetch /catalog/lookup/usda/:id for the portion sizes */
  complete: boolean;
  note?: string;
  /** Open Food Facts: sold in India */
  india?: boolean;
}

export interface FoodLookup {
  /** Indian foods (IFCT 2017 + a few everyday foods it lacks) */
  indian: ExtFood[];
  products: ExtFood[];
  foods: ExtFood[];
  errors: string[];
  productsFirst: boolean;
  /** USDA wasn't searched because Indian foods matched; ?intl=1 adds it */
  hasIntl: boolean;
}

// ---------- My foods, my exercises ----------

export interface Ingredient { name: string; amount: string; calories: number; protein: number; carbs: number; fat: number; micros?: Micros | null }

/** GET /catalog/juices: fresh juices, nutrition per 100 ml */
export interface Juice {
  id: string;
  /** Fresh juices, or milk (Drinks → Milk) */
  group: "juice" | "milk";
  name: string;
  hindi: string;
  emoji: string;
  note: string;
  /** Usually a small shot (amla, karela) */
  shot: boolean;
  per100: { kcal: number; protein: number; carbs: number; fat: number; sugar: number; micros: Micros };
}

/** A member's saved food, salad or meal. Values are per one portion (unit). */
export interface UserFood {
  id: string;
  name: string;
  kind: "food" | "salad" | "meal";
  unit: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  ingredients: Ingredient[] | null;
  servings: number;
  micros: Micros | null;
  timesUsed: number;
}

export interface UserExercise { id: string; name: string; category: string; muscle: string; met: number }

/** Per exercise done in sets: last time's sets and the best weighted set. */
export interface LiftHistory {
  name: string;
  lastDate: string;
  lastSets: ExerciseSet[];
  best: { weightKg: number; reps: number; e1rm: number } | null;
}

// ---------- Calendar ----------

export interface MonthDay {
  date: string;
  foods: number;
  calories: number;
  protein: number;
  cigarettes: number;
  standardDrinks: number;
  sleepHours: number | null;
  exerciseMin: number;
  score: number | null;
}
export interface MonthSummary {
  month: string;
  goals: { calorieGoal: number; proteinG: number | null; sleepGoalHours: number };
  days: MonthDay[];
}

// ---------- Habit effects ----------

export interface Comparison {
  key: string;
  label: string;
  unit: string;
  better: "higher" | "lower";
  with: number;
  without: number;
  nWith: number;
  nWithout: number;
  diff: number;
  worse: boolean;
  text: string;
}

export interface Effects {
  range: { from: string; to: string; days: number };
  daysLogged: number;
  sleepGoalHours: number;
  alcohol: { total: number; drinkingDays: number; heavyDays: number; emptyKcal: number; fatKg: number; comparisons: Comparison[] };
  smoking: { total: number; smokingDays: number; lifeLostMin: number; tarG: number; nicotineMg: number; comparisons: Comparison[] };
  sleep: { nights: number; avgHours: number | null; shortNights: number; debtHours: number; comparisons: Comparison[] };
  weeks: { from: string; drinks: number; cigarettes: number; sleepHours: number | null; score: number | null }[];
}

// ---------- Strength forecast ----------

export interface LiftForecast {
  name: string;
  muscle: string | null;
  sessions: { date: string; weightKg: number; reps: number; e1rm: number }[];
  last: { date: string; weightKg: number; reps: number; e1rm: number };
  best: { date: string; weightKg: number; reps: number; e1rm: number };
  trendPctWeek: number | null;
  action: "heavier" | "hold" | "lighter";
  nextWeightKg: number;
  nextReps: number;
  predictedE1rm: number;
  why: string[];
}

export interface Strength {
  today: string;
  readiness: { score: number; reasons: { text: string; penalty: number }[]; good: string[] };
  weeksInARow: number;
  deloadDue: boolean;
  lifts: LiftForecast[];
}
