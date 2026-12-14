"use client";

import { useEffect, useState } from "react";
import { api, type WorkoutSession } from "@/lib/api";
import { clockText, durationText, minutesBetween, nowClock } from "@/lib/workout";
import { Button, cx, ErrorText, Sheet, TextInput, Toggle, useToast } from "./ui";

/** Arrived and left times for one visit to the gym (leave "left" empty while still there). */
export function GymSessionSheet({
  open,
  date,
  session,
  onClose,
  onSaved,
}: {
  open: boolean;
  date: string;
  /** Editing this session; none = a new one */
  session: WorkoutSession | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [start, setStart] = useState("07:00");
  const [end, setEnd] = useState("09:00");
  const [still, setStill] = useState(false);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    if (session) {
      setStart(session.startTime);
      setEnd(session.endTime ?? nowClock());
      setStill(!session.endTime);
      setNotes(session.notes ?? "");
    } else {
      // Most people log right after: guess they arrived about an hour and a half ago
      const now = nowClock();
      const [h, m] = now.split(":").map(Number);
      const t = (h * 60 + m - 90 + 1440) % 1440;
      setStart(`${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor((t % 60) / 5) * 5).padStart(2, "0")}`);
      setEnd(now);
      setStill(false);
      setNotes("");
    }
  }, [open, session]);

  const minutes = still ? null : minutesBetween(start, end);
  const bad = minutes != null && (minutes < 1 || minutes > 600);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const body = { startTime: start, endTime: still ? null : end, notes: notes.trim() || null };
      if (session) await api(`/logs/session/${session.id}`, { method: "PUT", body });
      else await api("/logs/session", { body: { date, ...body } });
      toast(still ? "Gym session started" : "Gym time saved");
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!session || !confirm("Delete this gym session? The exercises stay.")) return;
    setBusy(true);
    try {
      await api(`/logs/session/${session.id}`, { method: "DELETE" });
      toast("Gym session deleted");
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={session ? "Gym time" : "Add gym time"}>
      <p className="px-1 pb-3 text-[15px] text-ink2">
        When you got to the gym and when you left. This is your workout time: calories burned come from it and the exercises you log.
      </p>
      <div className="surface overflow-hidden rounded-[18px]">
        <TimeRow label="Arrived" value={start} onChange={setStart} />
        <div className="border-t border-sep/50" />
        <div className="flex min-h-[56px] items-center justify-between gap-3 px-4">
          <span className="text-[17px]">Still at the gym</span>
          <Toggle checked={still} onChange={setStill} />
        </div>
        {!still && (
          <>
            <div className="border-t border-sep/50" />
            <TimeRow label="Left" value={end} onChange={setEnd} />
          </>
        )}
      </div>
      <p className={cx("px-1 pt-2.5 text-center text-[15px] font-semibold", bad ? "text-crit-ink" : "text-ink")}>
        {still ? `Started at ${clockText(start)}. Tap “I’ve left” on Today when you finish.` : bad ? "Check the times: 1 minute to 10 hours" : `${durationText(minutes!)} at the gym`}
      </p>
      <div className="mt-4">
        <TextInput placeholder="Notes (push day, felt tired…)" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <ErrorText>{error}</ErrorText>
      <Button className="mt-5 w-full" loading={busy} disabled={bad} onClick={save}>
        {session ? "Save changes" : still ? "Start the clock" : "Save gym time"}
      </Button>
      {session && (
        <Button variant="plain" className="mt-2 w-full !text-crit-ink" disabled={busy} onClick={remove}>
          Delete gym session
        </Button>
      )}
    </Sheet>
  );
}

function TimeRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex min-h-[56px] items-center gap-3 px-4">
      <span className="flex-1 text-[17px]">{label}</span>
      <button type="button" onClick={() => onChange(nowClock())} className="rounded-full bg-fill px-3 py-1 text-[13px] font-semibold text-accent">
        Now
      </button>
      <input
        type="time"
        value={value}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="num rounded-[10px] bg-fill/80 px-3 py-1.5 text-[17px] font-semibold outline-none"
      />
    </label>
  );
}

/** Live "1 h 12 min so far" for a session still going. */
function useElapsed(start: string, active: boolean) {
  const [now, setNow] = useState(nowClock());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(nowClock()), 30000);
    return () => clearInterval(t);
  }, [active]);
  return minutesBetween(start, now);
}

/** A gym session on the Today screen: times, total, calories; finish it if still going. */
export function GymSessionCard({ session, isToday, onEdit, onFinish }: { session: WorkoutSession; isToday: boolean; onEdit: () => void; onFinish: () => void }) {
  const live = !session.endTime && isToday;
  const elapsed = useElapsed(session.startTime, live);
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-good/15 text-[18px]" aria-hidden>
        ⏱
      </span>
      <button type="button" onClick={onEdit} className="min-w-0 flex-1 text-left">
        <p className="text-[17px] font-semibold">
          {session.endTime ? `${clockText(session.startTime)} – ${clockText(session.endTime)}` : `At the gym since ${clockText(session.startTime)}`}
        </p>
        <p className="truncate text-[13px] text-ink2">
          {session.minutes != null
            ? `${durationText(session.minutes)} at the gym${session.caloriesBurned ? ` · ≈ ${session.caloriesBurned} kcal` : ""}`
            : live
              ? `${durationText(elapsed)} so far`
              : "No leaving time: tap to add it"}
          {session.notes ? ` · ${session.notes}` : ""}
        </p>
      </button>
      {live && (
        <button type="button" onClick={onFinish} className="shrink-0 rounded-full bg-accent px-3.5 py-2 text-[14px] font-semibold text-white">
          I’ve left
        </button>
      )}
    </div>
  );
}

/** Top of the Workout sheet: today's gym time, or a nudge to add it. Tapping opens the gym time sheet. */
export function GymStrip({ sessions, isToday, onOpen }: { sessions: WorkoutSession[]; isToday: boolean; onOpen: () => void }) {
  const live = sessions.find((x) => !x.endTime);
  const done = sessions.filter((x) => x.minutes != null);
  const total = done.reduce((n, x) => n + (x.minutes ?? 0), 0);
  const elapsed = useElapsed(live?.startTime ?? "00:00", !!live && isToday);
  return (
    <button type="button" onClick={onOpen} className="pressable mb-3 flex w-full items-center gap-3 rounded-[16px] bg-good/10 px-4 py-3 text-left">
      <span className="text-[20px]" aria-hidden>
        ⏱
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">
          {live
            ? `At the gym since ${clockText(live.startTime)}${isToday ? ` · ${durationText(elapsed)}` : ""}`
            : done.length
              ? `Gym time: ${done.map((x) => `${clockText(x.startTime)} – ${clockText(x.endTime!)}`).join(", ")}`
              : "Add your gym time"}
        </span>
        <span className="block text-[13px] text-ink2">
          {live ? "Tap when you leave" : done.length ? `${durationText(total)} in total · tap to change` : "When you arrived and left: exercises don't need their own time"}
        </span>
      </span>
      <span className="text-[20px] text-ink2/60">›</span>
    </button>
  );
}
