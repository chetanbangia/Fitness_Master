"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, type DayLog, type Summary } from "@/lib/api";
import { dayTitle, shiftDay, timeAgo, today } from "@/lib/date";
import { useAuth } from "@/lib/auth";
import { COMPONENT_META } from "@/lib/meta";
import { ScoreBars, ScoreRing } from "@/components/charts";
import { KINDS, LogSheet, type LogKind } from "@/components/LogSheets";
import { Card, cx, IconBadge, List, Row, Section, Spinner, useToast } from "@/components/ui";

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
      <div className="flex items-center justify-between px-5 pt-4">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-wide text-ink2">
            {isToday ? `Hi ${firstName} 👋` : new Date(date + "T00:00").toLocaleDateString("en-IN", { year: "numeric" })}
          </p>
          <h1 className="text-[34px] font-bold leading-tight tracking-tight">{dayTitle(date)}</h1>
        </div>
        <div className="flex gap-2">
          <NavBtn onClick={() => setDate(shiftDay(date, -1))} label="Previous day">‹</NavBtn>
          <NavBtn onClick={() => setDate(shiftDay(date, 1))} label="Next day" disabled={isToday}>›</NavBtn>
        </div>
      </div>

      {/* Score card */}
      <Section className="pt-3">
        <Card className="p-5">
          {!ds ? (
            <div className="flex h-[180px] items-center justify-center"><Spinner /></div>
          ) : (
            <>
              <div className="flex items-center gap-5">
                <ScoreRing score={ds.score} caption="health score" />
                <div className="grid flex-1 grid-cols-2 gap-x-3 gap-y-3">
                  <Mini label="Calories" value={ds.calories ? ds.calories.toLocaleString("en-IN") : "–"} sub={`of ${profile?.calorieGoal ?? 2000}`} />
                  <Mini label="Water" value={ds.waterMl ? `${(ds.waterMl / 1000).toFixed(1)} L` : "–"} sub={`of ${((profile?.waterGoalMl ?? 2500) / 1000).toFixed(1)} L`} />
                  <Mini label="Active" value={ds.exerciseMin ? `${ds.exerciseMin} min` : "–"} sub={ds.caloriesBurned ? `${ds.caloriesBurned} kcal` : "burned"} />
                  <Mini label="Steps" value={ds.steps != null ? ds.steps.toLocaleString("en-IN") : "–"} sub={`of ${(profile?.stepGoal ?? 8000).toLocaleString("en-IN")}`} />
                </div>
              </div>
              {ds.hasData && (
                <>
                  <button onClick={() => setShowBreakdown(!showBreakdown)} className="mt-4 w-full text-center text-[15px] text-accent">
                    {showBreakdown ? "Hide breakdown" : "Show score breakdown"}
                  </button>
                  {showBreakdown && (
                    <div className="mt-4">
                      <ScoreBars items={COMPONENT_META.map((c) => ({ label: c.label, emoji: c.emoji, value: ds.components[c.key] }))} />
                      <p className="mt-3 text-[12px] text-ink2">Areas with nothing logged are left out of the score.</p>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </Card>
      </Section>

      {/* Quick add */}
      <Section title="Log">
        <div className="grid grid-cols-4 gap-2.5">
          {KINDS.map((k) => (
            <button key={k.kind} onClick={() => setSheet(k.kind)} className="pressable flex flex-col items-center gap-1.5 rounded-2xl bg-card py-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full text-[22px]" style={{ background: k.color }}>
                {k.emoji}
              </span>
              <span className="text-[12px] font-medium">{k.label}</span>
            </button>
          ))}
          <button
            onClick={() => quick("/logs/drink", { type: "water", quantityMl: 250 }, "+250 ml water")}
            className="pressable flex flex-col items-center gap-1.5 rounded-2xl bg-accent py-3 text-white"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/20 text-[15px] font-bold">+1</span>
            <span className="text-[12px] font-medium">Glass water</span>
          </button>
        </div>
      </Section>

      {/* iPhone Fitness app (Apple Health) */}
      {day && (Object.keys(day.health).length > 0 || day.exercise.some((e) => e.source === "apple")) ? (
        <FitnessCard day={day} moveGoal={profile?.moveGoalKcal ?? 400} stepGoal={profile?.stepGoal ?? 8000} />
      ) : (
        user && !user.lastSyncAt && date === today() && (
          <Section>
            <Link href="/connect" className="pressable flex items-center gap-3 rounded-2xl bg-card p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#ff375f] to-[#ff9f0a] text-[22px]">❤️</span>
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
      className="pressable flex h-9 w-9 items-center justify-center rounded-full bg-card text-[24px] leading-none text-accent disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function Mini({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div>
      <div className="text-[12px] text-ink2">{label}</div>
      <div className="text-[19px] font-semibold tabular-nums leading-tight">{value}</div>
      <div className="text-[11px] text-ink2">{sub}</div>
    </div>
  );
}

const DRINK_EMOJI: Record<string, string> = { water: "💧", tea: "🍵", coffee: "☕", milk: "🥛", juice: "🧃", soft_drink: "🥤", other: "🥤" };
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
  const color = (k: string) => KINDS.find((x) => x.kind === k)!.color;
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
              icon={<IconBadge emoji="😴" color={color("checkin")} />}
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
                icon={<IconBadge emoji="🍽️" color={color("food")} />}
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
                icon={<IconBadge emoji="🏋️" color={color("exercise")} />}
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
                icon={<IconBadge emoji={DRINK_EMOJI[d.type] ?? "🥤"} color={color("drink")} />}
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
                icon={<IconBadge emoji="🥃" color={color("alcohol")} />}
                label={`${a.pegs} × ${a.pegMl} ml ${a.drinkType}`}
                detail={`${a.abv}% ABV`}
                value={`${a.standardDrinks.toFixed(1)} std`}
                onClick={() => onDelete("alcohol", a.id, `${a.pegs} ${a.drinkType}`)}
              />
            ))}
            {day.smoking.map((s) => (
              <Row
                key={s.id}
                icon={<IconBadge emoji="🚬" color={color("smoking")} />}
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
                icon={<IconBadge emoji="✨" color={color("other")} />}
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
  const bars: { label: string; value: number | undefined; goal?: number; fmt: (v: number) => string; color: string }[] = [
    { label: "Move", value: h.active_energy_kcal, goal: moveGoal, fmt: (v) => `${Math.round(v)} kcal`, color: "#fa114f" },
    { label: "Steps", value: h.steps, goal: stepGoal, fmt: (v) => Math.round(v).toLocaleString("en-IN"), color: "#0a84ff" },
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
        <div className="space-y-3">
          {bars
            .filter((b) => b.value != null)
            .map((b) => {
              const pct = b.goal ? Math.min(100, (b.value! / b.goal) * 100) : 0;
              return (
                <div key={b.label}>
                  <div className="flex items-baseline justify-between">
                    <span className="text-[15px] font-semibold">{b.label}</span>
                    <span className="text-[15px] tabular-nums">
                      {b.fmt(b.value!)}
                      <span className="text-ink2"> / {b.fmt(b.goal!)}</span>
                      {b.value! >= b.goal! && <span className="ml-1 text-good-ink">✓</span>}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-fill">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: b.color }} />
                  </div>
                </div>
              );
            })}
        </div>
        {extras.length > 0 && (
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            {extras.map(([l, v]) => (
              <div key={l} className="rounded-xl bg-fill py-2">
                <div className="text-[16px] font-semibold tabular-nums">{v}</div>
                <div className="text-[11px] text-ink2">{l}</div>
              </div>
            ))}
          </div>
        )}
        <Link href="/connect" className="mt-3 block text-[15px] text-accent">
          Sync settings ›
        </Link>
      </Card>
    </Section>
  );
}
