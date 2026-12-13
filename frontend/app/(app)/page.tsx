"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, type DayLog, type Summary } from "@/lib/api";
import { dayTitle, shiftDay, timeAgo, today } from "@/lib/date";
import { useAuth } from "@/lib/auth";
import { COMPONENT_META } from "@/lib/meta";
import { ActivityRings, ScoreBars, ScoreRing, type ActivityRing } from "@/components/charts";
import { KINDS, LogSheet, type LogKind } from "@/components/LogSheets";
import { KindIcon } from "@/components/icons";
import { Card, cx, List, Row, Section, useToast } from "@/components/ui";

export default function TodayPage() {
  const { user, profile, refresh } = useAuth();
  const toast = useToast();
  const [date, setDate] = useState(today());
  const [day, setDay] = useState<DayLog | null>(null);
  const [stats, setStats] = useState<Summary | null>(null);
  const [sheet, setSheet] = useState<LogKind | null>(null);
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

  const remove = async (type: string, id: string, label: string) => {
    if (!confirm(`Delete "${label}"?`)) return;
    try {
      await api(`/logs/${type}/${id}`, { method: "DELETE" });
      load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const ds = stats?.days[0];
  const isToday = date === today();
  const firstName = user?.name.split(" ")[0];

  return (
    <div>
      {/* Header with day switcher */}
      <div className="animate-rise flex items-center justify-between px-5 pt-5">
        <div>
          <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink2">
            {isToday ? `${greeting()}, ${firstName}` : new Date(date + "T00:00").toLocaleDateString("en-IN", { year: "numeric" })}
          </p>
          <h1 className="text-[34px] font-extrabold leading-tight tracking-[-0.03em]">{dayTitle(date)}</h1>
        </div>
        <div className="surface flex items-center rounded-full p-1">
          <NavBtn onClick={() => setDate(shiftDay(date, -1))} label="Previous day">‹</NavBtn>
          <NavBtn onClick={() => setDate(shiftDay(date, 1))} label="Next day" disabled={isToday}>›</NavBtn>
        </div>
      </div>

      <div className="stagger">

      {/* Score card */}
      <Section className="pt-4">
        <div className="hero relative overflow-hidden rounded-[28px] p-5">
          {!ds ? (
            <div className="flex h-[176px] items-center gap-5">
              <div className="h-[132px] w-[132px] shrink-0 animate-pulse rounded-full bg-white/10" />
              <div className="grid flex-1 grid-cols-2 gap-3">
                {[0, 1, 2, 3].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-white/10" />)}
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-5">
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
                  className="pressable mt-5 flex w-full items-center justify-center gap-1.5 rounded-full bg-white/10 py-2.5 text-[14px] font-semibold text-white/90"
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

      {/* Quick add */}
      <Section title="Log">
        <div className="grid grid-cols-4 gap-2">
          {KINDS.map((k) => (
            <button key={k.kind} onClick={() => setSheet(k.kind)} className="surface pressable flex flex-col items-center gap-2 rounded-[20px] pt-3.5 pb-3">
              <KindIcon kind={k.kind} size={42} />
              <span className="text-[12px] font-semibold tracking-[-0.01em]">{k.label}</span>
            </button>
          ))}
          <button
            onClick={() => quick("/logs/drink", { type: "water", quantityMl: 250 }, "+250 ml water")}
            className="pressable flex flex-col items-center gap-2 rounded-[20px] bg-[linear-gradient(160deg,#4fb4ff,#0060df)] pt-3.5 pb-3 text-white shadow-[0_10px_24px_-10px_#0060df]"
          >
            <span className="num flex h-[42px] w-[42px] items-center justify-center rounded-[13px] bg-white/20 text-[17px] font-bold ring-1 ring-white/25">+1</span>
            <span className="text-[12px] font-semibold">Glass water</span>
          </button>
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
                <span className="block text-[17px] font-semibold">Connect iPhone Fitness</span>
                <span className="block text-[14px] text-ink2">Fill in steps, distance and Move calories automatically</span>
              </span>
              <span className="text-[22px] text-ink2">›</span>
            </Link>
          </Section>
        )
      )}

      {/* Entries */}
      {!day ? null : <Entries day={day} onDelete={remove} onEditCheckin={() => setSheet("checkin")} />}

      </div>

      <LogSheet kind={sheet} date={date} checkin={day?.checkin} onClose={() => setSheet(null)} onSaved={load} />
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

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
const MOODS = ["😫", "😕", "😐", "🙂", "😄"];

function Entries({
  day,
  onDelete,
  onEditCheckin,
}: {
  day: DayLog;
  onDelete: (type: string, id: string, label: string) => void;
  onEditCheckin: () => void;
}) {
  const total = day.food.length + day.drink.length + day.alcohol.length + day.smoking.length + day.exercise.length + day.other.length;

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
  const foodSorted = [...day.food].sort((a, b) => meals.indexOf(a.meal) - meals.indexOf(b.meal));
  const kcal = Math.round(day.food.reduce((s, f) => s + f.calories, 0));

  return (
    <>
      {day.checkin && (
        <Section title="Check-in">
          <List>
            <Row
              icon={<KindIcon kind="checkin" size={36} />}
              label={`${day.checkin.sleepHours ?? "–"} h sleep`}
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

      {day.exercise.length > 0 && (
        <Section title="Workouts">
          <List>
            {day.exercise.map((e) => (
              <Row
                key={e.id}
                icon={<KindIcon kind="exercise" size={36} />}
                label={e.name}
                detail={`${e.source === "apple" ? "Fitness app · " : ""}${e.durationMin} min · ${e.intensity}${e.notes ? ` · ${e.notes}` : ""}`}
                value={`${e.caloriesBurned} kcal`}
                onClick={() => onDelete("exercise", e.id, e.name)}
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
                label={`${s.count} ${s.type}${s.count > 1 ? "s" : ""}`}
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
    <Section title="iPhone Fitness" footer={`Synced ${timeAgo(user?.lastSyncAt ?? null).toLowerCase()}`}>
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
          Sync settings ›
        </Link>
      </Card>
    </Section>
  );
}
