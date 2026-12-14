"use client";

import { useEffect, useState } from "react";
import type { LiftForecast, Strength } from "@/lib/api";
import { fromDay } from "@/lib/date";
import { Card, cx, Section, Skeleton, useToast } from "./ui";

const ACTION = {
  heavier: { icon: "▲", label: "Go heavier", cls: "bg-good/15 text-good-ink" },
  hold: { icon: "■", label: "Hold the weight", cls: "bg-chart/15 text-accent" },
  lighter: { icon: "▼", label: "Go lighter", cls: "bg-warn/20 text-warn-ink" },
} as const;

const short = (d: string) => fromDay(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** Estimated 1-rep max per session as a small line, with the next-week prediction as an open dot. */
function Spark({ lift }: { lift: LiftForecast }) {
  const pts = lift.sessions.slice(-8).map((s) => s.e1rm);
  const all = [...pts, lift.predictedE1rm];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const W = 120;
  const H = 36;
  const x = (i: number) => 4 + (i / Math.max(1, all.length - 1)) * (W - 8);
  const y = (v: number) => H - 4 - (hi === lo ? 0.5 : (v - lo) / (hi - lo)) * (H - 8);
  const path = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const n = all.length - 1;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-label={`Estimated max: ${pts.join(", ")} kg, next week about ${lift.predictedE1rm} kg`}>
      <path d={path} fill="none" stroke="var(--chart)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <path d={`M${x(n - 1)},${y(pts[pts.length - 1])}L${x(n)},${y(lift.predictedE1rm)}`} stroke="var(--chart)" strokeWidth={2} strokeDasharray="3 3" />
      <circle cx={x(n)} cy={y(lift.predictedE1rm)} r={4} fill="var(--card)" stroke="var(--chart)" strokeWidth={2} />
    </svg>
  );
}

function LiftCard({ lift }: { lift: LiftForecast }) {
  const a = ACTION[lift.action];
  const change = lift.nextWeightKg - lift.last.weightKg;
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[17px] font-semibold">{lift.name}</p>
          {lift.muscle && <p className="truncate text-[13px] text-ink2">🎯 {lift.muscle}</p>}
        </div>
        <span className={cx("shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold", a.cls)}>
          {a.icon} {a.label}
        </span>
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <div>
          <p className="text-[12px] uppercase tracking-wide text-ink2">Next week</p>
          <p className="num text-[28px] font-bold leading-tight">
            {lift.nextWeightKg} kg <span className="text-[17px] font-semibold text-ink2">× {lift.nextReps}</span>
          </p>
          <p className="text-[13px] text-ink2">
            {change === 0 ? "Same as" : `${change > 0 ? "+" : "−"}${Math.abs(change)} kg vs`} last time ({lift.last.weightKg} kg × {lift.last.reps},{" "}
            {short(lift.last.date)})
          </p>
        </div>
        {lift.sessions.length > 1 && <Spark lift={lift} />}
      </div>
      <ul className="mt-3 space-y-1 text-[14px] leading-snug text-ink2">
        {lift.why.map((w) => (
          <li key={w}>• {w}</li>
        ))}
      </ul>
      <p className="mt-2 text-[12px] text-ink2">
        Best: {lift.best.weightKg} kg × {lift.best.reps} · est. max {lift.best.e1rm} kg · next week ≈ {lift.predictedE1rm} kg
        {lift.trendPctWeek != null && ` · trend ${lift.trendPctWeek > 0 ? "+" : ""}${lift.trendPctWeek}%/week`}
      </p>
    </Card>
  );
}

/** Week-2 lift prediction: heavier, hold or lighter, from lift history and recovery. */
export function StrengthView({ fetchStrength, who = "you" }: { fetchStrength: () => Promise<Strength>; who?: string }) {
  const toast = useToast();
  const [data, setData] = useState<Strength | null>(null);

  useEffect(() => {
    fetchStrength()
      .then(setData)
      .catch((e) => toast((e as Error).message, "error"));
  }, [fetchStrength, toast]);

  if (!data)
    return (
      <div className="space-y-3 px-4 pb-6">
        <Skeleton className="h-[150px] rounded-[22px]" />
        <Skeleton className="h-[200px] rounded-[22px]" />
      </div>
    );

  const r = data.readiness.score;
  const tone = r >= 80 ? "var(--good)" : r >= 60 ? "var(--warn)" : "var(--crit)";
  return (
    <div>
      <Section title="Recovery this week">
        <Card className="p-4">
          <div className="flex items-center gap-4">
            <div className="relative h-[76px] w-[76px] shrink-0">
              <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
                <circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--fill)" strokeWidth="3.5" />
                <circle cx="18" cy="18" r="15.5" fill="none" stroke={tone} strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${(r / 100) * 97.4} 97.4`} />
              </svg>
              <span className="num absolute inset-0 flex items-center justify-center text-[22px] font-bold">{r}</span>
            </div>
            <div className="min-w-0">
              <p className="text-[17px] font-semibold">{r >= 80 ? "Ready to push" : r >= 60 ? "Partly recovered" : "Needs recovery"}</p>
              <p className="text-[14px] leading-snug text-ink2">
                {data.weeksInARow > 0 && `${data.weeksInARow} week${data.weeksInARow === 1 ? "" : "s"} of training in a row. `}
                {data.deloadDue && "A lighter (deload) week is due."}
              </p>
            </div>
          </div>
          {(data.readiness.reasons.length > 0 || data.readiness.good.length > 0) && (
            <ul className="mt-3 space-y-1 text-[14px] leading-snug">
              {data.readiness.reasons.map((x) => (
                <li key={x.text} className="text-ink2">
                  <span className="font-semibold text-crit-ink">−{x.penalty}</span> {x.text}
                </li>
              ))}
              {data.readiness.good.map((g) => (
                <li key={g} className="text-ink2">
                  <span className="font-semibold text-good-ink">✓</span> {g}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </Section>

      <Section title="Next week's lifts">
        {data.lifts.length ? (
          <div className="space-y-2.5">
            {data.lifts.map((l) => (
              <LiftCard key={l.name} lift={l} />
            ))}
          </div>
        ) : (
          <Card className="p-5 text-center">
            <div className="text-[34px]">🏋️</div>
            <p className="mt-1 text-[17px] font-semibold">No lifts logged yet</p>
            <p className="mt-1 text-[15px] text-ink2">
              When {who === "you" ? "you log" : `${who} logs`} a weights exercise, add the heaviest set (kg × reps). After a couple of sessions this
              predicts whether next week should go heavier, stay the same or go lighter.
            </p>
          </Card>
        )}
      </Section>

      <p className="px-5 pb-6 text-[13px] leading-snug text-ink2">
        Estimated max uses the Epley formula (weight × (1 + reps ÷ 30)). Steady progress adds about 2.5% for upper body and 5% for legs. A drop in
        strength, poor recovery (sleep, alcohol, low protein or calories) or 6+ hard weeks in a row means going about 10% lighter so muscles can
        recover. A guide, not a coach — stop if anything hurts.
      </p>
    </div>
  );
}
