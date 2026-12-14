"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, type DayLog, type Profile, type Effects, type Forecast, type Strength, type Summary, type Targets, type User } from "@/lib/api";
import { clockText, durationText, setsText } from "@/lib/workout";
import { ACTIVITY_META, GOAL_META, MACRO_COLORS, MacroBar, TargetsGrid, WaterSteps } from "@/components/Targets";
import { alcoholHarm, minutesText, MIN_LIFE_PER_CIGARETTE, sleepHarm, smokeDetail, smokeLine } from "@/lib/harms";
import { useAuth } from "@/lib/auth";
import { dayTitle, shiftDay, shortDay, timeAgo, today } from "@/lib/date";
import { InsightsView } from "@/components/InsightsView";
import { ForecastView } from "@/components/ForecastView";
import { HabitsView } from "@/components/HabitsView";
import { StrengthView } from "@/components/StrengthView";
import { Button, Card, ErrorText, Field, List, Row, Section, Segmented, Sheet, Spinner, Toggle, useToast } from "@/components/ui";

interface Detail {
  user: User & { lastLogDate: string | null };
  profile: Profile | null;
  targets: Targets | null;
  invitedBy: string | null;
  counts: Record<string, number>;
}

const COUNT_LABELS: Record<string, string> = {
  foodLog: "🍽️ Food",
  drinkLog: "💧 Drinks",
  alcoholLog: "🥃 Alcohol",
  smokingLog: "🚬 Smoking",
  exerciseLog: "🏋️ Workouts",
  otherActivity: "✨ Other",
};

export default function AdminUserPage() {
  return (
    <Suspense fallback={<div className="flex justify-center py-20"><Spinner /></div>}>
      <AdminUser />
    </Suspense>
  );
}

function AdminUser() {
  const { id } = useParams<{ id: string }>();
  const { user: me } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [tab, setTab] = useState<"account" | "health">("account");
  const [edit, setEdit] = useState(false);

  const load = useCallback(() => api<Detail>(`/admin/users/${id}`).then(setD), [id]);
  useEffect(() => {
    load().catch((e) => toast((e as Error).message, "error"));
  }, [load, toast]);

  const fetchSummary = useCallback((days: number) => api<Summary>(`/admin/users/${id}/summary?days=${days}&end=${today()}`), [id]);
  const fetchForecast = useCallback((days: number) => api<Forecast>(`/admin/users/${id}/forecast?days=${days}&today=${today()}`), [id]);
  const fetchEffects = useCallback((days: number) => api<Effects>(`/admin/users/${id}/effects?days=${days}&end=${today()}`), [id]);
  const fetchStrength = useCallback(() => api<Strength>(`/admin/users/${id}/strength?today=${today()}`), [id]);

  if (!d) return <div className="flex justify-center py-20"><Spinner /></div>;
  const u = d.user;
  const isMe = me?.id === u.id;

  const patch = async (body: object, msg: string) => {
    try {
      await api(`/admin/users/${u.id}`, { method: "PATCH", body });
      toast(msg);
      load();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const resetPassword = async () => {
    if (!confirm(`Reset ${u.name}'s password?`)) return;
    const r = await api<{ temporaryPassword: string }>(`/admin/users/${u.id}/reset-password`, { method: "POST" });
    prompt(`New temporary password for ${u.name}. Send it to them and ask them to change it:`, r.temporaryPassword);
  };

  const regenKey = async () => {
    if (!confirm(`Create a new sync key for ${u.name}? Their iPhone Shortcut will stop working until they update it.`)) return;
    await api(`/admin/users/${u.id}/regenerate-key`, { method: "POST" });
    toast("New key created");
  };

  const remove = async () => {
    if (!confirm(`Permanently delete ${u.name} and ALL their data? This can't be undone.`)) return;
    await api(`/admin/users/${u.id}`, { method: "DELETE" });
    toast("User deleted");
    router.replace("/admin");
  };

  const p = d.profile;
  return (
    <div>
      <div className="px-4 pt-3">
        <button onClick={() => router.back()} className="text-[17px] text-accent">
          ‹ Admin
        </button>
      </div>
      <div className="flex flex-col items-center px-5 pt-2 pb-5 text-center">
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-[#34c759] to-[#007aff] text-[32px] font-semibold text-white">
          {u.name.slice(0, 1).toUpperCase()}
        </span>
        <h1 className="mt-3 text-[24px] font-bold">{u.name}</h1>
        <p className="text-[15px] text-ink2">{u.email}</p>
        <div className="mt-2 flex gap-2 text-[12px] font-semibold">
          {u.role === "ADMIN" && <span className="rounded-full bg-accent/15 px-2.5 py-1 text-accent">ADMIN</span>}
          <span className={u.active ? "rounded-full bg-good/15 px-2.5 py-1 text-good-ink" : "rounded-full bg-crit/15 px-2.5 py-1 text-crit-ink"}>
            {u.active ? "✓ ACTIVE" : "✕ DISABLED"}
          </span>
        </div>
      </div>

      <div className="px-4 pb-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "account", label: "Account" },
            { value: "health", label: "Health" },
          ]}
        />
      </div>

      {tab === "health" ? (
        p && !p.shareWithAdmin ? (
          <Section>
            <Card className="px-6 py-8 text-center">
              <p className="text-[34px]">🔒</p>
              <p className="mt-1 text-[17px] font-semibold">Private</p>
              <p className="mt-1 text-[15px] text-ink2">{u.name} has turned off sharing their health data.</p>
            </Card>
          </Section>
        ) : (
          <>
            <DayFocus id={u.id} name={u.name.split(" ")[0]} profile={p} targets={d.targets} />
            <ForecastView fetchForecast={fetchForecast} who={u.name.split(" ")[0]} />
            <InsightsView fetchSummary={fetchSummary} />
            <h2 className="px-5 pb-3 pt-2 text-[22px] font-bold">Habit effects</h2>
            <HabitsView fetchEffects={fetchEffects} />
            <h2 className="px-5 pb-3 pt-2 text-[22px] font-bold">Strength next week</h2>
            <StrengthView fetchStrength={fetchStrength} who={u.name.split(" ")[0]} />
          </>
        )
      ) : (
        <>
          <Section title="Activity">
            <List>
              <Row label="Joined" value={shortDay(u.createdAt.slice(0, 10))} />
              {d.invitedBy && <Row label="Invited by" value={d.invitedBy} />}
              <Row
                label="Signs in with"
                value={[u.hasGoogle && "Google", u.hasPassword && "Password"].filter(Boolean).join(" + ") || "Google (not yet)"}
              />
              <Row label="Last login" value={timeAgo(u.lastLoginAt)} />
              <Row label="Last log" value={u.lastLogDate ? (u.lastLogDate === today() ? "Today" : shortDay(u.lastLogDate)) : "Never"} />
              <Row label="iPhone sync" value={timeAgo(u.lastSyncAt)} />
            </List>
          </Section>

          <Section title="Entries">
            <div className="grid grid-cols-3 gap-2">
              {Object.entries(d.counts).map(([k, v]) => (
                <Card key={k} className="p-3 text-center">
                  <div className="text-[20px] font-bold tabular-nums">{v}</div>
                  <div className="text-[12px] text-ink2">{COUNT_LABELS[k] ?? k}</div>
                </Card>
              ))}
            </div>
          </Section>

          {p && (
            <Section title="Profile">
              <List>
                <Row label="Age" value={p.age ?? "–"} />
                <Row label="Gender" value={p.gender ?? "–"} />
                <Row label="Height" value={p.heightCm ? `${p.heightCm} cm` : "–"} />
                <Row label="Weight" value={p.weightKg ? `${p.weightKg} kg` : "–"} />
                <Row label="BMI" value={d.targets ? d.targets.bmi : "–"} />
                <Row label="Goal" value={p.goal ? `${GOAL_META[p.goal].emoji} ${GOAL_META[p.goal].label}` : "Not set yet"} />
                <Row label="Activity" value={p.activityLevel ? ACTIVITY_META[p.activityLevel].detail : "–"} />
                <Row label="Details confirmed" value={timeAgo(p.detailsConfirmedAt)} />
                <Row label="Goals" detail={`${p.calorieGoal} kcal · ${p.stepGoal.toLocaleString("en-IN")} steps · ${p.waterGoalMl} ml · ${p.sleepGoalHours} h sleep`} />
              </List>
            </Section>
          )}

          {d.targets && (
            <Section title="Daily targets">
              <TargetsGrid t={d.targets} />
            </Section>
          )}

          <Section title="Manage">
            <List>
              <Row label={<span className="text-accent">Edit name / email</span>} onClick={() => setEdit(true)} />
              <Row
                label="Account enabled"
                right={<Toggle checked={u.active} onChange={(v) => (isMe ? toast("You can't disable yourself", "error") : patch({ active: v }, v ? "Account enabled" : "Account disabled"))} />}
              />
              <Row label={<span className="text-accent">Reset password</span>} onClick={resetPassword} />
              <Row label={<span className="text-accent">Reset iPhone sync key</span>} onClick={regenKey} />
            </List>
          </Section>

          {!isMe && (
            <Section footer="Deletes the account and every log. Can't be undone.">
              <List>
                <Row label="Delete user" danger onClick={remove} />
              </List>
            </Section>
          )}
        </>
      )}

      <EditSheet open={edit} onClose={() => setEdit(false)} user={u} onSaved={load} />
    </div>
  );
}

function EditSheet({ open, onClose, user, onSaved }: { open: boolean; onClose: () => void; user: User; onSaved: () => void }) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setName(user.name);
    setEmail(user.email);
  }, [user, open]);
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await api(`/admin/users/${user.id}`, { method: "PATCH", body: { name, email } });
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Edit User">
      <List>
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <Field label="Email" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </List>
      <div className="mt-3"><ErrorText>{error}</ErrorText></div>
      <Button className="mt-4 w-full" loading={busy} onClick={save}>
        Save
      </Button>
    </Sheet>
  );
}

const MOODS = ["😫", "😕", "😐", "🙂", "😄"];
const STRESS = ["😌", "🙂", "😐", "😟", "🤯"];
const cap = (s: string) => (s[0].toUpperCase() + s.slice(1)).replace("_", " ");

/**
 * Everything the member tracked on one day (the admin can step back through days):
 * water and steps, nutrition against targets, harms, iPhone activity, workouts, sleep and mood,
 * drinks, alcohol, smoking and other activities.
 */
function DayFocus({ id, name, profile, targets }: { id: string; name: string; profile: Profile | null; targets: Targets | null }) {
  const [date, setDate] = useState(today());
  const [day, setDay] = useState<DayLog | null>(null);
  const [week, setWeek] = useState<Summary | null>(null);
  useEffect(() => {
    setDay(null);
    api<DayLog>(`/admin/users/${id}/day?date=${date}`).then(setDay).catch(() => setDay(null));
    api<Summary>(`/admin/users/${id}/summary?days=7&end=${date}`).then(setWeek).catch(() => setWeek(null));
  }, [id, date]);

  const isToday = date === today();
  const when = isToday ? "today" : `on ${shortDay(date)}`;

  const header = (
    <div className="flex items-center justify-between px-5 pb-3">
      <div>
        <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink2">{name}&apos;s day</p>
        <h2 className="text-[24px] font-bold tracking-tight">{dayTitle(date)}</h2>
      </div>
      <div className="liquid flex items-center rounded-full p-1">
        <button onClick={() => setDate(shiftDay(date, -1))} aria-label="Previous day" className="pressable flex h-9 w-9 items-center justify-center rounded-full text-[24px] leading-none text-accent">‹</button>
        <button onClick={() => setDate(shiftDay(date, 1))} disabled={isToday} aria-label="Next day" className="pressable flex h-9 w-9 items-center justify-center rounded-full text-[24px] leading-none text-accent disabled:opacity-25">›</button>
      </div>
    </div>
  );
  if (!day) return <>{header}<div className="flex justify-center py-10"><Spinner /></div></>;

  const sum = (k: "calories" | "protein" | "carbs" | "fat") => day.food.reduce((s, f) => s + f[k], 0);
  const sleepGoal = profile?.sleepGoalHours ?? 7.5;
  const sleep = day.checkin?.sleepHours ?? day.health.sleep_hours ?? null;
  const short = sleep != null ? sleepHarm(sleep, sleepGoal) : null;
  const cigs = day.smoking.filter((x) => x.type === "cigarette" || x.type === "bidi").reduce((n, x) => n + x.count, 0);
  const std = day.alcohol.reduce((n, a) => n + a.standardDrinks, 0);
  const harms = [
    cigs > 0 && ["🚬", `${cigs} cigarettes`, `−${minutesText(cigs * MIN_LIFE_PER_CIGARETTE)} of life`, smokeLine(day.smoking)],
    std > 0 && ["🥃", `${std.toFixed(1)} standard drinks`, alcoholHarm(std).headline, alcoholHarm(std, profile?.goal).points[2]],
    short && ["😴", `Slept ${sleep} h of ${sleepGoal} h`, short.headline, short.points[0]],
  ].filter((x): x is string[] => !!x);

  const h = day.health;
  const iphone: [string, string][] = [
    h.steps != null ? ["Steps", Math.round(h.steps).toLocaleString("en-IN")] : null,
    h.distance_km != null ? ["Distance", `${h.distance_km.toFixed(1)} km`] : null,
    h.active_energy_kcal != null ? ["Move", `${Math.round(h.active_energy_kcal)} kcal`] : null,
    h.exercise_minutes != null ? ["Exercise", `${Math.round(h.exercise_minutes)} min`] : null,
    h.flights != null ? ["Floors", String(Math.round(h.flights))] : null,
    h.weight_kg != null ? ["Weight", `${h.weight_kg.toFixed(1)} kg`] : null,
  ].filter((x): x is [string, string] => !!x);
  const ck = day.checkin;
  const nothing =
    !day.food.length && !day.drink.length && !day.alcohol.length && !day.smoking.length && !day.exercise.length && !day.other.length && !ck && !iphone.length;

  return (
    <>
      {header}
      {nothing && (
        <Section>
          <Card className="px-6 py-6 text-center text-[15px] text-ink2">Nothing tracked {when}.</Card>
        </Section>
      )}

      <Section title={`Water & steps ${when}`} footer="Water counts every drink except soft drinks. Steps come from the iPhone Health import.">
        <Card className="px-4 pb-4 [&>div]:mt-0 [&>div]:border-t-0">
          <WaterSteps
            water={day.drink.filter((d) => d.type !== "soft_drink").reduce((n, d) => n + d.quantityMl, 0)}
            waterGoal={profile?.waterGoalMl ?? 2500}
            steps={h.steps ?? null}
            stepGoal={profile?.stepGoal ?? 8000}
            avgWater={week?.summary.averages.waterMl ?? null}
            avgSteps={week?.summary.averages.steps ?? null}
          />
        </Card>
      </Section>

      <Section title={`Nutrition ${when}`}>
        <Card className="p-4">
          {targets ? (
            <div className="space-y-3.5">
              <MacroBar label="Calories" eaten={sum("calories")} target={targets.calories} unit="kcal" color={MACRO_COLORS.calories} />
              <MacroBar label="Protein" eaten={sum("protein")} target={targets.proteinG} color={MACRO_COLORS.protein} />
              <MacroBar label="Carbs" eaten={sum("carbs")} target={targets.carbsG} color={MACRO_COLORS.carbs} />
              <MacroBar label="Fat" eaten={sum("fat")} target={targets.fatG} color={MACRO_COLORS.fat} />
            </div>
          ) : (
            <p className="text-[15px] text-ink2">No targets yet: {name} hasn&apos;t entered body details and a goal.</p>
          )}
          {day.food.length > 0 && (
            <div className="mt-4 space-y-1.5 border-t border-sep/50 pt-3">
              {day.food.map((f) => (
                <div key={f.id} className="flex justify-between gap-3 text-[14px]">
                  <span className="min-w-0">
                    <span className="block truncate">
                      <span className="text-ink2">{cap(f.meal)} ·</span> {f.name}
                    </span>
                    <span className="block text-[12px] text-ink2">{f.quantity}× {f.unit}</span>
                  </span>
                  <span className="num shrink-0 text-right text-[13px] text-ink2">
                    <span className="block font-semibold text-ink">{Math.round(f.calories)} kcal</span>
                    P {Math.round(f.protein)} · C {Math.round(f.carbs)} · F {Math.round(f.fat)} g
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </Section>

      <Section title={`Harm ${when}`}>
        {harms.length ? (
          <div className="rounded-[22px] border border-crit/25 bg-crit/[0.07] p-4">
            {harms.map(([emoji, title, headline, why], i) => (
              <div key={title} className={i > 0 ? "mt-3 border-t border-crit/15 pt-3" : ""}>
                <div className="flex justify-between gap-2 text-[15px] font-semibold">
                  <span>
                    <span aria-hidden>{emoji}</span> {title}
                  </span>
                  <span className="num text-crit-ink">{headline}</span>
                </div>
                <p className="mt-0.5 text-[13px] text-ink2">{why}</p>
              </div>
            ))}
          </div>
        ) : (
          <Card className="p-4 text-[15px] text-good-ink">✓ No smoking, no alcohol{sleep != null ? " and enough sleep" : ""} logged {when}.</Card>
        )}
      </Section>

      {(ck || h.sleep_hours != null) && (
        <Section title="Sleep, mood & body">
          <List>
            <Row label="Sleep" value={sleep != null ? `${sleep} h${short ? ` · ${short.debt} h short` : ""}` : "–"} />
            {ck?.mood != null && <Row label="Mood" value={`${MOODS[ck.mood - 1]} ${ck.mood}/5`} />}
            {ck?.stress != null && <Row label="Stress" value={`${STRESS[ck.stress - 1]} ${ck.stress}/5`} />}
            {ck?.weightKg != null && <Row label="Weight" value={`${ck.weightKg} kg`} />}
            {ck?.notes && <Row label="Notes" detail={ck.notes} />}
          </List>
        </Section>
      )}

      {iphone.length > 0 && (
        <Section title="iPhone Health">
          <div className="grid grid-cols-3 gap-2">
            {iphone.map(([l, v]) => (
              <Card key={l} className="p-3 text-center">
                <div className="num text-[17px] font-bold">{v}</div>
                <div className="text-[12px] text-ink2">{l}</div>
              </Card>
            ))}
          </div>
        </Section>
      )}

      {(day.exercise.length > 0 || day.sessions.length > 0) && (
        <Section
          title={`Workouts · ${durationText(day.sessions.reduce((n, x) => n + (x.minutes ?? 0), 0) + day.exercise.reduce((n, e) => n + (e.durationMin ?? 0), 0))}`}
        >
          <List>
            {day.sessions.map((x) => (
              <Row
                key={x.id}
                label={x.endTime ? `⏱ Gym ${clockText(x.startTime)} – ${clockText(x.endTime)}` : `⏱ At the gym since ${clockText(x.startTime)}`}
                detail={[x.minutes != null && durationText(x.minutes), x.notes].filter(Boolean).join(" · ") || undefined}
                value={x.caloriesBurned ? `${x.caloriesBurned} kcal` : undefined}
              />
            ))}
            {day.exercise.map((e) => (
              <Row
                key={e.id}
                label={e.name}
                detail={
                  [setsText(e), e.muscle?.split(" · ")[0], e.source === "apple" && "iPhone", e.durationMin != null && `${durationText(e.durationMin)} · ${e.intensity}`, e.notes]
                    .filter(Boolean)
                    .join(" · ") || undefined
                }
                value={e.caloriesBurned ? `${e.caloriesBurned} kcal` : undefined}
              />
            ))}
          </List>
        </Section>
      )}

      {day.drink.length > 0 && (
        <Section title={`Drinks · ${(day.drink.reduce((n, d) => n + d.quantityMl, 0) / 1000).toFixed(2)} L`}>
          <List>
            {day.drink.map((d) => (
              <Row key={d.id} label={cap(d.type)} value={`${d.quantityMl} ml`} />
            ))}
          </List>
        </Section>
      )}

      {(day.alcohol.length > 0 || day.smoking.length > 0) && (
        <Section title="Alcohol & smoking">
          <List>
            {day.alcohol.map((a) => (
              <Row key={a.id} label={`${a.pegs} × ${a.pegMl} ml ${a.drinkType}`} detail={`${a.abv}% ABV`} value={`${a.standardDrinks.toFixed(1)} std`} />
            ))}
            {day.smoking.map((s) => (
              <Row
                key={s.id}
                label={s.productName ? `${s.count} × ${s.productName}` : `${s.count} ${s.type}${s.count > 1 ? "s" : ""}`}
                detail={smokeDetail(s)}
                value={s.type === "cigarette" || s.type === "bidi" ? `−${minutesText(s.count * MIN_LIFE_PER_CIGARETTE)}` : undefined}
              />
            ))}
          </List>
        </Section>
      )}

      {day.other.length > 0 && (
        <Section title="Other">
          <List>
            {day.other.map((o) => (
              <Row key={o.id} label={o.name} detail={[o.durationMin ? `${o.durationMin} min` : null, o.notes].filter(Boolean).join(" · ") || undefined} />
            ))}
          </List>
        </Section>
      )}

      <div className="px-5 pb-2 pt-2">
        <h2 className="text-[24px] font-bold tracking-tight">Trends</h2>
      </div>
    </>
  );
}
