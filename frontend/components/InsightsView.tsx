"use client";

import { useEffect, useState } from "react";
import type { DayStats, Insight, Summary } from "@/lib/api";
import { shortDay, weekdayLetter } from "@/lib/date";
import { COMPONENT_META } from "@/lib/meta";
import { BarChart, ScoreBars, ScoreRing } from "./charts";
import { Card, cx, Section, Segmented, Skeleton, useToast } from "./ui";

type MetricKey = "score" | "steps" | "exerciseMin" | "sleepHours" | "calories" | "waterMl" | "standardDrinks" | "cigarettes";

const METRICS: { key: MetricKey; label: string; fmt: (v: number) => string; goal?: (s: Summary) => number; goalLabel?: string }[] = [
  { key: "score", label: "Score", fmt: (v) => `${v}` },
  { key: "steps", label: "Steps", fmt: (v) => v.toLocaleString("en-IN"), goal: (s) => s.goals.stepGoal, goalLabel: "goal" },
  { key: "exerciseMin", label: "Exercise", fmt: (v) => `${v} min`, goal: () => 30, goalLabel: "30 min" },
  { key: "sleepHours", label: "Sleep", fmt: (v) => `${v} h`, goal: (s) => s.goals.sleepGoalHours, goalLabel: "goal" },
  { key: "calories", label: "Calories", fmt: (v) => `${v.toLocaleString("en-IN")} kcal`, goal: (s) => s.goals.calorieGoal, goalLabel: "goal" },
  { key: "waterMl", label: "Water", fmt: (v) => `${(v / 1000).toFixed(1)} L`, goal: (s) => s.goals.waterGoalMl, goalLabel: "goal" },
  { key: "standardDrinks", label: "Alcohol", fmt: (v) => `${v} std drinks` },
  { key: "cigarettes", label: "Cigarettes", fmt: (v) => `${v}` },
];

const TONE = {
  good: { icon: "✓", label: "Good", cls: "bg-good/15 text-good-ink" },
  warn: { icon: "!", label: "Attention", cls: "bg-warn/20 text-warn-ink" },
  info: { icon: "i", label: "Note", cls: "bg-chart/15 text-accent" },
} as const;

export function InsightsView({ fetchSummary }: { fetchSummary: (days: number) => Promise<Summary> }) {
  const toast = useToast();
  const [days, setDays] = useState(7);
  const [data, setData] = useState<Summary | null>(null);
  const [metric, setMetric] = useState<MetricKey>("score");
  const [table, setTable] = useState(false);

  useEffect(() => {
    setData(null);
    fetchSummary(days)
      .then(setData)
      .catch((e) => toast((e as Error).message, "error"));
  }, [days, fetchSummary, toast]);

  return (
    <div>
      <div className="px-4 pb-4">
        <Segmented
          value={days}
          onChange={setDays}
          options={[
            { value: 7, label: "Week" },
            { value: 30, label: "Month" },
            { value: 90, label: "3 Months" },
          ]}
        />
      </div>

      {!data ? (
        <div className="space-y-3 px-4">
          <Skeleton className="h-[200px] rounded-[28px]" />
          <div className="grid grid-cols-2 gap-2.5">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[92px] rounded-[22px]" />)}
          </div>
        </div>
      ) : (
        <div className="stagger">
          <Section>
            <div className="hero rounded-[28px] p-5">
              <div className="flex items-center gap-5">
                <ScoreRing score={data.summary.score} caption="average" onDark />
                <div className="flex-1 space-y-2">
                  <Delta now={data.summary.score} before={data.previous.score} />
                  <p className="text-[13px] text-white/55">
                    Logged on {data.summary.daysLogged} of {days} days
                  </p>
                </div>
              </div>
            </div>
            <Card className="mt-3 p-4">
              <ScoreBars items={COMPONENT_META.map((c) => ({ label: c.label, emoji: c.emoji, value: data.summary.components[c.key] }))} />
            </Card>
          </Section>

          <Section title="Totals">
            <div className="grid grid-cols-2 gap-2.5">
              <Tile emoji="🏃" label="Active minutes" value={`${data.summary.totals.exerciseMin}`} sub={`≈${data.summary.perWeek.exerciseMin}/week · WHO 150`} />
              <Tile emoji="👟" label="Avg steps" value={data.summary.averages.steps?.toLocaleString("en-IN") ?? "–"} sub={`goal ${data.goals.stepGoal.toLocaleString("en-IN")}`} />
              <Tile emoji="😴" label="Avg sleep" value={data.summary.averages.sleepHours != null ? `${data.summary.averages.sleepHours} h` : "–"} sub={`goal ${data.goals.sleepGoalHours} h`} />
              <Tile emoji="🍽️" label="Avg calories" value={data.summary.averages.calories?.toLocaleString("en-IN") ?? "–"} sub={`goal ${data.goals.calorieGoal}`} />
              <Tile
                emoji="🥃"
                label="Standard drinks"
                value={`${data.summary.totals.standardDrinks}`}
                sub={`${data.summary.drinkingDays} drinking day${data.summary.drinkingDays === 1 ? "" : "s"} · prev ${data.previous.totals.standardDrinks}`}
              />
              <Tile
                emoji="🚬"
                label="Cigarettes"
                value={`${data.summary.totals.cigarettes}`}
                sub={`${data.summary.smokingDays} days · prev ${data.previous.totals.cigarettes}`}
              />
            </div>
          </Section>

          <Section
            title="Body & energy"
            footer={
              data.body.bmrKcal == null
                ? "Add age, gender, height and weight in Profile to estimate calories burned."
                : "Estimates: resting burn (Mifflin-St Jeor) × 1.2 + workouts / iPhone active energy. 7,700 kcal ≈ 1 kg."
            }
          >
            <div className="grid grid-cols-2 gap-2.5">
              <Tile
                emoji="🔥"
                label="Daily burn"
                value={data.body.maintenanceKcal?.toLocaleString("en-IN") ?? "–"}
                sub={data.body.bmrKcal ? `resting ${data.body.bmrKcal.toLocaleString("en-IN")} kcal` : "needs profile"}
              />
              <Tile
                emoji="⚖️"
                label="Energy balance"
                value={data.body.energyBalance == null ? "–" : `${data.body.energyBalance > 0 ? "+" : ""}${data.body.energyBalance}`}
                sub={
                  data.body.projectedKgPerWeek == null
                    ? "log food on 3+ days"
                    : `kcal/day · ≈${data.body.projectedKgPerWeek > 0 ? "+" : ""}${data.body.projectedKgPerWeek} kg/week`
                }
              />
              <Tile
                emoji="🥚"
                label="Avg protein"
                value={data.summary.averages.protein != null ? `${data.summary.averages.protein} g` : "–"}
                sub={data.goals.proteinG ? `target ≈${data.goals.proteinG} g` : "add weight in Profile"}
              />
              <Tile
                emoji="🧍"
                label="Weight"
                value={data.body.weightKg != null ? `${data.body.weightKg} kg` : "–"}
                sub={
                  data.body.weightChangeKg != null
                    ? `${data.body.weightChangeKg > 0 ? "+" : ""}${data.body.weightChangeKg} kg this period`
                    : data.body.bmi != null
                      ? `BMI ${data.body.bmi}`
                      : "log it in check-in"
                }
              />
            </div>
          </Section>

          <Section title="Trends">
            <Card className="p-4">
              <div className="no-scrollbar -mx-4 mb-5 flex gap-2 overflow-x-auto px-4">
                {METRICS.map((m) => (
                  <button
                    key={m.key}
                    onClick={() => setMetric(m.key)}
                    className={cx("shrink-0 rounded-full px-3.5 py-1.5 text-[14px] font-medium", metric === m.key ? "bg-ink text-bg" : "bg-fill")}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <Trend data={data} metric={metric} table={table} />
              <button onClick={() => setTable(!table)} className="mt-3 text-[15px] text-accent">
                {table ? "Show chart" : "Show as table"}
              </button>
            </Card>
          </Section>

          <Section title="Insights" footer="Based on general WHO-style guidelines. Not medical advice; see a doctor for health concerns.">
            <div className="space-y-2.5">
              {data.insights.map((i, n) => (
                <InsightCard key={n} insight={i} />
              ))}
            </div>
          </Section>
        </div>
      )}
    </div>
  );
}

function Trend({ data, metric, table }: { data: Summary; metric: MetricKey; table: boolean }) {
  const m = METRICS.find((x) => x.key === metric)!;
  const n = data.days.length;
  const tickEvery = n <= 7 ? 1 : n <= 30 ? 5 : 15;
  const val = (d: DayStats) => {
    const v = d[metric];
    if (metric === "score") return d.score;
    if (!d.hasData && (v === 0 || v == null)) return null;
    return v as number | null;
  };

  if (table) {
    return (
      <div className="max-h-72 overflow-y-auto">
        <table className="w-full text-[15px]">
          <thead className="sticky top-0 bg-card text-left text-[13px] text-ink2">
            <tr>
              <th className="py-1.5 font-medium">Date</th>
              <th className="py-1.5 text-right font-medium">{m.label}</th>
            </tr>
          </thead>
          <tbody>
            {[...data.days].reverse().map((d) => {
              const v = val(d);
              return (
                <tr key={d.date} className="border-t border-sep/50">
                  <td className="py-1.5">{shortDay(d.date)}</td>
                  <td className="py-1.5 text-right tabular-nums">{v == null ? "–" : m.fmt(v)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <BarChart
      data={data.days.map((d, i) => ({
        key: d.date,
        tick: n <= 7 ? weekdayLetter(d.date) : (n - 1 - i) % tickEvery === 0 ? shortDay(d.date).split(" ")[0] : "",
        label: shortDay(d.date),
        value: val(d),
      }))}
      goal={m.goal?.(data)}
      goalLabel={m.goalLabel}
      format={m.fmt}
      max={metric === "score" ? 100 : undefined}
    />
  );
}

function Delta({ now, before }: { now: number | null; before: number | null }) {
  if (now == null) return <p className="text-[15px] text-white/70">No data in this period yet.</p>;
  if (before == null) return <p className="text-[15px] text-white/70">No earlier data to compare with.</p>;
  const d = now - before;
  return (
    <div>
      <p className={cx("num text-[26px] font-bold leading-tight", d > 0 ? "text-[#6ee7a0]" : d < 0 ? "text-[#ff8a80]" : "text-white")}>
        <span className="mr-1 text-[15px]">{d > 0 ? "▲" : d < 0 ? "▼" : "●"}</span>
        {d > 0 ? "+" : ""}
        {d} pts
      </p>
      <p className="text-[13px] text-white/60">vs previous period ({before})</p>
    </div>
  );
}

function Tile({ emoji, label, value, sub }: { emoji: string; label: string; value: string; sub: string }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.07em] text-ink2">
        <span className="text-[14px] normal-case">{emoji}</span> {label}
      </div>
      <div className="num mt-1.5 text-[26px] font-bold leading-tight">{value}</div>
      <div className="mt-0.5 text-[12px] leading-snug text-ink2">{sub}</div>
    </Card>
  );
}

export function InsightCard({ insight }: { insight: Insight }) {
  const t = TONE[insight.tone];
  return (
    <Card className="flex gap-3 p-4">
      <span className={cx("flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[14px] font-bold", t.cls)} aria-label={t.label}>
        {t.icon}
      </span>
      <div>
        <p className="text-[15px] font-semibold">{insight.title}</p>
        <p className="mt-0.5 text-[15px] leading-snug text-ink2">{insight.text}</p>
      </div>
    </Card>
  );
}
