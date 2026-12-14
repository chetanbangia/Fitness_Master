import type { Exercise, ExerciseLog, ExerciseSet } from "./api";

/** Exercise pictures from free-exercise-db (public domain), served by the jsDelivr CDN. */
export const exerciseImage = (path: string) => `https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/exercises/${path}`;

export const CATEGORY_EMOJI: Record<string, string> = {
  Weights: "🏋️",
  Bodyweight: "🤸",
  Stretching: "🧘",
  Cardio: "🏃",
  Plyometrics: "⚡",
  "Yoga & Pilates": "🪷",
  "Gym sessions": "💪",
  Sports: "🏏",
  Outdoor: "🥾",
};

/** The order categories appear in the workout picker. */
export const CATEGORY_ORDER = ["Weights", "Bodyweight", "Stretching", "Cardio", "Yoga & Pilates", "Plyometrics", "Gym sessions", "Sports", "Outdoor"];

/** Weight lifted: the heaviest set is tracked for the strength forecast. */
export const isWeighted = (category: string) => category === "Weights";
/** Reps and sets without a weight. */
export const isRepBased = (category: string) => category === "Bodyweight" || category === "Plyometrics";
export const isStretch = (category: string) => category === "Stretching";
/** Done in sets inside a gym session, with no time of its own (same list as the backend). */
export const SET_CATEGORIES = ["Weights", "Bodyweight", "Plyometrics", "Stretching"];
export const isSetBased = (category: string | null | undefined) => !!category && SET_CATEGORIES.includes(category);

/** "07:00" → "7:00 am" */
export function clockText(t: string) {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
/** The current local time as "HH:MM". */
export function nowClock() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
/** 125 → "2 h 5 min" */
export function durationText(min: number) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}
/** Minutes from "HH:MM" to "HH:MM" (past midnight counts into the next day). */
export function minutesBetween(start: string, end: string) {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const d = toMin(end) - toMin(start);
  return d >= 0 ? d : d + 24 * 60;
}

/** Body areas for the filter, from the muscle group. */
const AREA: Record<string, string> = {
  Chest: "Chest",
  Back: "Back",
  Shoulders: "Shoulders",
  Biceps: "Arms",
  Triceps: "Arms",
  Forearms: "Arms",
  Core: "Core",
  Quads: "Legs",
  Hamstrings: "Legs",
  Calves: "Legs",
  Glutes: "Glutes & hips",
  Hips: "Glutes & hips",
  Neck: "Neck",
  "Full body": "Full body",
};
export const AREAS = ["Chest", "Back", "Shoulders", "Arms", "Core", "Legs", "Glutes & hips", "Neck", "Full body"];
export const muscleGroup = (muscle: string | null | undefined) => (muscle ? muscle.split(" · ")[0] : null);
export const areaOf = (muscle: string | null | undefined) => AREA[muscleGroup(muscle) ?? ""] ?? null;

export const EQUIPMENT_LABEL: Record<string, string> = {
  "body only": "No equipment",
  dumbbell: "Dumbbell",
  barbell: "Barbell",
  machine: "Machine",
  cable: "Cable",
  kettlebells: "Kettlebell",
  bands: "Resistance band",
  "e-z curl bar": "EZ bar",
  "medicine ball": "Medicine ball",
  "exercise ball": "Gym ball",
  "foam roll": "Foam roller",
  other: "Other",
};

/** "Hold 30 s · each side" / "10 reps · each side" for stretches and drills. */
export function doseText(e: Pick<Exercise, "holdSec" | "reps" | "perSide">) {
  const base = e.holdSec ? `Hold ${e.holdSec} s` : e.reps ? `${e.reps} reps` : null;
  return base && e.perSide ? `${base} · each side` : base;
}

/** Seconds as "45 s", "1 min 30 s". */
export const secText = (sec: number) => (sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)} min${sec % 60 ? ` ${sec % 60} s` : ""}`);

/** One set: "17.5 kg × 8", "15 reps", "45 s", "30 reps in 45 s". */
export function setText(s: ExerciseSet) {
  if (s.weightKg != null) return `${s.weightKg} kg × ${s.reps ?? 1}`;
  if (s.reps && s.holdSec) return `${s.reps} reps in ${secText(s.holdSec)}`;
  if (s.holdSec) return secText(s.holdSec);
  if (s.reps) return `${s.reps} reps`;
  return "";
}

/** What was done, set by set, with repeats grouped: "40 kg × 8 (3 sets), 42.5 kg × 6 (2 sets)". */
export function setsText(e: Pick<ExerciseLog, "setList"> & Partial<Pick<ExerciseLog, "weightKg" | "reps" | "sets" | "holdSec">>) {
  if (e.setList?.length) {
    const groups: { text: string; n: number }[] = [];
    for (const s of e.setList) {
      const text = setText(s);
      const last = groups[groups.length - 1];
      if (last && last.text === text) last.n++;
      else groups.push({ text, n: 1 });
    }
    return groups.map((g) => (g.n > 1 ? `${g.text} (${g.n} sets)` : g.text)).join(", ");
  }
  // iPhone workouts and timed activities may still carry rounds
  if (e.reps && !e.weightKg) return `${e.reps} ${e.reps === 1 ? "round" : "rounds"}`;
  return null;
}
