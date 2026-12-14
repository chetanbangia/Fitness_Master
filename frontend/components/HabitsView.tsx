"use client";

import { useEffect, useState } from "react";
import type { Comparison, Effects } from "@/lib/api";
import { fromDay } from "@/lib/date";
import { minutesText } from "@/lib/harms";
import { Card, cx, Section, Segmented, Skeleton, useToast } from "./ui";

const fmt = (c: Comparison, v: number) =>
  c.unit === "steps" ? Math.round(v).toLocaleString("en-IN") : c.unit === "kcal" || c.unit === "min" ? `${Math.round(v)}` : v.toFixed(1);

/** One measure, with vs without the habit, as two thin bars on a shared scale. */
function CompareCard({ c, withLabel, withoutLabel }: { c: Comparison; withLabel: string; withoutLabel: string }) {
  const max = Math.max(c.with, c.without) || 1;
  const rows = [
    { label: withLabel, n: c.nWith, v: c.with, color: c.worse ? "var(--crit)" : "var(--good)" },
    { label: withoutLabel, n: c.nWithout, v: c.without, color: "var(--chart)" },
  ];
  return (
    <Card className="p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[15px] font-semibold">{c.label}</p>
        <span className={cx("rounded-full px-2 py-0.5 text-[12px] font-semibold", c.worse ? "bg-crit/15 text-crit-ink" : "bg-good/15 text-good-ink")}>
          {c.worse ? "▼ worse" : "▲ better"}
        </span>
      </div>
      <div className="mt-3 space-y-2">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="flex justify-between text-[13px] text-ink2">
              <span>
                {r.label} <span className="opacity-70">({r.n} days)</span>
              </span>
              <span className="num font-semibold text-ink">
                {fmt(c, r.v)} {c.unit}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-fill">
              <div className="h-full rounded-full" style={{ width: `${Math.max(3, (r.v / max) * 100)}%`, background: r.color }} />
            </div>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[14px] leading-snug text-ink2">{c.text}</p>
    </Card>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-[16px] bg-fill/60 px-3 py-2.5">
      <div className="num text-[20px] font-bold">{value}</div>
      <div className="text-[12px] text-ink2">{label}</div>
    </div>
  );
}

function Group({
  emoji,
  title,
  stats,
  comps,
  withLabel,
  withoutLabel,
  empty,
}: {
  emoji: string;
  title: string;
  stats: [string, string][];
  comps: Comparison[];
  withLabel: string;
  withoutLabel: string;
  empty: string;
}) {
  return (
    <Section title={`${emoji} ${title}`}>
      <div className="grid grid-cols-2 gap-2">
        {stats.map(([v, l]) => (
          <Stat key={l} value={v} label={l} />
        ))}
      </div>
      <div className="mt-3 space-y-2.5">
        {comps.length ? (
          comps.map((c) => <CompareCard key={c.key} c={c} withLabel={withLabel} withoutLabel={withoutLabel} />)
        ) : (
          <Card className="p-4 text-[14px] leading-snug text-ink2">{empty}</Card>
        )}
      </div>
    </Section>
  );
}

/** How drinking, smoking and sleep showed up in the member's own numbers. */
export function HabitsView({ fetchEffects }: { fetchEffects: (days: number) => Promise<Effects> }) {
  const toast = useToast();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Effects | null>(null);

  useEffect(() => {
    setData(null);
    fetchEffects(days)
      .then(setData)
      .catch((e) => toast((e as Error).message, "error"));
  }, [days, fetchEffects, toast]);

  const noDiff = "No clear difference yet. Each side needs at least 2 logged days, and small changes are left out as noise.";

  return (
    <div>
      <div className="px-4 pb-4">
        <Segmented
          value={days}
          onChange={setDays}
          options={[
            { value: 14, label: "2 Weeks" },
            { value: 30, label: "Month" },
            { value: 90, label: "3 Months" },
          ]}
        />
      </div>
      {!data ? (
        <div className="space-y-3 px-4 pb-6">
          <Skeleton className="h-[140px] rounded-[22px]" />
          <Skeleton className="h-[160px] rounded-[22px]" />
        </div>
      ) : (
        <>
          <Group
            emoji="🥃"
            title="Alcohol"
            stats={[
              [`${data.alcohol.total}`, "standard drinks"],
              [`${data.alcohol.drinkingDays}`, "drinking days"],
              [`${data.alcohol.heavyDays}`, "heavy days (5+)"],
              [`${data.alcohol.emptyKcal.toLocaleString("en-IN")}`, `empty kcal ≈ ${data.alcohol.fatKg} kg fat`],
            ]}
            comps={data.alcohol.comparisons}
            withLabel="Day after drinking"
            withoutLabel="Day after no drinks"
            empty={data.alcohol.drinkingDays ? noDiff : "No drinks logged in this period. 👏"}
          />
          <Group
            emoji="🚬"
            title="Smoking"
            stats={[
              [`${data.smoking.total}`, "cigarettes"],
              [`${data.smoking.smokingDays}`, "smoking days"],
              [minutesText(data.smoking.lifeLostMin), "life lost (estimate)"],
              [`${data.smoking.tarG} g`, `tar · ${data.smoking.nicotineMg} mg nicotine`],
            ]}
            comps={data.smoking.comparisons}
            withLabel="Smoking days"
            withoutLabel="Smoke-free days"
            empty={data.smoking.smokingDays ? noDiff : "No cigarettes logged in this period. 👏"}
          />
          <Group
            emoji="😴"
            title="Sleep"
            stats={[
              [data.sleep.avgHours != null ? `${data.sleep.avgHours} h` : "—", `average (goal ${data.sleepGoalHours} h)`],
              [`${data.sleep.nights}`, "nights logged"],
              [`${data.sleep.shortNights}`, "short nights"],
              [`${data.sleep.debtHours} h`, "sleep debt"],
            ]}
            comps={data.sleep.comparisons}
            withLabel="After a short night"
            withoutLabel="After a good night"
            empty={data.sleep.nights ? noDiff : "No sleep logged in this period."}
          />
          {data.weeks.length > 1 && (
            <Section title="Week by week" footer="Score is the average daily score for the week.">
              <div className="surface overflow-hidden rounded-[22px]">
                <table className="w-full text-[14px]">
                  <thead className="text-[12px] text-ink2">
                    <tr className="text-right">
                      <th className="px-4 py-2 text-left font-medium">Week of</th>
                      <th className="px-2 py-2 font-medium">🥃</th>
                      <th className="px-2 py-2 font-medium">🚬</th>
                      <th className="px-2 py-2 font-medium">😴 h</th>
                      <th className="px-4 py-2 font-medium">Score</th>
                    </tr>
                  </thead>
                  <tbody className="num">
                    {data.weeks.map((w) => (
                      <tr key={w.from} className="border-t border-sep/50 text-right">
                        <td className="px-4 py-2 text-left">{fromDay(w.from).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</td>
                        <td className="px-2 py-2">{w.drinks}</td>
                        <td className="px-2 py-2">{w.cigarettes}</td>
                        <td className="px-2 py-2">{w.sleepHours ?? "—"}</td>
                        <td className="px-4 py-2 font-semibold">{w.score ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Section>
          )}
          <p className="px-5 pb-6 text-[13px] leading-snug text-ink2">
            These compare your own logged days with each other. They show links in your data, not proof of cause, and get more reliable the more
            you log.
          </p>
        </>
      )}
    </div>
  );
}
