"use client";

import { useRef, useState } from "react";
import type { LabelRead } from "@/lib/labelscan";

export type ScanState = { status: "idle" } | { status: "reading"; progress: number } | { status: "error"; message: string };

/**
 * A photo of a pack's nutrition panel, read on the phone. `open()` must run inside a tap (it opens the
 * camera / photo picker); render `input` once, anywhere in the form.
 */
export function useLabelScan(onRead: (r: LabelRead) => void) {
  const ref = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<ScanState>({ status: "idle" });

  const read = async (file: File) => {
    setState({ status: "reading", progress: 0 });
    try {
      const { readLabel } = await import("@/lib/labelscan");
      const r = await readLabel(file, (p) => setState({ status: "reading", progress: p }));
      if (r.found < 2) {
        setState({ status: "error", message: "Couldn't read the values. Take the photo straight on, in good light, with only the nutrition table in the frame." });
        return;
      }
      setState({ status: "idle" });
      onRead(r);
    } catch {
      setState({ status: "error", message: "Couldn't read the photo. Check your connection (the reader downloads once), then try again." });
    }
  };

  const input = (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      className="hidden"
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) void read(f);
      }}
    />
  );
  return { input, state, open: () => ref.current?.click() };
}

export function ScanStatus({ state }: { state: ScanState }) {
  if (state.status === "reading") {
    return (
      <div className="mt-3 rounded-2xl bg-card p-4" role="status">
        <p className="text-[15px] font-medium">📷 Reading the label… {Math.round(state.progress * 100)}%</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-fill">
          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${Math.max(4, state.progress * 100)}%` }} />
        </div>
        <p className="mt-2 text-[12px] text-ink2">Read on your phone; the photo isn&rsquo;t uploaded. The first time takes a little longer.</p>
      </div>
    );
  }
  if (state.status === "error") return <p className="mt-3 px-1 text-[14px] leading-snug text-crit-ink">{state.message}</p>;
  return null;
}
