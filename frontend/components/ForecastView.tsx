"use client";

import { useEffect, useState } from "react";
import type { Forecast, ForecastDay, ForecastScenario } from "@/lib/api";
import { fromDay } from "@/lib/date";
import { minutesText } from "@/lib/harms";
import { scoreStatus, ScoreRing } from "./charts";
import { InsightCard } from "./InsightsView";
import { Card, cx, Section, Segmented, Skeleton, useToast } from "./ui";

type Mode = "current" | "plan";

const dayLabel = (d: string) => fromDay(d).toLocaleDateString("en-IN", { weekday: "short", day: "numeric" });
const signed = (n: number, digits = 1) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(digits)}`;

const CONFIDENCE = {
  high: { label: "High confidence", dot: "var(--good)" },
  medium: { label: "Medium confidence", dot: "var(--warn)" },
  low: { label: "Low confidence", dot: "var(--crit)" },
} as const;

/** Next 3–7 days, projected from the last 14 days of habits. */
export function ForecastView({ fetchForecast, who = "you" }: { fetchForecast: (days: number) => Promise<Forecast>; who?: string }) {
  const toast = useToast();
  const [days, setDays] = useState(7);
  const [mode, setMode] = useState<Mode>("current");
  const [data, setData] = useState<Forecast | null>(null);
  const [table, setTable] = useState(false);

  useEffect(() => {
    setData(null);
    fetchForecast(days)
      .then(setData)
      .catch((e) => toast((e as Error).message, "error"));
  }, [days, fetchForecast, toast]);

  return (
    <div>
      <Section title="Forecast">
        <Segmented
          value={days}
          onChange={setDays}
          options={[
            { value: 3, label: "3 days" },
            { value: 5, label: "5 days" },
            { value: 7, label: "7 days" },
          ]}
        />
        {data?.ready && (
          <div className="mt-2.5">
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: "current" as Mode, label: "Current habits" },
                { value: "plan" as Mode, label: "If following the plan" },
              ]}
            />
          </div>
        )}
      </Section>

      {!data ? (
        <div className="space-y-3 px-4 pb-6">
          <Skeleton className="h-[180px] rounded-[28px]" />
          <Skeleton className="h-[160px] rounded-[22px]" />
        </div>
      ) : !data.ready ? (
        <Section>
          <Card className="p-5 text-center">
            <div className="text-[34px]">🔮</div>
            <p className="mt-1 text-[17px] font-semibold">Not enough data yet</p>
            <p className="mt-1 text-[15px] text-ink2">
              The forecast needs at least {data.minDays} logged days in the last 2 weeks ({data.daysLogged} so far). Log food, sleep and
              activity for a few days and it switches on.
            </p>
            <div className="mx-auto mt-4 h-2 max-w-[220px] overflow-hidden rounded-full bg-fill">
              <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (data.daysLogged / data.minDays) * 100)}%` }} />
            </div>
          </Card>
        </Section>
      ) : (
        <Ready data={data} mode={mode} table={table} setTable={setTable} who={who} />
      )}
    </div>
  );
}

function Ready({ data, mode, table, setTable, who }: { data: Extract<Forecast, { ready: true }>; mode: Mode; table: boolean; setTable: (v: boolean) => void; who: string }) {
  const s = data.scenarios[mode];
  const cur = data.scenarios.current;
  const plan = data.scenarios.plan;
  const lastDay = s.days.at(-1)!;
  const conf = CONFIDENCE[data.confidence];

  return (
    <div className="stagger">
      <Section>
        <div className="hero rounded-[28px] p-5">
          <div className="flex items-center gap-5">
            <ScoreRing score={s.avgScore} caption={`next ${data.horizon} days`} onDark />
            <div className="min-w-0 flex-1 space-y-1.5 text-white">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/12 px-2.5 py-0.5 text-[12px] font-semibold text-white/90">
                <span className="h-2 w-2 rounded-full" style={{ background: conf.dot }} aria-hidden />
                {conf.label}
              </span>
              {lastDay.weightKg != null && data.startWeightKg != null ? (
                <p className="text-[15px] leading-snug">
                  Weight <span className="num font-semibold">{data.startWeightKg} → {lastDay.weightKg} kg</span>
                  <span className="block text-[13px] text-white/55">
                    likely {lastDay.weightLow}–{lastDay.weightHigh} kg on {dayLabel(lastDay.date)}
                  </span>
                </p>
              ) : (
                <p className="text-[13px] text-white/60">Weight: log every meal or weigh in 4+ times a week to forecast it.</p>
              )}
              {s.sleepDebtEnd != null && (
                <p className="text-[13px] text-white/70">
                  Sleep debt <span className="num font-semibold text-white">{s.sleepDebtEnd} h</span> over 7 nights
                </p>
              )}
            </div>
          </div>
        </div>
      </Section>

      <Section title="Day by day">
        <Card className="p-4">
          {table ? <DayTable days={s.days} /> : <ScoreChart days={s.days} />}
          <button onClick={() => setTable(!table)} className="mt-3 text-[15px] text-accent">
            {table ? "Show chart" : "Show as table"}
          </button>
        </Card>
      </Section>

      {mode === "current" && data.alerts.length > 0 && (
        <Section title="What to expect">
          <div className="space-y-2.5">
            {data.alerts.map((a, i) => (
              <InsightCard key={i} insight={a} />
            ))}
          </div>
        </Section>
      )}
      <PlanDiff cur={cur} plan={plan} horizon={data.horizon} who={who} />

      <Section
        title="How this is worked out"
        footer="A short-term projection from logged habits, not a medical prediction. The more complete the logs, the closer it gets."
      >
        <Card className="space-y-2 p-4 text-[14px] leading-snug text-ink2">
          <p>
            Based on {data.daysLogged} logged days ({fromDay(data.basedOn.from).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} to{" "}
            {fromDay(data.basedOn.to).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}). Recent days count most, and each weekday
            follows its own pattern (gym days, weekend drinks).
          </p>
          <p>
            {data.weight.method === "scale"
              ? `Weight follows the trend of ${data.weight.weighIns} weigh-ins: ${signed(data.weight.kgPerWeek!, 2)} kg a week. That already includes anything not logged.`
              : data.weight.method === "energy"
                ? `Weight from energy balance: ≈${data.weight.intakeKcal} kcal eaten − ≈${data.weight.burnKcal} kcal burned = ${signed(data.weight.balanceKcal!, 0)} kcal a day (7,700 kcal ≈ 1 kg). Weighing in 4+ times over a week switches to the real scale trend.`
                : "Weight needs either food logged on 3+ days or 4+ weigh-ins over a week."}{" "}
            The range allows for normal water swings of about ±0.5 kg.
          </p>
          <p>
            Current habits: {habitLine(data.habits)}. “Following the plan” means hitting the calorie, protein, water, sleep and step goals, 30 min of
            exercise, no alcohol and half the cigarettes.
          </p>
        </Card>
      </Section>
    </div>
  );
}

function habitLine(h: Extract<Forecast, { ready: true }>["habits"]) {
  return [
    h.calories != null && `${h.calories} kcal`,
    h.protein != null && `${h.protein} g protein`,
    h.sleepHours != null && `${h.sleepHours} h sleep`,
    h.steps != null && `${h.steps.toLocaleString("en-IN")} steps`,
    h.exerciseMin != null && `${h.exerciseMin} min exercise`,
    h.waterMl != null && `${(h.waterMl / 1000).toFixed(1)} L fluids`,
    `${h.drinksPerWeek} drinks/week`,
    `${h.cigarettesPerDay} cigarettes/day`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** What following the plan changes compared with current habits. */
function PlanDiff({ cur, plan, horizon, who }: { cur: ForecastScenario; plan: ForecastScenario; horizon: number; who: string }) {
  const rows = [
    cur.avgScore != null && plan.avgScore != null && plan.avgScore !== cur.avgScore && ["📈", "Daily score", `${cur.avgScore} → ${plan.avgScore}`],
    cur.weightChangeKg != null && plan.weightChangeKg != null && ["⚖️", `Weight change in ${horizon} days`, `${signed(cur.weightChangeKg)} → ${signed(plan.weightChangeKg)} kg`],
    cur.sleepDebtEnd != null && plan.sleepDebtEnd != null && cur.sleepDebtEnd !== plan.sleepDebtEnd && ["😴", "Sleep debt", `${cur.sleepDebtEnd} → ${plan.sleepDebtEnd} h`],
    cur.cigarettes > 0 && ["🚬", "Life lost to smoking", `${minutesText(cur.lifeLostMin)} → ${minutesText(plan.lifeLostMin)}`],
    cur.standardDrinks > 0 && ["🥃", "Alcohol", `${cur.standardDrinks} → 0 std drinks`],
  ].filter((x): x is string[] => !!x);
  if (!rows.length) return null;
  return (
    <Section title={`If ${who === "you" ? "you follow" : `${who} follows`} the plan`}>
      <Card className="divide-y divide-sep/50">
        {rows.map(([emoji, label, value]) => (
          <div key={label} className="flex items-center gap-3 px-4 py-3">
            <span className="text-[20px]" aria-hidden>
              {emoji}
            </span>
            <span className="flex-1 text-[15px]">{label}</span>
            <span className="num text-[15px] font-semibold">{value}</span>
          </div>
        ))}
      </Card>
    </Section>
  );
}

/** Projected score per day: dot = most likely, bar = likely range. */
function ScoreChart({ days }: { days: ForecastDay[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const H = 140;
  const y = (v: number) => H - (v / 100) * H;
  const active = hover != null ? days[hover] : null;
  return (
    <div>
      <div className="mb-2 h-[38px] text-[13px] leading-snug">
        {active ? (
          <>
            <span className="font-semibold">{dayLabel(active.date)}</span>
            <span className="text-ink2">
              {" "}
              · score {active.score ?? "–"} ({active.scoreLow}–{active.scoreHigh})
              {active.weightKg != null && ` · ${active.weightKg} kg`}
              {active.sleepHours != null && ` · ${active.sleepHours} h sleep`}
              {active.steps != null && ` · ${active.steps.toLocaleString("en-IN")} steps`}
              {active.standardDrinks >= 0.5 && ` · ≈${active.standardDrinks} drinks`}
              {active.cigarettes > 0 && ` · ${Math.round(active.cigarettes)} cigarettes`}
            </span>
          </>
        ) : (
          <span className="text-ink2">Tap a day for details. Dot = most likely score, bar = likely range.</span>
        )}
      </div>
      <div className="flex gap-1.5">
        <div className="relative w-6 shrink-0 text-[11px] text-ink2" style={{ height: H }}>
          {[100, 75, 50, 25].map((t) => (
            <span key={t} className="num absolute right-0 -translate-y-1/2" style={{ top: y(t) }}>
              {t}
            </span>
          ))}
        </div>
        <div className="relative flex flex-1 gap-1.5" style={{ height: H }}>
          {[75, 50].map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-dashed border-sep/70" style={{ top: y(t) }} aria-hidden />
          ))}
          {days.map((d, i) => {
            const st = scoreStatus(d.score);
            return (
              <button
                key={d.date}
                className={cx("relative flex-1 rounded-lg", hover === i && "bg-fill/70")}
                onClick={() => setHover(hover === i ? null : i)}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                aria-label={`${dayLabel(d.date)}: score ${d.score ?? "unknown"}, range ${d.scoreLow} to ${d.scoreHigh}`}
              >
                {d.score != null && (
                  <>
                    <span
                      className="absolute left-1/2 w-2 -translate-x-1/2 rounded-full opacity-35"
                      style={{ top: y(d.scoreHigh!), height: y(d.scoreLow!) - y(d.scoreHigh!), background: st.color }}
                    />
                    <span
                      className="absolute left-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-[var(--card)]"
                      style={{ top: y(d.score), background: st.color }}
                    />
                  </>
                )}
              </button>
            );
          })}
        </div>
      </div>
      <div className="mt-1.5 flex gap-1.5 pl-[30px]">
        {days.map((d) => (
          <div key={d.date} className="flex-1 text-center text-[11px] text-ink2">
            {fromDay(d.date).toLocaleDateString("en-IN", { weekday: "narrow" })}
            <div className="num">{fromDay(d.date).getDate()}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink2">
        {(["Great", "Fair", "Needs work"] as const).map((l, i) => (
          <span key={l} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: ["var(--good)", "var(--warn)", "var(--crit)"][i] }} />
            {l} {["75+", "50–74", "under 50"][i]}
          </span>
        ))}
      </div>
    </div>
  );
}

function DayTable({ days }: { days: ForecastDay[] }) {
  return (
    <div className="-mx-1 overflow-x-auto">
      <table className="w-full text-[14px]">
        <thead className="text-left text-[12px] text-ink2">
          <tr>
            <th className="px-1 py-1.5 font-medium">Day</th>
            <th className="px-1 py-1.5 text-right font-medium">Score</th>
            <th className="px-1 py-1.5 text-right font-medium">Weight</th>
            <th className="px-1 py-1.5 text-right font-medium">Sleep</th>
            <th className="px-1 py-1.5 text-right font-medium">Steps</th>
            <th className="px-1 py-1.5 text-right font-medium">Drinks</th>
            <th className="px-1 py-1.5 text-right font-medium">Cigs</th>
          </tr>
        </thead>
        <tbody className="num">
          {days.map((d) => (
            <tr key={d.date} className="border-t border-sep/50">
              <td className="px-1 py-1.5">{dayLabel(d.date)}</td>
              <td className="px-1 py-1.5 text-right">
                {d.score ?? "–"}
                <span className="text-[11px] text-ink2"> {d.scoreLow != null && `${d.scoreLow}–${d.scoreHigh}`}</span>
              </td>
              <td className="px-1 py-1.5 text-right">{d.weightKg ?? "–"}</td>
              <td className="px-1 py-1.5 text-right">{d.sleepHours != null ? `${d.sleepHours} h` : "–"}</td>
              <td className="px-1 py-1.5 text-right">{d.steps?.toLocaleString("en-IN") ?? "–"}</td>
              <td className="px-1 py-1.5 text-right">{d.standardDrinks}</td>
              <td className="px-1 py-1.5 text-right">{Math.round(d.cigarettes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
