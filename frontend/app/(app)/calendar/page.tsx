"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, type DayLog, type FoodLog, type MonthDay, type MonthSummary } from "@/lib/api";
import { dayTitle, fromDay, today } from "@/lib/date";
import { Card, cx, LargeTitle, Section, Skeleton, useToast } from "@/components/ui";

const MEALS = [
  { key: "breakfast", label: "Breakfast", emoji: "🌅" },
  { key: "lunch", label: "Lunch", emoji: "🍛" },
  { key: "snack", label: "Snacks", emoji: "🥜" },
  { key: "dinner", label: "Dinner", emoji: "🌙" },
] as const;

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

const STATUS = {
  under: { label: "Under goal", color: "var(--chart)" },
  on: { label: "On goal (±10%)", color: "var(--good)" },
  over: { label: "Over goal", color: "var(--warn)" },
} as const;

function calStatus(d: MonthDay, goal: number): keyof typeof STATUS | null {
  if (!d.foods || !goal) return null;
  const r = d.calories / goal;
  return r < 0.9 ? "under" : r > 1.1 ? "over" : "on";
}

const monthOf = (day: string) => day.slice(0, 7);
function shiftMonth(m: string, n: number) {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(y, mo - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function mealNow() {
  const h = new Date().getHours();
  if (h < 11) return "breakfast";
  if (h < 16) return "lunch";
  if (h < 19) return "snack";
  return "dinner";
}

/** A month of food logs: tap a day to see what was eaten and add any of it again today. */
export default function CalendarPage() {
  const toast = useToast();
  const thisMonth = monthOf(today());
  const [month, setMonth] = useState(thisMonth);
  const [data, setData] = useState<MonthSummary | null>(null);
  const [picked, setPicked] = useState<string>(today());
  const [day, setDay] = useState<DayLog | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    api<MonthSummary>(`/logs/month?month=${month}`)
      .then(setData)
      .catch((e) => toast((e as Error).message, "error"));
  }, [month, toast]);

  const loadDay = useCallback(() => {
    setDay(null);
    api<DayLog>(`/logs/day?date=${picked}`)
      .then(setDay)
      .catch((e) => toast((e as Error).message, "error"));
  }, [picked, toast]);
  useEffect(loadDay, [loadDay]);

  const cells = useMemo(() => {
    if (!data) return [];
    const first = fromDay(`${month}-01`);
    const lead = (first.getDay() + 6) % 7; // Monday first
    return [...Array<null>(lead).fill(null), ...data.days];
  }, [data, month]);

  const goal = data?.goals.calorieGoal ?? 0;
  const logged = data?.days.filter((d) => d.foods > 0) ?? [];
  const avg = logged.length ? Math.round(logged.reduce((s, d) => s + d.calories, 0) / logged.length) : null;

  const readd = async (f: FoodLog) => {
    setAdding(f.id);
    try {
      const base = { date: today(), meal: mealNow() };
      const custom = { ...base, name: f.name, quantity: f.quantity, unit: f.unit, calories: f.calories, protein: f.protein, carbs: f.carbs, fat: f.fat };
      const body = f.userFoodId
        ? { ...base, userFoodId: f.userFoodId, quantity: f.quantity }
        : f.foodItemId
          ? { ...base, foodItemId: f.foodItemId, quantity: f.quantity }
          : custom;
      // A saved food that was deleted since: add it again with the values from that day
      await api("/logs/food", { body }).catch((e) => (f.userFoodId ? api("/logs/food", { body: custom }) : Promise.reject(e)));
      toast(`Added ${f.name} to today`);
      if (monthOf(today()) === month) api<MonthSummary>(`/logs/month?month=${month}`).then(setData).catch(() => {});
      if (picked === today()) loadDay();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setAdding(null);
    }
  };

  const monthName = fromDay(`${month}-01`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const total = day?.food.reduce((s, f) => ({ kcal: s.kcal + f.calories, p: s.p + f.protein }), { kcal: 0, p: 0 });

  return (
    <div>
      <LargeTitle
        title="Food calendar"
        subtitle="What you ate, day by day"
        right={
          <Link href="/nutrition" className="liquid pressable rounded-full px-3.5 py-2 text-[15px] font-semibold text-accent">
            Done
          </Link>
        }
      />

      <Section>
        <Card className="p-3">
          <div className="flex items-center justify-between px-1 pb-2">
            <button type="button" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month" className="pressable h-9 w-9 rounded-full text-[24px] text-accent">
              ‹
            </button>
            <p className="text-[17px] font-semibold">{monthName}</p>
            <button
              type="button"
              onClick={() => setMonth(shiftMonth(month, 1))}
              disabled={month >= thisMonth}
              aria-label="Next month"
              className="pressable h-9 w-9 rounded-full text-[24px] text-accent disabled:opacity-25"
            >
              ›
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-ink2">
            {WEEKDAYS.map((w, i) => (
              <div key={i}>{w}</div>
            ))}
          </div>
          {!data ? (
            <Skeleton className="mt-2 h-[260px] rounded-[16px]" />
          ) : (
            <div className="mt-1 grid grid-cols-7 gap-1">
              {cells.map((d, i) => {
                if (!d) return <div key={`e${i}`} />;
                const st = calStatus(d, goal);
                const future = d.date > today();
                return (
                  <button
                    type="button"
                    key={d.date}
                    disabled={future}
                    onClick={() => setPicked(d.date)}
                    aria-label={`${dayTitle(d.date)}: ${d.foods ? `${d.calories} kcal, ${STATUS[st!].label}` : "nothing logged"}${d.cigarettes ? `, ${d.cigarettes} cigarettes` : ""}${d.standardDrinks ? `, ${d.standardDrinks} drinks` : ""}`}
                    className={cx(
                      "flex min-h-[58px] flex-col items-center rounded-[12px] px-0.5 py-1 transition-colors disabled:opacity-30",
                      d.date === picked ? "bg-accent/15 ring-2 ring-accent" : "active:bg-fill",
                    )}
                  >
                    <span className={cx("text-[14px] font-semibold", d.date === today() && "text-accent")}>{Number(d.date.slice(8))}</span>
                    {st ? (
                      <span className="mt-0.5 flex items-center gap-0.5">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS[st].color }} />
                        <span className="num text-[10px] text-ink2">{d.calories >= 1000 ? `${(d.calories / 1000).toFixed(1)}k` : d.calories}</span>
                      </span>
                    ) : (
                      <span className="h-[15px]" />
                    )}
                    <span className="text-[9px] leading-none">
                      {d.cigarettes > 0 && "🚬"}
                      {d.standardDrinks > 0 && "🥃"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 px-1 text-[11px] text-ink2">
            {Object.values(STATUS).map((s) => (
              <span key={s.label} className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
                {s.label}
              </span>
            ))}
            <span>🚬 smoked · 🥃 drank</span>
          </div>
        </Card>
        {data && (
          <p className="px-1 pt-2.5 text-[13px] text-ink2">
            {logged.length} day{logged.length === 1 ? "" : "s"} logged this month
            {avg != null && ` · average ${avg.toLocaleString("en-IN")} kcal`} · goal {goal.toLocaleString("en-IN")} kcal
          </p>
        )}
      </Section>

      <Section title={dayTitle(picked)}>
        {!day ? (
          <Skeleton className="h-[140px] rounded-[22px]" />
        ) : !day.food.length ? (
          <Card className="p-5 text-center text-[15px] text-ink2">Nothing eaten was logged on this day.</Card>
        ) : (
          <div className="space-y-2.5">
            <p className="px-1 text-[15px]">
              <span className="num font-semibold">{Math.round(total!.kcal).toLocaleString("en-IN")} kcal</span>
              <span className="text-ink2"> · {Math.round(total!.p)} g protein · {day.food.length} items</span>
            </p>
            {MEALS.map((m) => {
              const items = day.food.filter((f) => f.meal === m.key);
              if (!items.length) return null;
              return (
                <Card key={m.key} className="overflow-hidden">
                  <p className="px-4 pt-3 pb-1 text-[13px] font-semibold text-ink2">
                    {m.emoji} {m.label}
                  </p>
                  {items.map((f) => (
                    <div key={f.id} className="flex items-center gap-3 border-t border-sep/50 px-4 py-2.5 first-of-type:border-0">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[16px]">{f.name}</p>
                        <p className="truncate text-[13px] text-ink2">
                          {f.quantity} × {f.unit} · {Math.round(f.calories)} kcal · {Math.round(f.protein)} g protein
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => readd(f)}
                        disabled={adding === f.id}
                        className="liquid pressable shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold text-accent disabled:opacity-40"
                        aria-label={`Add ${f.name} again today`}
                      >
                        {adding === f.id ? "…" : "+ Today"}
                      </button>
                    </div>
                  ))}
                </Card>
              );
            })}
            <p className="px-1 text-[13px] text-ink2">“+ Today” adds the same amount to today, under the meal for the current time.</p>
          </div>
        )}
      </Section>
    </div>
  );
}
