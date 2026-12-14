"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { api, type DayLog, type ExerciseLog, type Summary, type WorkoutSession } from "@/lib/api";
import { durationText, isSetBased, nowClock, setsText } from "@/lib/workout";
import { GymSessionCard, GymSessionSheet, GymStrip } from "@/components/GymSession";
import { dayTitle, shiftDay, timeAgo, today } from "@/lib/date";
import { useAuth } from "@/lib/auth";
import { COMPONENT_META } from "@/lib/meta";
import { ActivityRings, ScoreBars, ScoreRing, type ActivityRing } from "@/components/charts";
import { KINDS, LogSheet, type LogKind } from "@/components/LogSheets";
import { KindIcon } from "@/components/icons";
import { Card, CompactTitle, cx, List, Row, Section, useToast } from "@/components/ui";
import { QUICK_LOG_EVENT, type QuickLog } from "@/lib/quicklog";
import { alcoholHarm, minutesText, MIN_LIFE_PER_CIGARETTE, sleepHarm, smokeDetail, smokeGroups, smokingHarm, type Harm } from "@/lib/harms";
import { MACRO_COLORS, MacroBar } from "@/components/Targets";

export default function TodayPage() {
  const { user, profile, targets, refresh } = useAuth();
  const toast = useToast();
  const [date, setDate] = useState(today());
  const [day, setDay] = useState<DayLog | null>(null);
  const [stats, setStats] = useState<Summary | null>(null);
  const [sheet, setSheet] = useState<LogKind | null>(null);
  const [editEx, setEditEx] = useState<ExerciseLog | null>(null);
  const [gymSheet, setGymSheet] = useState<{ session: WorkoutSession | null } | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);

  const load = useCallback(async () => {
    const [d, s] = await Promise.all([
      api<DayLog>(`/logs/day?date=${date}`),
      api<Summary>(`/analysis/summary?days=1&end=${date}`),
      refresh(), // keeps "last synced" and goals current
    ]);
    setDay(d);
    setStats(s);
  }, [date, refresh]);

  useEffect(() => {
    setDay(null);
    load().catch((e) => toast((e as Error).message, "error"));
  }, [load, toast]);

  const quick = async (path: string, body: object, msg: string) => {
    try {
      await api(path, { body: { date, ...body } });
      toast(msg);
      load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  // "I've left": the gym session ends now
  const finishSession = async (x: WorkoutSession) => {
    try {
      await api(`/logs/session/${x.id}`, { method: "PUT", body: { endTime: nowClock() } });
      toast("Gym time saved");
      load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const remove = async (type: string, id: string, label: string) => {
    if (!confirm(`Delete "${label}"?`)) return;
    try {
      await api(`/logs/${type}/${id}`, { method: "DELETE" });
      load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  // The tab bar's "+" menu: open the chosen log sheet (or add a glass of water)
  const quickRef = useRef<(k: QuickLog) => void>(() => {});
  useEffect(() => {
    quickRef.current = (k) => {
      if (k === "water") quick("/logs/drink", { type: "water", quantityMl: 250 }, "+250 ml water");
      else setSheet(k);
    };
  });
  useEffect(() => {
    const onQuick = (e: Event) => quickRef.current((e as CustomEvent<QuickLog>).detail);
    window.addEventListener(QUICK_LOG_EVENT, onQuick);
    // Arrived from another tab with /?log=<kind>
    const fromUrl = new URLSearchParams(window.location.search).get("log") as QuickLog | null;
    if (fromUrl) {
      window.history.replaceState(null, "", "/");
      quickRef.current(fromUrl);
    }
    return () => window.removeEventListener(QUICK_LOG_EVENT, onQuick);
  }, []);

  const ds = stats?.days[0];

  // The app's background glows in the colour of the day: green for a good score, amber, or red
  const aura = ds?.score == null ? null : ds.score >= 75 ? "#30d158" : ds.score >= 50 ? "#ff9f0a" : "#ff375f";
  useEffect(() => {
    if (!aura) return;
    document.documentElement.style.setProperty("--aura", aura);
    return () => {
      document.documentElement.style.removeProperty("--aura");
    };
  }, [aura]);
  const isToday = date === today();
  const firstName = user?.name.split(" ")[0];

  return (
    <div>
      {/* Header with day switcher */}
      <div className="animate-rise flex items-center justify-between px-5 pt-5">
        <CompactTitle title={dayTitle(date)} />
        <div>
          <p className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.08em] text-ink2">
            {isToday && <TimeOfDayIcon />}
            {isToday ? `${greeting()}, ${firstName}` : new Date(date + "T00:00").toLocaleDateString("en-IN", { year: "numeric" })}
          </p>
          <h1 className="text-[34px] font-extrabold leading-tight tracking-[-0.03em]">{dayTitle(date)}</h1>
        </div>
        <div className="liquid flex items-center rounded-full p-1">
          <NavBtn onClick={() => setDate(shiftDay(date, -1))} label="Previous day">‹</NavBtn>
          <NavBtn onClick={() => setDate(shiftDay(date, 1))} label="Next day" disabled={isToday}>›</NavBtn>
        </div>
      </div>

      <div className="stagger">

      {/* Score card */}
      <Section className="pt-4">
        <div className="hero rim relative overflow-hidden rounded-[30px] p-5">
          {/* Mood light: the card glows in the colour of the day */}
          <div aria-hidden className="pointer-events-none absolute -top-16 -right-10 h-56 w-56 rounded-full opacity-50 blur-3xl transition-colors duration-1000" style={{ background: aura ?? "#0a84ff" }} />
          {!ds ? (
            <div className="relative flex h-[176px] items-center gap-5">
              <div className="h-[132px] w-[132px] shrink-0 animate-pulse rounded-full bg-white/10" />
              <div className="grid flex-1 grid-cols-2 gap-3">
                {[0, 1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-white/10" />)}
              </div>
            </div>
          ) : (
            <>
              <div className="relative flex items-center gap-5">
                <ScoreRing score={ds.score} caption="score" onDark />
                <div className="grid flex-1 grid-cols-2 gap-x-3 gap-y-4">
                  <Mini label="Calories" value={ds.calories ? ds.calories.toLocaleString("en-IN") : "–"} sub={`of ${profile?.calorieGoal ?? 2000}`} />
                  <Mini label="Water" value={ds.waterMl ? `${(ds.waterMl / 1000).toFixed(1)} L` : "–"} sub={`of ${((profile?.waterGoalMl ?? 2500) / 1000).toFixed(1)} L`} />
                  <Mini label="Active" value={ds.exerciseMin ? `${ds.exerciseMin} min` : "–"} sub={ds.caloriesBurned ? `${ds.caloriesBurned} kcal` : "burned"} />
                  <Mini label="Steps" value={ds.steps != null ? ds.steps.toLocaleString("en-IN") : "–"} sub={`of ${(profile?.stepGoal ?? 8000).toLocaleString("en-IN")}`} />
                </div>
              </div>
              {ds.hasData && (
                <button
                  onClick={() => setShowBreakdown(!showBreakdown)}
                  className="pressable relative mt-5 flex w-full items-center justify-center gap-1.5 rounded-full bg-white/10 py-2.5 text-[14px] font-semibold text-white/90"
                >
                  {showBreakdown ? "Hide breakdown" : "Score breakdown"}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className={cx("transition-transform duration-300", showBreakdown && "rotate-180")} aria-hidden><path d="M6 9l6 6 6-6" /></svg>
                </button>
              )}
            </>
          )}
        </div>
        {ds?.hasData && showBreakdown && (
          <Card className="animate-rise mt-3 p-4">
            <ScoreBars items={COMPONENT_META.map((c) => ({ label: c.label, emoji: c.emoji, value: ds.components[c.key] }))} />
            <p className="mt-3 text-[12px] text-ink2">Areas with nothing logged are left out of the score.</p>
          </Card>
        )}
      </Section>

      {/* Protein and calories against today's targets */}
      {ds && targets && (
        <Section>
          <Link href="/nutrition" className="surface pressable block rounded-[22px] p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink2">Nutrition</span>
              <span className="text-[14px] font-medium text-accent">Details ›</span>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <MacroBar label="Protein" eaten={ds.protein} target={targets.proteinG} color={MACRO_COLORS.protein} />
              <MacroBar label="Calories" eaten={ds.calories} target={targets.calories} unit="kcal" color={MACRO_COLORS.calories} />
            </div>
          </Link>
        </Section>
      )}

      {/* Quick add */}
      <Section title="Log">
        <div className="grid grid-cols-4 gap-2">
          {KINDS.map((k) => (
            <button key={k.kind} onClick={() => setSheet(k.kind)} className="liquid pressable flex flex-col items-center gap-2 rounded-[22px] pt-3.5 pb-3 !shadow-[var(--glass-shine),var(--shadow-card)]">
              <KindIcon kind={k.kind} size={42} />
              <span className="text-[12px] font-semibold tracking-[-0.01em]">{k.label}</span>
            </button>
          ))}
          <WaterTile
            ml={ds?.waterMl ?? 0}
            goal={profile?.waterGoalMl ?? 2500}
            onAdd={() => quick("/logs/drink", { type: "water", quantityMl: 250 }, "+250 ml water")}
          />
        </div>
      </Section>

      {/* iPhone Fitness app (Apple Health) */}
      {day && (Object.keys(day.health).length > 0 || day.exercise.some((e) => e.source === "apple")) ? (
        <FitnessCard day={day} moveGoal={profile?.moveGoalKcal ?? 400} stepGoal={profile?.stepGoal ?? 8000} />
      ) : (
        user && !user.lastSyncAt && date === today() && (
          <Section>
            <Link href="/connect" className="surface pressable flex items-center gap-3.5 rounded-[22px] p-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[14px] bg-[linear-gradient(160deg,#ff6482,#ff2d55)] text-white shadow-[0_8px_18px_-8px_#ff2d55]">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.6 1.1 5.3 3 1.7-1.9 3.2-3 5.3-3 3.7 0 5.8 3.8 4.3 7.2C19.5 16.4 12 21 12 21z" />
                </svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] font-semibold">Add your iPhone Health data</span>
                <span className="block text-[14px] text-ink2">Steps, distance and Move calories, imported in about a minute</span>
              </span>
              <span className="text-[22px] text-ink2">›</span>
            </Link>
          </Section>
        )
      )}

      {/* Entries */}
      {!day ? null : <Entries
          day={day}
          isToday={isToday}
          sleepGoal={profile?.sleepGoalHours ?? 7.5}
          goal={profile?.goal ?? null}
          onDelete={remove}
          onEditCheckin={() => setSheet("checkin")}
          onEditExercise={setEditEx}
          onEditSession={(x) => setGymSheet({ session: x })}
          onFinishSession={finishSession}
        />}

      </div>

      <LogSheet
        kind={sheet ?? (editEx ? "exercise" : null)}
        date={date}
        checkin={day?.checkin}
        exerciseEntry={sheet ? null : editEx}
        onClose={() => {
          setSheet(null);
          setEditEx(null);
        }}
        onSaved={load}
        gym={
          <GymStrip
            sessions={day?.sessions ?? []}
            isToday={isToday}
            onOpen={() => {
              setSheet(null);
              const list = day?.sessions ?? [];
              setGymSheet({ session: list.find((x) => !x.endTime) ?? list[list.length - 1] ?? null });
            }}
          />
        }
      />
      <GymSessionSheet open={!!gymSheet} date={date} session={gymSheet?.session ?? null} onClose={() => setGymSheet(null)} onSaved={load} />
    </div>
  );
}

function NavBtn({ children, onClick, label, disabled }: { children: React.ReactNode; onClick: () => void; label: string; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="pressable flex h-9 w-9 items-center justify-center rounded-full text-[24px] leading-none text-accent transition-colors active:bg-fill disabled:opacity-25"
    >
      {children}
    </button>
  );
}

function Mini({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div>
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-white/55">{label}</div>
      <div className="num mt-0.5 text-[21px] font-bold leading-tight text-white">{value}</div>
      <div className="text-[11px] text-white/50">{sub}</div>
    </div>
  );
}

/**
 * One tap adds a 250 ml glass. The tile fills up with water as the day's total
 * gets closer to the goal, with a gently moving wave on top.
 */
function WaterTile({ ml, goal, onAdd }: { ml: number; goal: number; onAdd: () => void }) {
  const level = Math.min(1, goal ? ml / goal : 0);
  return (
    <button
      onClick={onAdd}
      aria-label={`Add a glass of water. ${(ml / 1000).toFixed(1)} of ${(goal / 1000).toFixed(1)} litres so far`}
      className="rim pressable relative flex flex-col items-center gap-2 overflow-hidden rounded-[22px] bg-[linear-gradient(160deg,#7cc8ff,#2a8cff)] pt-3.5 pb-3 text-white shadow-[0_10px_24px_-10px_#0060df]"
    >
      {/* The water: at least a little shows so the tile always looks like water */}
      <span
        aria-hidden
        className="absolute inset-x-0 bottom-0 transition-[height] duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)]"
        style={{ height: `${12 + level * 88}%` }}
      >
        <svg className="animate-wave absolute -top-[7px] left-0 h-2 w-[200%]" viewBox="0 0 200 8" preserveAspectRatio="none">
          <path d="M0 4 Q 12.5 0 25 4 T 50 4 T 75 4 T 100 4 T 125 4 T 150 4 T 175 4 T 200 4 V 8 H 0 Z" fill="#0060df" fillOpacity="0.55" />
        </svg>
        <span className="absolute inset-0 bg-[#0060df]/55" />
      </span>
      <span className="num relative flex h-[42px] w-[42px] items-center justify-center rounded-[13px] bg-white/25 text-[17px] font-bold ring-1 ring-white/30 backdrop-blur-sm">+1</span>
      <span className="relative text-[12px] font-semibold">{ml ? `${(ml / 1000).toFixed(1)} L` : "Glass water"}</span>
    </button>
  );
}

/** A small sun or moon next to the greeting. */
function TimeOfDayIcon() {
  const h = new Date().getHours();
  if (h >= 6 && h < 18) {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ff9f0a" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="12" r="4.2" fill="#ffd60a" stroke="#ff9f0a" />
        <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="#5e5ce6" aria-hidden>
      <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
    </svg>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
const MOODS = ["😫", "😕", "😐", "🙂", "😄"];

function Entries({
  day,
  isToday,
  sleepGoal,
  goal,
  onDelete,
  onEditCheckin,
  onEditExercise,
  onEditSession,
  onFinishSession,
}: {
  day: DayLog;
  isToday: boolean;
  sleepGoal: number;
  goal: string | null;
  onDelete: (type: string, id: string, label: string) => void;
  onEditCheckin: () => void;
  onEditExercise: (e: ExerciseLog) => void;
  onEditSession: (x: WorkoutSession | null) => void;
  onFinishSession: (x: WorkoutSession) => void;
}) {
  const total = day.food.length + day.drink.length + day.alcohol.length + day.smoking.length + day.exercise.length + day.other.length + day.sessions.length;
  // Workout time: gym sessions plus timed activities (cardio, sports, yoga)
  const workoutMin = day.sessions.reduce((n, x) => n + (x.minutes ?? 0), 0) + day.exercise.reduce((n, e) => n + (e.durationMin ?? 0), 0);
  const needsGymTime = !day.sessions.length && day.exercise.some((e) => e.source === "manual" && (isSetBased(e.category) || e.setList.length > 0));

  if (total === 0 && !day.checkin) {
    return (
      <Section>
        <Card className="px-6 py-8 text-center">
          <p className="text-[34px]">📝</p>
          <p className="mt-1 text-[17px] font-semibold">Nothing logged yet</p>
          <p className="mt-1 text-[15px] text-ink2">Tap a button above to add what you ate, drank or did.</p>
        </Card>
      </Section>
    );
  }

  const meals = ["breakfast", "lunch", "snack", "dinner"];
  const sleep = day.checkin?.sleepHours ?? day.health.sleep_hours ?? null;
  const short = sleep != null ? sleepHarm(sleep, sleepGoal) : null;
  const otherSmoke = day.smoking.filter((x) => x.type !== "cigarette" && x.type !== "bidi");
  const std = day.alcohol.reduce((n, a) => n + a.standardDrinks, 0);
  const harms = [
    ...smokeGroups(day.smoking).map((g) => ({
      emoji: "🚬",
      title: `${g.count} × ${g.name}`,
      headline: `−${minutesText(g.count * MIN_LIFE_PER_CIGARETTE)} of life`,
      harm: smokingHarm(g.type, g.count, g.stick),
    })),
    ...otherSmoke.map((x) => ({ emoji: "💨", title: `${x.count} ${x.type}`, headline: smokingHarm(x.type, x.count).headline, harm: smokingHarm(x.type, x.count) })),
    std > 0 && { emoji: "🥃", title: `${std.toFixed(1)} standard drinks`, headline: alcoholHarm(std).headline, harm: alcoholHarm(std, goal) },
    short && { emoji: "😴", title: `Slept ${sleep} h of ${sleepGoal} h`, headline: short.headline, harm: short },
  ].filter((x): x is { emoji: string; title: string; headline: string; harm: Harm } => !!x);
  const foodSorted = [...day.food].sort((a, b) => meals.indexOf(a.meal) - meals.indexOf(b.meal));
  const kcal = Math.round(day.food.reduce((s, f) => s + f.calories, 0));

  return (
    <>
      {day.checkin && (
        <Section title="Check-in">
          <List>
            <Row
              icon={<KindIcon kind="checkin" size={36} />}
              label={
                <span>
                  {day.checkin.sleepHours ?? "–"} h sleep
                  {short && <span className="ml-2 rounded-full bg-warn/15 px-2 py-0.5 text-[12px] font-semibold text-warn-ink">{short.debt} h short</span>}
                </span>
              }
              detail={[
                day.checkin.mood ? `Mood ${MOODS[day.checkin.mood - 1]}` : null,
                day.checkin.stress ? `Stress ${day.checkin.stress}/5` : null,
                day.checkin.weightKg ? `${day.checkin.weightKg} kg` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              chevron
              onClick={onEditCheckin}
            />
          </List>
        </Section>
      )}

      {day.food.length > 0 && (
        <Section title={`Food · ${kcal.toLocaleString("en-IN")} kcal`} footer="Tap an entry to delete it.">
          <List>
            {foodSorted.map((f) => (
              <Row
                key={f.id}
                icon={<KindIcon kind="food" size={36} />}
                label={f.name}
                detail={`${f.meal[0].toUpperCase() + f.meal.slice(1)} · ${f.quantity}× ${f.unit}`}
                value={`${Math.round(f.calories)}`}
                onClick={() => onDelete("food", f.id, f.name)}
              />
            ))}
          </List>
        </Section>
      )}

      {(day.exercise.length > 0 || day.sessions.length > 0) && (
        <Section title={`Workouts${workoutMin ? ` · ${durationText(workoutMin)}` : ""}`}>
          <List>
            {day.sessions.map((x) => (
              <GymSessionCard key={x.id} session={x} isToday={isToday} onEdit={() => onEditSession(x)} onFinish={() => onFinishSession(x)} />
            ))}
            {needsGymTime && (
              <Row
                icon={
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-fill text-[18px]" aria-hidden>
                    ⏱
                  </span>
                }
                label={<span className="text-accent">Add gym time</span>}
                detail="When you arrived and left: it counts the whole session"
                chevron
                onClick={() => onEditSession(null)}
              />
            )}
            {day.exercise.map((e) => (
              <Row
                key={e.id}
                icon={<KindIcon kind="exercise" size={36} />}
                label={e.name}
                detail={
                  [
                    setsText(e),
                    e.durationMin != null && `${durationText(e.durationMin)} · ${e.intensity}`,
                    e.source === "apple" && "Fitness app",
                    e.notes,
                  ]
                    .filter(Boolean)
                    .join(" · ") || undefined
                }
                value={e.caloriesBurned ? `${e.caloriesBurned} kcal` : undefined}
                chevron
                onClick={() => onEditExercise(e)}
              />
            ))}
          </List>
        </Section>
      )}

      {day.drink.length > 0 && (
        <Section title={`Drinks · ${(day.drink.reduce((s, d) => s + d.quantityMl, 0) / 1000).toFixed(2)} L`}>
          <List>
            {day.drink.map((d) => (
              <Row
                key={d.id}
                icon={<KindIcon kind="drink" size={36} />}
                label={d.type.replace("_", " ").replace(/^\w/, (c) => c.toUpperCase())}
                value={`${d.quantityMl} ml`}
                onClick={() => onDelete("drink", d.id, `${d.quantityMl} ml ${d.type}`)}
              />
            ))}
          </List>
        </Section>
      )}

      {harms.length > 0 && (
        <Section title="Harm today" footer="Rounded averages from published research, to help you cut down. Not a diagnosis.">
          <div className="rounded-[22px] border border-crit/25 bg-crit/[0.07] p-4">
            {harms.map((h, i) => (
              <div key={h.title} className={cx(i > 0 && "mt-3.5 border-t border-crit/15 pt-3.5")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[16px] font-semibold">
                    <span aria-hidden>{h.emoji}</span> {h.title}
                  </span>
                  <span className="num shrink-0 text-[15px] font-bold text-crit-ink">{h.headline}</span>
                </div>
                <p className="mt-1 text-[14px] leading-snug text-ink2">{h.harm.points.slice(0, 2).join(" ")}</p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {(day.alcohol.length > 0 || day.smoking.length > 0) && (
        <Section title="Habits">
          <List>
            {day.alcohol.map((a) => (
              <Row
                key={a.id}
                icon={<KindIcon kind="alcohol" size={36} />}
                label={`${a.pegs} × ${a.pegMl} ml ${a.drinkType}`}
                detail={`${a.abv}% ABV`}
                value={`${a.standardDrinks.toFixed(1)} std`}
                onClick={() => onDelete("alcohol", a.id, `${a.pegs} ${a.drinkType}`)}
              />
            ))}
            {day.smoking.map((s) => (
              <Row
                key={s.id}
                icon={<KindIcon kind="smoking" size={36} />}
                label={s.productName ? `${s.count} × ${s.productName}` : `${s.count} ${s.type}${s.count > 1 ? "s" : ""}`}
                detail={smokeDetail(s)}
                value={s.type === "cigarette" || s.type === "bidi" ? `−${minutesText(s.count * MIN_LIFE_PER_CIGARETTE)}` : undefined}
                onClick={() => onDelete("smoking", s.id, `${s.count} ${s.type}`)}
              />
            ))}
          </List>
        </Section>
      )}

      {day.other.length > 0 && (
        <Section title="Other">
          <List>
            {day.other.map((o) => (
              <Row
                key={o.id}
                icon={<KindIcon kind="other" size={36} />}
                label={o.name}
                detail={[o.durationMin ? `${o.durationMin} min` : null, o.notes].filter(Boolean).join(" · ") || undefined}
                onClick={() => onDelete("other", o.id, o.name)}
              />
            ))}
          </List>
        </Section>
      )}
      <div className={cx("h-2")} />
    </>
  );
}

/** The day's numbers from the iPhone Fitness app, with progress towards the Move and step goals. */
function FitnessCard({ day, moveGoal, stepGoal }: { day: DayLog; moveGoal: number; stepGoal: number }) {
  const { user } = useAuth();
  const h = day.health;
  const workouts = day.exercise.filter((e) => e.source === "apple");
  const rings: ActivityRing[] = [
    { label: "Move", value: h.active_energy_kcal ?? null, goal: moveGoal, format: (v) => `${Math.round(v)}`, colors: ["#ff6b8b", "#fa114f"] },
    { label: "Steps", value: h.steps ?? null, goal: stepGoal, format: (v) => Math.round(v).toLocaleString("en-IN"), colors: ["#c6ff5e", "#7be01f"] },
  ];
  const extras: [string, string][] = [
    h.distance_km != null ? ["Distance", `${h.distance_km.toFixed(1)} km`] : null,
    h.flights != null ? ["Floors", String(Math.round(h.flights))] : null,
    h.exercise_minutes != null ? ["Exercise", `${Math.round(h.exercise_minutes)} min`] : null,
    workouts.length ? ["Workouts", String(workouts.length)] : null,
    h.sleep_hours != null ? ["Sleep", `${h.sleep_hours.toFixed(1)} h`] : null,
  ].filter((x): x is [string, string] => !!x);

  return (
    <Section title="iPhone Fitness" footer={`Updated ${timeAgo(user?.lastSyncAt ?? null).toLowerCase()}`}>
      <Card className="p-4">
        <ActivityRings rings={rings} />
        {extras.length > 0 && (
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {extras.map(([l, v]) => (
              <div key={l} className="rounded-[14px] bg-fill/70 py-2.5">
                <div className="num text-[17px] font-bold">{v}</div>
                <div className="text-[11px] font-medium text-ink2">{l}</div>
              </div>
            ))}
          </div>
        )}
        <Link href="/connect" className="mt-3.5 block text-[15px] font-medium text-accent">
          Import newer data ›
        </Link>
      </Card>
    </Section>
  );
}
