"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, type DayLog, type FoodItem, type FoodLog } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { dayTitle, shiftDay, today } from "@/lib/date";
import { LogSheet } from "@/components/LogSheets";
import { MyFoods } from "@/components/MyFoods";
import { MicrosCard } from "@/components/Micros";
import { GOAL_META, MACRO_COLORS, MacroBar, planExplainer, TargetsGrid } from "@/components/Targets";
import { Card, CompactTitle, cx, Section, useToast } from "@/components/ui";

const MEALS = [
  { key: "breakfast", label: "Breakfast", emoji: "🌅" },
  { key: "lunch", label: "Lunch", emoji: "🍛" },
  { key: "snack", label: "Snacks", emoji: "🥜" },
  { key: "dinner", label: "Dinner", emoji: "🌙" },
] as const;

let foodCache: FoodItem[] | null = null;

/**
 * The nutrition portal: what was eaten today against the daily targets, what's left,
 * vitamins and minerals for the day or each meal, every meal with its macros, and protein-rich foods that fit what's left.
 */
export default function NutritionPage() {
  const { targets, profile } = useAuth();
  const toast = useToast();
  const [date, setDate] = useState(today());
  const [day, setDay] = useState<DayLog | null>(null);
  const [foods, setFoods] = useState<FoodItem[]>(foodCache ?? []);
  const [addTo, setAddTo] = useState<string | null>(null);
  const [saved, setSaved] = useState(0);

  const load = useCallback(async () => setDay(await api<DayLog>(`/logs/day?date=${date}`)), [date]);
  useEffect(() => {
    setDay(null);
    load().catch((e) => toast((e as Error).message, "error"));
  }, [load, toast]);
  useEffect(() => {
    if (foodCache) return;
    api<{ foods: FoodItem[] }>("/catalog/foods").then((r) => {
      foodCache = r.foods;
      setFoods(r.foods);
    });
  }, []);

  const totals = useMemo(() => {
    const t = { calories: 0, protein: 0, carbs: 0, fat: 0 };
    for (const f of day?.food ?? []) {
      t.calories += f.calories;
      t.protein += f.protein;
      t.carbs += f.carbs;
      t.fat += f.fat;
    }
    return t;
  }, [day]);

  const remove = async (f: FoodLog) => {
    if (!confirm(`Delete "${f.name}"?`)) return;
    try {
      await api(`/logs/food/${f.id}`, { method: "DELETE" });
      load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const quickAdd = async (f: FoodItem) => {
    try {
      await api("/logs/food", { body: { date, meal: mealNow(), foodItemId: f.id, quantity: 1 } });
      toast(`Added ${f.name} · +${f.protein} g protein`);
      load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const isToday = date === today();
  const kcalLeft = targets ? Math.round(targets.calories - totals.calories) : 0;
  const proteinLeft = targets ? Math.round(targets.proteinG - totals.protein) : 0;

  // Protein-rich foods that still fit in the calories left, best protein per calorie first
  const ideas = useMemo(() => {
    if (!targets || proteinLeft < 8) return [];
    const room = Math.max(kcalLeft, 150);
    return foods
      .filter((f) => f.protein >= 6 && f.calories <= room && f.category !== "Combos & Thali")
      .sort((a, b) => b.protein / b.calories - a.protein / a.calories)
      .slice(0, 5);
  }, [foods, targets, proteinLeft, kcalLeft]);

  return (
    <div>
      <div className="animate-rise flex items-center justify-between px-5 pt-5">
        <CompactTitle title="Nutrition" />
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink2">Nutrition · {dayTitle(date)}</p>
          <h1 className="text-[34px] font-extrabold leading-tight tracking-[-0.03em]">Fuel</h1>
        </div>
        <div className="flex items-center gap-2">
        <Link href="/calendar" aria-label="Food calendar" className="liquid pressable flex h-11 w-11 items-center justify-center rounded-full text-[20px]">
          📅
        </Link>
        <div className="liquid flex items-center rounded-full p-1">
          <NavBtn onClick={() => setDate(shiftDay(date, -1))} label="Previous day">‹</NavBtn>
          <NavBtn onClick={() => setDate(shiftDay(date, 1))} label="Next day" disabled={isToday}>›</NavBtn>
        </div>
        </div>
      </div>

      <div className="stagger">
        {!targets ? (
          <Section className="pt-4">
            <Link href="/setup" className="surface pressable flex items-center gap-3.5 rounded-[22px] p-4">
              <span className="text-[34px]" aria-hidden>🎯</span>
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-semibold">Set your goal</span>
                <span className="block text-[14px] text-ink2">Add height, weight, age and goal to get your protein and macro targets</span>
              </span>
              <span className="text-[22px] text-ink2">›</span>
            </Link>
          </Section>
        ) : (
          <Section className="pt-4">
            <div className="hero rim relative overflow-hidden rounded-[30px] p-5">
              <div aria-hidden className="pointer-events-none absolute -top-16 -right-10 h-56 w-56 rounded-full opacity-40 blur-3xl" style={{ background: MACRO_COLORS.protein }} />
              <div className="relative flex items-center gap-5">
                <CalorieRing eaten={totals.calories} target={targets.calories} />
                <div className="min-w-0 flex-1">
                  <div className="text-[12px] font-semibold uppercase tracking-[0.08em] text-white/55">
                    {kcalLeft >= 0 ? "Left today" : "Over today"}
                  </div>
                  <div className="num text-[34px] font-extrabold leading-none text-white">
                    {Math.abs(kcalLeft).toLocaleString("en-IN")}
                    <span className="ml-1 text-[16px] font-semibold text-white/60">kcal</span>
                  </div>
                  <div className="mt-2 text-[13px] text-white/60">
                    {GOAL_META[targets.goal].emoji} {GOAL_META[targets.goal].label} · {targets.calories.toLocaleString("en-IN")} kcal goal
                  </div>
                  <div className="mt-1 text-[13px] font-semibold text-white">
                    {proteinLeft > 0 ? `${proteinLeft} g protein still to go` : "Protein goal reached 💪"}
                  </div>
                </div>
              </div>
              <div className="relative mt-5 space-y-3.5">
                <MacroBar dark label="Protein" eaten={totals.protein} target={targets.proteinG} color={MACRO_COLORS.protein} />
                <MacroBar dark label="Carbs" eaten={totals.carbs} target={targets.carbsG} color={MACRO_COLORS.carbs} />
                <MacroBar dark label="Fat" eaten={totals.fat} target={targets.fatG} color={MACRO_COLORS.fat} />
              </div>
            </div>
          </Section>
        )}

        {day && day.food.length > 0 && (
          <Section title="Vitamins & minerals">
            <MicrosCard food={day.food} fiberG={targets?.fiberG} />
          </Section>
        )}

        {isToday && ideas.length > 0 && (
          <Section title={`Ideas for the ${proteinLeft} g protein left`} footer="Tap + to add one serving to your current meal.">
            <div className="surface overflow-hidden rounded-[22px] [&>*+*]:border-t [&>*+*]:border-sep/50">
              {ideas.map((f) => (
                <div key={f.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[16px] font-semibold">{f.name}</div>
                    <div className="text-[13px] text-ink2">
                      {f.unit} · <span className="font-semibold text-ink">{f.protein} g protein</span> · {f.calories} kcal
                    </div>
                  </div>
                  <button
                    onClick={() => quickAdd(f)}
                    aria-label={`Add ${f.name}`}
                    className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[22px] font-semibold leading-none text-accent"
                  >
                    +
                  </button>
                </div>
              ))}
            </div>
          </Section>
        )}

        {MEALS.map((m) => {
          const items = (day?.food ?? []).filter((f) => f.meal === m.key);
          const kcal = Math.round(items.reduce((s, f) => s + f.calories, 0));
          const prot = Math.round(items.reduce((s, f) => s + f.protein, 0));
          return (
            <Section key={m.key}>
              <Card className="overflow-hidden">
                <div className="flex items-center gap-3 px-4 pt-3.5 pb-3">
                  <span className="text-[24px]" aria-hidden>{m.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[17px] font-bold">{m.label}</div>
                    <div className="text-[13px] text-ink2">{items.length ? `${kcal.toLocaleString("en-IN")} kcal · ${prot} g protein` : "Nothing yet"}</div>
                  </div>
                  <button onClick={() => setAddTo(m.key)} className="pressable rounded-full bg-accent/15 px-3.5 py-1.5 text-[14px] font-semibold text-accent">
                    + Add
                  </button>
                </div>
                {items.map((f) => (
                  <button key={f.id} onClick={() => remove(f)} className="flex w-full items-center gap-3 border-t border-sep/50 px-4 py-2.5 text-left active:bg-fill">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[15px] font-medium">{f.name}</div>
                      <div className="num text-[12px] text-ink2">
                        {f.quantity}× {f.unit}
                      </div>
                    </div>
                    <div className="num flex shrink-0 gap-2 text-[12px] font-semibold">
                      <Macro color={MACRO_COLORS.protein} v={f.protein} l="P" />
                      <Macro color={MACRO_COLORS.carbs} v={f.carbs} l="C" />
                      <Macro color={MACRO_COLORS.fat} v={f.fat} l="F" />
                    </div>
                    <div className="num w-12 shrink-0 text-right text-[15px] font-semibold">{Math.round(f.calories)}</div>
                  </button>
                ))}
              </Card>
            </Section>
          );
        })}
        {day && day.food.length > 0 && <p className="-mt-3 px-5 pb-6 text-[13px] text-ink2">Tap a food to delete it. P = protein, C = carbs, F = fat, in grams.</p>}

        <MyFoods
          version={saved}
          onAdd={async (f) => {
            await api("/logs/food", { body: { date, meal: mealNow(), userFoodId: f.id, quantity: 1 } });
            toast(`Added ${f.name}`);
            await load();
          }}
        />

        {targets && (
          <Section title="Your daily plan" footer={planExplainer(targets)}>
            <TargetsGrid t={targets} />
            <Link href="/setup" className="surface pressable mt-2.5 flex items-center justify-between rounded-[18px] px-4 py-3.5 text-[16px] font-semibold text-accent">
              Update weight or goal
              <span className="text-[13px] font-medium text-ink2">
                {profile?.weightKg} kg · BMI {targets.bmi}
              </span>
            </Link>
          </Section>
        )}
      </div>

      <LogSheet kind={addTo ? "food" : null} meal={addTo ?? undefined} date={date} onClose={() => setAddTo(null)} onSaved={() => {
          setSaved((v) => v + 1);
          load().catch(() => {});
        }} />
    </div>
  );
}

function Macro({ color, v, l }: { color: string; v: number; l: string }) {
  return (
    <span className="flex items-center gap-1 text-ink2">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} aria-hidden />
      {Math.round(v)}
      <span className="sr-only">g {l === "P" ? "protein" : l === "C" ? "carbs" : "fat"}</span>
      <span aria-hidden>{l}</span>
    </span>
  );
}

function CalorieRing({ eaten, target }: { eaten: number; target: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const pct = target ? Math.min(1, eaten / target) : 0;
  const over = eaten > target;
  return (
    <div className="relative h-[124px] w-[124px] shrink-0">
      <svg viewBox="0 0 124 124" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="62" cy="62" r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="12" />
        <circle
          cx="62"
          cy="62"
          r={r}
          fill="none"
          stroke={over ? "#ffd60a" : MACRO_COLORS.calories}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct)}
          className="transition-[stroke-dashoffset] duration-1000 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
        <span className="num text-[24px] font-extrabold leading-none">{Math.round(eaten).toLocaleString("en-IN")}</span>
        <span className="text-[11px] font-medium text-white/60">eaten</span>
      </div>
    </div>
  );
}

function NavBtn({ children, onClick, label, disabled }: { children: React.ReactNode; onClick: () => void; label: string; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cx("pressable flex h-9 w-9 items-center justify-center rounded-full text-[24px] leading-none text-accent transition-colors active:bg-fill disabled:opacity-25")}
    >
      {children}
    </button>
  );
}

function mealNow() {
  const h = new Date().getHours();
  if (h < 11) return "breakfast";
  if (h < 16) return "lunch";
  if (h < 19) return "snack";
  return "dinner";
}
