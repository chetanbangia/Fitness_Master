"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, type DayLog, type Profile, type Summary, type Targets, type User } from "@/lib/api";
import { ACTIVITY_META, GOAL_META, MACRO_COLORS, MacroBar, TargetsGrid, WaterSteps } from "@/components/Targets";
import { alcoholHarm, minutesText, MIN_LIFE_PER_CIGARETTE, sleepHarm, smokingHarm } from "@/lib/harms";
import { useAuth } from "@/lib/auth";
import { shortDay, timeAgo, today } from "@/lib/date";
import { InsightsView } from "@/components/InsightsView";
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
            <TodayFocus id={u.id} name={u.name.split(" ")[0]} profile={p} targets={d.targets} />
            <InsightsView fetchSummary={fetchSummary} />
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

/** What the member ate today against their targets, and today's harmful habits. */
function TodayFocus({ id, name, profile, targets }: { id: string; name: string; profile: Profile | null; targets: Targets | null }) {
  const [day, setDay] = useState<DayLog | null>(null);
  const [week, setWeek] = useState<Summary | null>(null);
  useEffect(() => {
    api<DayLog>(`/admin/users/${id}/day?date=${today()}`).then(setDay).catch(() => setDay(null));
    api<Summary>(`/admin/users/${id}/summary?days=7&end=${today()}`).then(setWeek).catch(() => setWeek(null));
  }, [id]);
  if (!day) return null;
  const sum = (k: "calories" | "protein" | "carbs" | "fat") => day.food.reduce((s, f) => s + f[k], 0);
  const sleepGoal = profile?.sleepGoalHours ?? 7.5;
  const sleep = day.checkin?.sleepHours ?? day.health.sleep_hours ?? null;
  const short = sleep != null ? sleepHarm(sleep, sleepGoal) : null;
  const cigs = day.smoking.filter((x) => x.type === "cigarette" || x.type === "bidi").reduce((n, x) => n + x.count, 0);
  const std = day.alcohol.reduce((n, a) => n + a.standardDrinks, 0);
  const harms = [
    cigs > 0 && ["🚬", `${cigs} cigarettes`, `−${minutesText(cigs * MIN_LIFE_PER_CIGARETTE)} of life`, smokingHarm("cigarette", cigs).points[1]],
    std > 0 && ["🥃", `${std.toFixed(1)} standard drinks`, alcoholHarm(std).headline, alcoholHarm(std, profile?.goal).points[2]],
    short && ["😴", `Slept ${sleep} h of ${sleepGoal} h`, short.headline, short.points[0]],
  ].filter((x): x is string[] => !!x);
  return (
    <>
      <Section title="Water & steps today" footer="Water counts every drink except soft drinks. Steps come from the iPhone Health import.">
        <Card className="px-4 pb-4 [&>div]:mt-0 [&>div]:border-t-0">
          <WaterSteps
            water={day.drink.filter((d) => d.type !== "soft_drink").reduce((n, d) => n + d.quantityMl, 0)}
            waterGoal={profile?.waterGoalMl ?? 2500}
            steps={day.health.steps ?? null}
            stepGoal={profile?.stepGoal ?? 8000}
            avgWater={week?.summary.averages.waterMl ?? null}
            avgSteps={week?.summary.averages.steps ?? null}
          />
        </Card>
      </Section>

      <Section title={`${name}'s nutrition today`}>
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
            <div className="mt-4 space-y-1 border-t border-sep/50 pt-3">
              {day.food.map((f) => (
                <div key={f.id} className="flex justify-between gap-3 text-[14px]">
                  <span className="truncate">
                    <span className="text-ink2">{f.meal[0].toUpperCase() + f.meal.slice(1)} ·</span> {f.name}
                  </span>
                  <span className="num shrink-0 text-ink2">
                    {Math.round(f.calories)} kcal · {Math.round(f.protein)} g P
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </Section>
      <Section title="Harm today">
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
          <Card className="p-4 text-[15px] text-good-ink">✓ No smoking, no alcohol{sleep != null ? " and enough sleep" : ""} logged today.</Card>
        )}
      </Section>
    </>
  );
}
