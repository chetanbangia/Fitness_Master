import type { Exercise, ExerciseLog } from "./api";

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

/** What was done in a logged workout: "40 kg × 8 × 3 sets", "3 × 15 reps", "2 × 30 s hold". */
export function setsText(e: Pick<ExerciseLog, "weightKg" | "reps" | "sets" | "holdSec">) {
  if (e.weightKg != null) return `${e.weightKg} kg × ${e.reps ?? 1}${e.sets ? ` × ${e.sets} sets` : ""}`;
  if (e.holdSec) return `${e.sets ? `${e.sets} × ` : ""}${e.holdSec} s hold`;
  if (e.reps) return `${e.sets ? `${e.sets} × ` : ""}${e.reps} reps`;
  return null;
}
