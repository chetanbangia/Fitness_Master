"use client";

import { useRef, useState } from "react";
import { api } from "@/lib/api";
import { readHealthExport, type ImportedDay } from "@/lib/healthImport";
import { Button, Card, cx } from "@/components/ui";

type Phase =
  | { name: "idle" }
  | { name: "reading"; progress: number }
  | { name: "saving"; progress: number }
  | { name: "done"; days: number; workouts: number; from: string; to: string; avgSteps: number | null }
  | { name: "error"; message: string };

const BATCH_DAYS = 90;

/**
 * Import from the iPhone Health app: the person exports their Health data, picks the file here,
 * and Vitals reads it on the phone and saves the daily totals.
 */
export function HealthImportCard({ onImported }: { onImported: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  const busy = phase.name === "reading" || phase.name === "saving";

  const run = async (file: File) => {
    setPhase({ name: "reading", progress: 0 });
    try {
      let shown = 0;
      const data = await readHealthExport(file, {
        onProgress: (f) => {
          // Re-render once per percent, not once per piece of the file
          if (f - shown >= 0.01 || f === 1) {
            shown = f;
            setPhase({ name: "reading", progress: f });
          }
        },
      });
      if (!data.foundData) {
        throw new Error("No steps, distance or workouts from the past year are in this file. Check that the Health app shows steps, then export again.");
      }

      // Send the days in a few small batches, then the workouts with the last one
      const batches: ImportedDay[][] = [];
      for (let i = 0; i < data.days.length; i += BATCH_DAYS) batches.push(data.days.slice(i, i + BATCH_DAYS));
      if (!batches.length) batches.push([]);
      for (let i = 0; i < batches.length; i++) {
        setPhase({ name: "saving", progress: i / batches.length });
        await api("/health/import", { body: { days: batches[i], workouts: i === batches.length - 1 ? data.workouts : [] } });
      }

      const steps = data.days.map((d) => d.values.steps).filter((v): v is number => v != null);
      setPhase({
        name: "done",
        days: data.days.length,
        workouts: data.workouts.length,
        from: data.days[0]?.date ?? "",
        to: data.days[data.days.length - 1]?.date ?? "",
        avgSteps: steps.length ? Math.round(steps.reduce((a, b) => a + b, 0) / steps.length) : null,
      });
      onImported();
    } catch (e) {
      setPhase({ name: "error", message: (e as Error).message || "Couldn't read this file." });
    } finally {
      if (input.current) input.current.value = ""; // allow picking the same file again
    }
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3.5 p-4 pb-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-white shadow-[0_4px_12px_-4px_rgba(0,0,0,0.25)] ring-1 ring-black/5">
          {/* Health app–style heart */}
          <svg width="28" height="28" viewBox="0 0 24 24" aria-hidden>
            <defs>
              <linearGradient id="hi-heart" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#ff6482" />
                <stop offset="1" stopColor="#ff2d55" />
              </linearGradient>
            </defs>
            <path fill="url(#hi-heart)" d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.6 1.1 5.3 3 1.7-1.9 3.2-3 5.3-3 3.7 0 5.8 3.8 4.3 7.2C19.5 16.4 12 21 12 21z" />
          </svg>
        </span>
        <div className="min-w-0">
          <p className="text-[17px] font-semibold leading-tight">Import from iPhone Health</p>
          <p className="text-[14px] text-ink2">Free · nothing to install · about a minute</p>
        </div>
      </div>

      <ol className="space-y-2.5 px-4 pb-4">
        <Step n={1}>
          Open the <b>Health</b> app and tap your <b>photo</b> at the top right.
        </Step>
        <Step n={2}>
          Scroll to the bottom and tap <b>Export All Health Data</b>, then <b>Export</b>. Wait a moment while it gets ready.
        </Step>
        <Step n={3}>
          Tap <b>Save to Files</b>, then <b>Save</b>.
        </Step>
        <Step n={4}>
          Come back here and tap the button below. Pick <b>export.zip</b>.
        </Step>
      </ol>

      <div className="border-t border-sep/50 p-4">
        <input
          ref={input}
          type="file"
          accept=".zip,.xml,application/zip,application/xml,text/xml"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) run(f);
          }}
        />

        {phase.name === "done" ? (
          <div className="animate-rise">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-good text-[18px] font-bold text-white">✓</span>
              <div>
                <p className="text-[17px] font-semibold">
                  Imported {phase.days} {phase.days === 1 ? "day" : "days"}
                  {phase.workouts ? ` and ${phase.workouts} ${phase.workouts === 1 ? "workout" : "workouts"}` : ""}
                </p>
                {phase.from && (
                  <p className="text-[14px] text-ink2">
                    {fmtDay(phase.from)} – {fmtDay(phase.to)}
                    {phase.avgSteps != null && ` · ${phase.avgSteps.toLocaleString("en-IN")} steps a day on average`}
                  </p>
                )}
              </div>
            </div>
            <Button variant="secondary" className="mt-4 w-full" onClick={() => input.current?.click()}>
              Import a newer file
            </Button>
          </div>
        ) : busy ? (
          <div aria-live="polite">
            <div className="flex justify-between text-[15px] font-medium">
              <span>{phase.name === "reading" ? "Reading your Health data…" : "Saving to Vitals…"}</span>
              <span className="num text-ink2">{Math.round(phase.progress * 100)}%</span>
            </div>
            <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-fill">
              <div
                className={cx("h-full rounded-full transition-[width] duration-300", phase.name === "reading" ? "bg-accent" : "bg-good")}
                style={{ width: `${Math.max(3, phase.progress * 100)}%` }}
              />
            </div>
            <p className="mt-2 text-[13px] text-ink2">Keep this screen open. Big exports can take a minute.</p>
          </div>
        ) : (
          <>
            {phase.name === "error" && <p className="mb-3 rounded-[14px] bg-crit/10 px-4 py-3 text-[15px] text-crit-ink ring-1 ring-crit/15">{phase.message}</p>}
            <Button className="w-full" onClick={() => input.current?.click()}>
              Choose the export file
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3 text-[15px] leading-snug text-ink2 [&_b]:font-semibold [&_b]:text-ink">
      <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/12 text-[13px] font-bold text-accent">{n}</span>
      <span className="pt-0.5">{children}</span>
    </li>
  );
}

function fmtDay(d: string) {
  return new Date(d + "T00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
