"use client";

import { useEffect, useId, useState } from "react";
import { cx } from "./ui";

export function scoreStatus(score: number | null) {
  if (score == null) return { label: "No data", color: "var(--fill)", ink: "text-ink2", icon: "–" };
  if (score >= 75) return { label: "Great", color: "var(--good)", ink: "text-good-ink", icon: "▲" };
  if (score >= 50) return { label: "Fair", color: "var(--warn)", ink: "text-warn-ink", icon: "●" };
  return { label: "Needs work", color: "var(--crit)", ink: "text-crit-ink", icon: "▼" };
}

const RING_GRADIENT: Record<string, [string, string]> = {
  good: ["#a6f36b", "#22c55e"],
  warn: ["#ffd60a", "#ff9f0a"],
  crit: ["#ff8a80", "#ff2d55"],
  none: ["#8e8e93", "#8e8e93"],
};

/** Counts from 0 up to the value when it appears or changes (eased, ~0.9 s). */
export function useCountUp(target: number | null, ms = 900) {
  const [v, setV] = useState(target ?? 0);
  useEffect(() => {
    if (target == null) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setV(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setV(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return target == null ? null : v;
}

/** One progress ring (stroke draws in on mount). */
function Ring({ size, stroke, pct, from, to, track, id }: { size: number; stroke: number; pct: number; from: string; to: string; track: string; id: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} className="absolute inset-0 m-auto -rotate-90 overflow-visible" style={{ filter: pct > 0 ? `drop-shadow(0 0 10px ${to}55)` : undefined }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={from} />
          <stop offset="100%" stopColor={to} />
        </linearGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
      {pct > 0 && (
        <circle
          className="ring-draw"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, pct))}
          style={{ ["--ring-c" as string]: c, transition: "stroke-dashoffset 0.8s cubic-bezier(0.22,1,0.36,1)" }}
        />
      )}
    </svg>
  );
}

/** Hero score ring. Status color is always paired with an icon + text label. */
export function ScoreRing({ score, size = 132, caption, onDark }: { score: number | null; size?: number; caption?: string; onDark?: boolean }) {
  const id = useId();
  const st = scoreStatus(score);
  const shown = useCountUp(score);
  const tone = score == null ? "none" : score >= 75 ? "good" : score >= 50 ? "warn" : "crit";
  const [from, to] = RING_GRADIENT[tone];
  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <Ring id={id} size={size} stroke={size * 0.095} pct={(score ?? 0) / 100} from={from} to={to} track={onDark ? "rgba(255,255,255,0.1)" : "var(--fill)"} />
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="num font-bold leading-none" style={{ fontSize: size * 0.32 }}>
            {shown ?? "–"}
          </span>
          {caption && <span className={cx("mt-1.5 text-[10px] font-semibold uppercase tracking-[0.1em]", onDark ? "text-white/55" : "text-ink2")}>{caption}</span>}
        </div>
      </div>
      <span
        className={cx(
          "mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-semibold",
          onDark ? "bg-white/10 text-white" : cx("bg-fill", st.ink),
        )}
      >
        <span aria-hidden className="text-[10px]" style={{ color: to }}>
          {st.icon}
        </span>
        {st.label}
      </span>
    </div>
  );
}

export interface ActivityRing {
  label: string;
  value: number | null;
  goal: number;
  format: (v: number) => string;
  colors: [string, string];
}

/**
 * Concentric progress rings (Move outside, Steps inside), like Apple Fitness.
 * Each ring has a labelled legend with value / goal, so colour is never the only cue.
 */
export function ActivityRings({ rings, size = 128 }: { rings: ActivityRing[]; size?: number }) {
  const id = useId();
  const stroke = size * 0.13;
  const gap = 3;
  return (
    <div className="flex items-center gap-5">
      <div className="relative shrink-0 rounded-full bg-[#0b0d12] p-1.5" style={{ width: size + 12, height: size + 12 }}>
        <div className="relative h-full w-full">
          {rings.map((r, i) => {
            const s = size - i * 2 * (stroke + gap);
            const track = r.colors[1] + "33";
            return <Ring key={r.label} id={`${id}-${i}`} size={s} stroke={stroke} pct={(r.value ?? 0) / r.goal} from={r.colors[0]} to={r.colors[1]} track={track} />;
          })}
        </div>
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        {rings.map((r) => (
          <div key={r.label}>
            <div className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink2">
              <span className="h-2 w-2 rounded-full" style={{ background: r.colors[1] }} />
              {r.label}
            </div>
            <div className="num mt-0.5 text-[22px] font-bold leading-tight">
              {r.value != null ? r.format(r.value) : "–"}
              <span className="text-[15px] font-semibold text-ink2"> / {r.format(r.goal)}</span>
              {r.value != null && r.value >= r.goal && <span className="ml-1.5 text-[14px] text-good-ink">✓</span>}
            </div>
          </div>
        ))}
      </div>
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
