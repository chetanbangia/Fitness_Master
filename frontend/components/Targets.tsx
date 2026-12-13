"use client";

import type { ActivityLevel, Goal, Targets } from "@/lib/api";
import { cx } from "./ui";

export const GOAL_META: Record<Goal, { emoji: string; label: string; detail: string }> = {
  muscle: { emoji: "💪", label: "Build muscle", detail: "Yes, I want good muscle growth" },
  lose: { emoji: "🔥", label: "Lose fat", detail: "Get leaner and keep my muscle" },
  fit: { emoji: "⚖️", label: "Stay fit", detail: "Keep my weight, eat well, feel good" },
};

export const ACTIVITY_META: Record<ActivityLevel, { label: string; detail: string }> = {
  sedentary: { label: "Desk", detail: "Desk job, little walking, no workouts" },
  light: { label: "Light", detail: "Some walking, or 1–2 workouts a week" },
  moderate: { label: "Active", detail: "3–5 workouts a week" },
  active: { label: "Very", detail: "Hard training 6–7 days a week, or a physical job" },
};

/** Macro colours: one per nutrient, used for the bars and the dots in the legends. */
export const MACRO_COLORS = { calories: "#ff9f0a", protein: "#ff375f", carbs: "#0a84ff", fat: "#bf5af2" } as const;

/** The daily plan as a grid: calories, protein, carbs, fat, fibre, water. */
export function TargetsGrid({ t }: { t: Targets }) {
  const items: [string, string, string, string?][] = [
    ["Calories", t.calories.toLocaleString("en-IN"), "kcal / day", MACRO_COLORS.calories],
    ["Protein", `${t.proteinG} g`, `${t.proteinPerKg} g per kg`, MACRO_COLORS.protein],
    ["Carbs", `${t.carbsG} g`, "energy for workouts", MACRO_COLORS.carbs],
    ["Fat", `${t.fatG} g`, "25% of calories", MACRO_COLORS.fat],
    ["Fibre", `${t.fiberG} g`, "dal, veggies, fruit"],
    ["Water", `${(t.waterMl / 1000).toFixed(1)} L`, "35 ml per kg"],
  ];
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {items.map(([label, value, sub, color]) => (
        <div key={label} className="surface rounded-[18px] p-3.5">
          <div className="flex items-center gap-1.5 text-[13px] font-medium text-ink2">
            {color && <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden />}
            {label}
          </div>
          <div className="num mt-0.5 text-[24px] font-bold leading-tight">{value}</div>
          <div className="text-[12px] text-ink2">{sub}</div>
        </div>
      ))}
    </div>
  );
}

/** One line on how the plan was worked out. */
export function planExplainer(t: Targets) {
  const shift = t.calories - t.burnKcal;
  const how =
    t.goal === "muscle"
      ? `${shift > 0 ? `${shift} kcal more than` : "about"} you burn, to build muscle without much fat`
      : t.goal === "lose"
        ? `${Math.abs(shift)} kcal less than you burn: about ${Math.round(((Math.abs(shift) * 7) / 7700) * 10) / 10} kg a week`
        : "the same as you burn, to keep your weight steady";
  return `You burn about ${t.burnKcal.toLocaleString("en-IN")} kcal a day (${t.bmrKcal.toLocaleString("en-IN")} at rest). Eating ${t.calories.toLocaleString("en-IN")} kcal is ${how}.`;
}

/** A horizontal progress bar for one macro: eaten vs target, with what's left. */
export function MacroBar({
  label,
  eaten,
  target,
  unit = "g",
  color,
  dark,
}: {
  label: string;
  eaten: number;
  target: number;
  unit?: string;
  color: string;
  dark?: boolean;
}) {
  const pct = target ? Math.min(1, eaten / target) : 0;
  const left = Math.round(target - eaten);
  const over = left < 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className={cx("flex items-center gap-1.5 text-[15px] font-semibold", dark && "text-white")}>
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden />
          {label}
        </span>
        <span className={cx("num text-[14px]", dark ? "text-white/70" : "text-ink2")}>
          <span className={cx("font-bold", dark ? "text-white" : "text-ink")}>{Math.round(eaten).toLocaleString("en-IN")}</span> / {target.toLocaleString("en-IN")}{unit ? ` ${unit}` : ""}
        </span>
      </div>
      <div className={cx("mt-1.5 h-2.5 overflow-hidden rounded-full", dark ? "bg-white/15" : "bg-fill")}>
        <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${pct * 100}%`, background: color }} />
      </div>
      <div className={cx("mt-1 text-[12px] font-medium", over ? (dark ? "text-[#ffd60a]" : "text-warn-ink") : dark ? "text-white/60" : "text-ink2")}>
        {over ? `${Math.abs(left).toLocaleString("en-IN")}${unit ? ` ${unit}` : ""} over` : left === 0 ? "Goal reached ✓" : `${left.toLocaleString("en-IN")}${unit ? ` ${unit}` : ""} left`}
      </div>
    </div>
  );
}

export const WATER_COLOR = "#0a84ff";
export const STEPS_COLOR = "#30d158";

/** Today's water and steps against the member's goals, with the 7-day averages underneath. */
export function WaterSteps({
  water,
  waterGoal,
  steps,
  stepGoal,
  avgWater,
  avgSteps,
}: {
  water: number;
  waterGoal: number;
  steps: number | null;
  stepGoal: number;
  avgWater: number | null;
  avgSteps: number | null;
}) {
  return (
    <div className="mt-3.5 grid grid-cols-2 gap-4 border-t border-sep/50 pt-3">
      <div>
        <MacroBar label="Water" eaten={water} target={waterGoal} unit="ml" color={WATER_COLOR} />
        <div className="mt-0.5 text-[12px] text-ink2">7-day avg {avgWater != null ? `${(avgWater / 1000).toFixed(1)} L` : "–"}</div>
      </div>
      <div>
        {steps == null ? (
          <>
            <div className="text-[15px] font-semibold">Steps</div>
            <div className="mt-1.5 text-[13px] text-ink2">No iPhone data for today</div>
          </>
        ) : (
          <MacroBar label="Steps" eaten={steps} target={stepGoal} unit="" color={STEPS_COLOR} />
        )}
        <div className="mt-0.5 text-[12px] text-ink2">7-day avg {avgSteps != null ? avgSteps.toLocaleString("en-IN") : "–"}</div>
      </div>
    </div>
  );
}

