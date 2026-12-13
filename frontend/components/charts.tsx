"use client";

import { useState } from "react";
import { cx } from "./ui";

export function scoreStatus(score: number | null) {
  if (score == null) return { label: "No data", color: "var(--fill)", ink: "text-ink2", icon: "–" };
  if (score >= 75) return { label: "Great", color: "var(--good)", ink: "text-good-ink", icon: "▲" };
  if (score >= 50) return { label: "Fair", color: "var(--warn)", ink: "text-warn-ink", icon: "●" };
  return { label: "Needs work", color: "var(--crit)", ink: "text-crit-ink", icon: "▼" };
}

/** Hero score ring. Status color is always paired with an icon + text label. */
export function ScoreRing({ score, size = 132, caption }: { score: number | null; size?: number; caption?: string }) {
  const stroke = size * 0.1;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = score == null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  const st = scoreStatus(score);
  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--fill)" strokeWidth={stroke} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={st.color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - pct)}
            style={{ transition: "stroke-dashoffset 0.6s ease" }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-bold tabular-nums leading-none" style={{ fontSize: size * 0.3 }}>
            {score ?? "–"}
          </span>
          {caption && <span className="mt-1 text-[12px] text-ink2">{caption}</span>}
        </div>
      </div>
      <span className={cx("mt-2 text-[15px] font-semibold", st.ink)}>
        <span aria-hidden className="mr-1 text-[11px]">{st.icon}</span>
        {st.label}
      </span>
    </div>
  );
}

export interface BarDatum {
  key: string;
  tick: string; // x-axis label (may be empty)
  label: string; // full label for the tooltip
  value: number | null;
}

/**
 * Single-series column chart. One hue, 4px rounded tops anchored to the baseline,
 * optional dashed goal line, and tap-to-inspect tooltip (touch-first).
 */
export function BarChart({
  data,
  goal,
  goalLabel,
  format = (v) => String(v),
  height = 150,
  max: maxProp,
}: {
  data: BarDatum[];
  goal?: number;
  goalLabel?: string;
  format?: (v: number) => string;
  height?: number;
  max?: number;
}) {
  const [sel, setSel] = useState<number | null>(null);
  const values = data.map((d) => d.value ?? 0);
  const max = maxProp ?? Math.max(1, goal ?? 0, ...values) * 1.1;
  const dense = data.length > 14;
  const selected = sel != null ? data[sel] : null;

  return (
    <div className="select-none pt-9">
      <div className="relative" style={{ height }}>
        {/* recessive gridlines */}
        <div className="absolute inset-x-0 top-0 border-t border-sep/50" />
        <div className="absolute inset-x-0 top-1/2 border-t border-sep/30" />
        <div className="absolute inset-x-0 bottom-0 border-t border-sep" />
        {goal != null && goal > 0 && (
          <div className="absolute inset-x-0 z-10 border-t-2 border-dashed border-ink2/60" style={{ bottom: `${(goal / max) * 100}%` }}>
            {goalLabel && <span className="absolute -top-5 right-0 rounded bg-card px-1 text-[11px] text-ink2">{goalLabel}</span>}
          </div>
        )}
        <div className={cx("absolute inset-0 flex items-end", dense ? "gap-[2px]" : "gap-1.5")}>
          {data.map((d, i) => (
            <button
              key={d.key}
              onClick={() => setSel(sel === i ? null : i)}
              className="relative flex h-full flex-1 items-end justify-center"
              aria-label={`${d.label}: ${d.value == null ? "no data" : format(d.value)}`}
            >
              {d.value != null && d.value > 0 && (
                <div
                  className={cx("w-full max-w-[28px] rounded-t-[4px] bg-chart transition-opacity", sel != null && sel !== i && "opacity-40")}
                  style={{ height: `${Math.max(2, (d.value / max) * 100)}%` }}
                />
              )}
              {d.value === 0 && <div className="h-[2px] w-full max-w-[28px] rounded-full bg-ink2/30" />}
            </button>
          ))}
        </div>
        {selected && sel != null && (
          <div
            className="animate-fade pointer-events-none absolute -top-9 z-20 -translate-x-1/2 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-[13px] text-bg shadow"
            style={{ left: `${Math.min(85, Math.max(15, ((sel + 0.5) / data.length) * 100))}%` }}
          >
            <span className="opacity-70">{selected.label}</span>{" "}
            <span className="font-semibold">{selected.value == null ? "No data" : format(selected.value)}</span>
          </div>
        )}
      </div>
      <div className={cx("mt-1.5 flex", dense ? "gap-[2px]" : "gap-1.5")}>
        {data.map((d) => (
          <span key={d.key} className="flex-1 text-center text-[11px] text-ink2">
            {d.tick}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Horizontal bars for sub-scores (0–100). Labels and values stay in text ink. */
export function ScoreBars({ items }: { items: { label: string; emoji: string; value: number | null }[] }) {
  return (
    <div className="space-y-3">
      {items.map((it) => (
        <div key={it.label} className="flex items-center gap-3">
          <span className="w-6 text-center text-[17px]">{it.emoji}</span>
          <span className="w-[84px] shrink-0 text-[15px]">{it.label}</span>
          <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-fill">
            {it.value != null && (
              <div className="absolute inset-y-0 left-0 rounded-full bg-chart" style={{ width: `${Math.max(3, it.value)}%` }} />
            )}
          </div>
          <span className="w-9 text-right text-[15px] font-semibold tabular-nums">{it.value ?? "–"}</span>
        </div>
      ))}
    </div>
  );
}
