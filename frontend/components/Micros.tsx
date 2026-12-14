"use client";

import { useMemo, useState } from "react";
import type { FoodLog } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { MICRO_KEYS, MICRO_META, microNum, microTarget, microText, sumMicros, topMicros, type MicroKey, type Micros } from "@/lib/micros";
import { Chips, cx } from "./ui";

/** Vitamins and minerals of one portion, shown under the macros while logging: the top few, then all. */
export function MicroPreview({ micros, note }: { micros: Micros | null | undefined; note?: string }) {
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  if (!micros || !Object.keys(micros).length) {
    return <p className="mt-3 text-center text-[12px] text-ink2">No vitamin and mineral values for this food.</p>;
  }
  const top = topMicros(micros, profile?.gender);
  const keys = MICRO_KEYS.filter((k) => micros[k] != null);
  return (
    <div className="mt-3">
      {top.length > 0 && (
        <div className="flex flex-wrap justify-center gap-1.5">
          {top.map((t) => (
            <span key={t.key} className="rounded-full bg-fill px-2.5 py-1 text-[12px] font-semibold">
              {MICRO_META[t.key].short} <span className="num text-ink2">{Math.round(t.pct)}%</span>
            </span>
          ))}
        </div>
      )}
      <button type="button" className="mx-auto mt-2 block text-[13px] font-medium text-accent" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? "Hide vitamins & minerals" : `All vitamins & minerals (${keys.length})`}
      </button>
      {open && (
        <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px]">
          {keys.map((k) => {
            const t = microTarget(k, profile?.gender);
            return (
              <div key={k} className="flex justify-between gap-2 border-b border-sep/40 py-1">
                <span className="truncate text-ink2">{MICRO_META[k].short}</span>
                <span className="num shrink-0 font-semibold">
                  {microText(k, micros[k]!)}
                  {t && k !== "sodium" ? <span className="ml-1 font-normal text-ink2">{Math.round((micros[k]! / t) * 100)}%</span> : null}
                </span>
              </div>
            );
          })}
        </div>
      )}
      {open && <p className="mt-2 text-center text-[11px] leading-snug text-ink2">% of the daily need (ICMR-NIN 2020).{note ? ` ${note}` : ""}</p>}
    </div>
  );
}

const MEAL_CHIPS = [
  { value: "all", label: "All day" },
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch", label: "Lunch" },
  { value: "snack", label: "Snacks" },
  { value: "dinner", label: "Dinner" },
];

/** Shown first; the rest behind "Show all". */
const KEY_ONES: MicroKey[] = ["magnesium", "iron", "calcium", "zinc", "potassium", "vitC", "vitD", "b12", "vitA", "folate", "fiber", "sodium"];
const GROUPS: { title: string; keys: MicroKey[] }[] = [
  { title: "Minerals", keys: ["magnesium", "iron", "calcium", "zinc", "potassium", "phosphorus", "selenium"] },
  { title: "Vitamins", keys: ["vitC", "vitD", "b12", "vitA", "folate", "vitE", "vitK", "b1", "b2", "b3", "b6"] },
  { title: "Fibre & sodium", keys: ["fiber", "sodium"] },
];

/**
 * The day's vitamins and minerals against the ICMR-NIN daily allowance, for the whole day or one meal.
 * Only what is known is added up; entries typed in without values are counted and named.
 */
export function MicrosCard({ food, fiberG }: { food: FoodLog[]; fiberG?: number }) {
  const { profile } = useAuth();
  const [meal, setMeal] = useState("all");
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<MicroKey | null>(null);
  const items = meal === "all" ? food : food.filter((f) => f.meal === meal);
  const { total, known } = useMemo(() => sumMicros(items.map((f) => f.micros)), [items]);
  const missing = items.filter((f) => !f.micros);
  const counted = items.length - missing.length;

  return (
    <div className="surface rounded-[22px] p-4">
      <Chips value={meal} onChange={setMeal} options={MEAL_CHIPS} />
      {!items.length ? (
        <p className="mt-4 px-1 text-[15px] text-ink2">Nothing logged{meal === "all" ? " yet" : " for this meal"}.</p>
      ) : !counted ? (
        <p className="mt-4 px-1 text-[15px] text-ink2">These foods were typed in without vitamin and mineral values.</p>
      ) : (
        <>
          {GROUPS.map((g) => {
            const keys = g.keys.filter((k) => all || KEY_ONES.includes(k));
            if (!keys.length) return null;
            return (
              <div key={g.title} className="mt-4">
                <p className="mb-1 px-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink2">{g.title}</p>
                {keys.map((k) => (
                  <MicroBar
                    key={k}
                    k={k}
                    value={total[k] ?? null}
                    target={microTarget(k, profile?.gender, fiberG)}
                    partial={(known[k] ?? 0) < counted}
                    open={open === k}
                    onToggle={() => setOpen(open === k ? null : k)}
                  />
                ))}
              </div>
            );
          })}
          <button type="button" className="mt-3 px-1 text-[14px] font-semibold text-accent" onClick={() => setAll(!all)}>
            {all ? "Show fewer" : "Show all 20"}
          </button>
          <p className="mt-2 px-1 text-[12px] leading-snug text-ink2">
            {meal === "all" ? "Bars show the day's need" : "Bars show how much of the day's need this meal covers"} (ICMR-NIN 2020, {profile?.gender === "female" ? "women" : profile?.gender === "male" ? "men" : "adults"}). Tap one for good sources.
            {missing.length > 0 && ` Not counted: ${missing.map((f) => f.name).slice(0, 3).join(", ")}${missing.length > 3 ? ` and ${missing.length - 3} more` : ""} (typed in without values).`}
          </p>
        </>
      )}
    </div>
  );
}

function MicroBar({ k, value, target, partial, open, onToggle }: { k: MicroKey; value: number | null; target: number | null; partial: boolean; open: boolean; onToggle: () => void }) {
  const meta = MICRO_META[k];
  const limit = k === "sodium";
  const pct = value != null && target ? (value / target) * 100 : 0;
  const over = limit && pct > 100;
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} className="block w-full rounded-xl px-1 py-1.5 text-left active:bg-fill">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[15px] font-medium">{meta.label.replace(/ \(.*\)/, "")}</span>
        <span className="num text-[13px] text-ink2">
          {value == null ? (
            "not known"
          ) : (
            <>
              <span className="font-semibold text-ink">{microNum(value)}</span>
              {target ? ` / ${microNum(target)}` : ""} {meta.unit}
              {limit ? " limit" : ""}
              {partial && <span title="Some foods have no value for this"> *</span>}
            </>
          )}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-fill">
        <div className={cx("h-full rounded-full", over ? "bg-warn" : "bg-accent")} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      {over && <p className="mt-1 text-[12px] font-medium text-warn-ink">⚠ Over the daily limit</p>}
      {open && (
        <p className="mt-1.5 text-[13px] leading-snug text-ink2">
          {meta.why}. {limit ? "Comes from" : "Good sources"}: {meta.sources}.{partial ? " * Some foods today have no value for this, so the real total is higher." : ""}
        </p>
      )}
    </button>
  );
}
