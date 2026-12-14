"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Exercise, type FoodItem, type Goal, type Targets, type User } from "@/lib/api";
import { GOAL_META, MACRO_COLORS, MacroBar, WaterSteps } from "@/components/Targets";
import { KCAL_PER_STD_DRINK, MIN_LIFE_PER_CIGARETTE, minutesText } from "@/lib/harms";
import { useAuth } from "@/lib/auth";
import { shiftDay, shortDay, timeAgo, today } from "@/lib/date";
import { Button, Card, Chips, cx, Empty, ErrorText, Field, LargeTitle, List, Row, Section, Segmented, Sheet, Spinner, TextInput, useToast } from "@/components/ui";
import { scoreStatus } from "@/components/charts";

type Tab = "overview" | "users" | "invites" | "lists";

export default function AdminPage() {
  const { logout } = useAuth();
  const [tab, setTab] = useState<Tab>("overview");

  return (
    <div>
      <div className="flex items-start justify-between">
        <LargeTitle title="Admin" subtitle="Dashboard" />
        <button onClick={() => logout()} className="pressable mt-5 mr-4 shrink-0 rounded-full bg-fill px-3.5 py-1.5 text-[15px] font-semibold text-crit-ink">
          Log out
        </button>
      </div>
      <div className="px-4 pb-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "overview", label: "Overview" },
            { value: "users", label: "Users" },
            { value: "invites", label: "Invites" },
            { value: "lists", label: "Lists" },
          ]}
        />
      </div>
      {tab === "overview" && <Overview onUsers={() => setTab("users")} />}
      {tab === "users" && <Users />}
      {tab === "invites" && <Invites />}
      {tab === "lists" && <Lists />}
    </div>
  );
}

// ---------- Overview ----------

interface Stats {
  users: number;
  activeUsers: number;
  admins: number;
  openInvites: number;
  foods: number;
  exercises: number;
  loggedToday: number;
  loggedThisWeek: number;
  syncingIphone: number;
  entriesThisWeek: number;
}

function Overview({ onUsers }: { onUsers: () => void }) {
  const router = useRouter();
  const [s, setS] = useState<Stats | null>(null);
  const [members, setMembers] = useState<AdminUser[] | null>(null);
  useEffect(() => {
    api<Stats>(`/admin/stats?today=${today()}`).then(setS);
    api<{ users: AdminUser[] }>(`/admin/users?today=${today()}`).then((r) => setMembers(r.users.filter((u) => u.active)));
  }, []);
  if (!s) return <div className="flex justify-center py-20"><Spinner /></div>;
  const tiles: [string, number, string][] = [
    ["👥 Members", s.users, `${s.activeUsers} active`],
    ["📝 Logged today", s.loggedToday, `of ${s.activeUsers} members`],
    ["📅 Active this week", s.loggedThisWeek, "logged in last 7 days"],
    ["📱 iPhone syncing", s.syncingIphone, "synced in last 7 days"],
    ["🧾 Entries this week", s.entriesThisWeek, "all members"],
    ["🎟️ Open invites", s.openInvites, "not used yet"],
  ];
  return (
    <>
      <Section>
        <div className="grid grid-cols-2 gap-2.5">
          {tiles.map(([label, value, sub]) => (
            <Card key={label} className="p-3.5">
              <div className="text-[13px] text-ink2">{label}</div>
              <div className="mt-1 text-[28px] font-bold tabular-nums leading-tight">{value}</div>
              <div className="text-[12px] text-ink2">{sub}</div>
            </Card>
          ))}
        </div>
      </Section>
      <Section title="This week" footer="Average health score over the last 7 days. Tap someone to see their details.">
        {!members ? (
          <Card className="flex justify-center py-6"><Spinner /></Card>
        ) : (
          <List>
            {[...members]
              .sort((a, b) => (b.week?.score ?? -1) - (a.week?.score ?? -1))
              .map((u) => (
                <Row
                  key={u.id}
                  icon={<Avatar user={u} />}
                  label={u.name}
                  detail={
                    !u.week
                      ? "Keeps their data private"
                      : `Logged ${u.week.daysLogged}/7 days · Today ${u.week.todayScore ?? "–"}`
                  }
                  right={u.week ? <WeekScore week={u.week} /> : <span className="text-[15px] text-ink2">🔒</span>}
                  onClick={() => router.push(`/admin/users/${u.id}`)}
                />
              ))}
          </List>
        )}
      </Section>
      {members && members.some((u) => u.week) && (
        <Section title="Today & this week" footer="Nutrition is today's food against each person's targets. Habits are totals for the last 7 days.">
          <div className="space-y-2.5">
            {members
              .filter((u) => u.week)
              .map((u) => (
                <MemberCard key={u.id} u={u} onOpen={() => router.push(`/admin/users/${u.id}`)} />
              ))}
          </div>
        </Section>
      )}

      <Section title="Master lists">
        <List>
          <Row label="Foods" value={s.foods} />
          <Row label="Exercises" value={s.exercises} />
        </List>
      </Section>
      <Section>
        <Button variant="secondary" className="w-full" onClick={onUsers}>
          Manage users
        </Button>
      </Section>
    </>
  );
}

// ---------- Users ----------

interface Week {
  score: number | null;
  previousScore: number | null;
  daysLogged: number;
  todayScore: number | null;
  today: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
    waterMl: number;
    steps: number | null;
    exerciseMin: number;
    caloriesBurned: number;
    sleepHours: number | null;
    mood: number | null;
    stress: number | null;
    weightKg: number | null;
  } | null;
  exerciseMinWeek: number;
  activeDays: number;
  waterGoalMl: number;
  stepGoal: number;
  avgWaterMl: number | null;
  avgSteps: number | null;
  cigarettes: number;
  tarMg: number;
  standardDrinks: number;
  shortSleepNights: number;
  sleepDebtHours: number;
}
type AdminUser = User & { shareWithAdmin: boolean; goal: Goal | null; targets: Targets | null; lastLogDate: string | null; week: Week | null };

function Avatar({ user }: { user: User }) {
  if (user.avatarUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" className={cx("h-10 w-10 shrink-0 rounded-full object-cover", !user.active && "opacity-40")} />;
  }
  return (
    <span className={cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[17px] font-semibold", user.active ? "bg-accent/15 text-accent" : "bg-fill text-ink2")}>
      {user.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** 7-day score with status icon + label (never colour alone) and change vs the week before. */
function WeekScore({ week }: { week: Week }) {
  const st = scoreStatus(week.score);
  const delta = week.score != null && week.previousScore != null ? week.score - week.previousScore : null;
  if (week.score == null) return <span className="shrink-0 text-[13px] text-ink2">No logs yet</span>;
  return (
    <div className="shrink-0 text-right">
      <div className="text-[20px] font-bold tabular-nums leading-none">{week.score ?? "–"}</div>
      <div className={cx("mt-1 text-[12px] font-medium", st.ink)}>
        {st.icon} {st.label}
        {delta != null && delta !== 0 && <span className="ml-1 text-ink2">{delta > 0 ? `+${delta}` : delta}</span>}
      </div>
    </div>
  );
}

/** One member at a glance: goal, today's protein and calories, and the week's harmful habits. */
function MemberCard({ u, onOpen }: { u: AdminUser; onOpen: () => void }) {
  const w = u.week!;
  const t = u.targets;
  const habits: [string, string, string, boolean][] = [
    ["🚬", w.cigarettes ? `${w.cigarettes} cigarettes` : "No smoking", w.cigarettes ? `−${minutesText(w.cigarettes * MIN_LIFE_PER_CIGARETTE)} · ${(w.tarMg / 1000).toFixed(1)} g tar` : "✓", w.cigarettes > 0],
    ["🥃", w.standardDrinks ? `${w.standardDrinks} std drinks` : "No alcohol", w.standardDrinks ? `+${Math.round(w.standardDrinks * KCAL_PER_STD_DRINK)} empty kcal` : "✓", w.standardDrinks > 0],
    ["😴", w.shortSleepNights ? `${w.shortSleepNights} short ${w.shortSleepNights === 1 ? "night" : "nights"}` : "Sleep on track", w.shortSleepNights ? `${w.sleepDebtHours} h sleep debt` : "✓", w.shortSleepNights > 0],
  ];
  return (
    <Card className="p-4" onClick={onOpen}>
      <div className="flex items-center gap-3">
        <Avatar user={u} />
        <div className="min-w-0 flex-1">
          <div className="text-[17px] font-semibold">{u.name}</div>
          <div className="text-[13px] text-ink2">
            {u.goal ? `${GOAL_META[u.goal].emoji} ${GOAL_META[u.goal].label}` : "No goal set yet"}
            {t && ` · BMI ${t.bmi}`}
          </div>
        </div>
        <span className="text-[20px] text-ink2">›</span>
      </div>
      {t ? (
        <div className="mt-3.5 grid grid-cols-2 gap-4">
          <MacroBar label="Protein" eaten={w.today?.protein ?? 0} target={t.proteinG} color={MACRO_COLORS.protein} />
          <MacroBar label="Calories" eaten={w.today?.calories ?? 0} target={t.calories} unit="kcal" color={MACRO_COLORS.calories} />
        </div>
      ) : (
        <p className="mt-3 text-[14px] text-ink2">Targets appear once they enter their height, weight, age and goal.</p>
      )}
      <div className="mt-3.5 grid grid-cols-4 gap-1.5 border-t border-sep/50 pt-3 text-center">
        {[
          ["Workout", w.today?.exerciseMin ? `${w.today.exerciseMin} min` : "–", `${w.exerciseMinWeek} min / wk`],
          ["Burned", w.today?.caloriesBurned ? `${w.today.caloriesBurned}` : "–", "kcal active"],
          ["Sleep", w.today?.sleepHours != null ? `${w.today.sleepHours} h` : "–", w.today?.mood ? `mood ${["😫", "😕", "😐", "🙂", "😄"][w.today.mood - 1]}` : "mood –"],
          ["Weight", w.today?.weightKg != null ? `${w.today.weightKg}` : "–", "kg"],
        ].map(([l, v, sub]) => (
          <div key={l} className="rounded-[14px] bg-fill/70 px-1 py-2">
            <div className="num text-[15px] font-bold leading-tight">{v}</div>
            <div className="text-[11px] font-medium text-ink2">{l}</div>
            <div className="text-[10px] text-ink2">{sub}</div>
          </div>
        ))}
      </div>
      <WaterSteps water={w.today?.waterMl ?? 0} waterGoal={w.waterGoalMl} steps={w.today?.steps ?? null} stepGoal={w.stepGoal} avgWater={w.avgWaterMl} avgSteps={w.avgSteps} />
      <div className="mt-3.5 space-y-1.5 border-t border-sep/50 pt-3">
        {habits.map(([emoji, label, harm, bad]) => (
          <div key={emoji} className="flex items-center justify-between gap-2 text-[14px]">
            <span>
              <span aria-hidden>{emoji}</span> {label}
            </span>
            <span className={cx("num font-semibold", bad ? "text-crit-ink" : "text-good-ink")}>{harm}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Users() {
  const router = useRouter();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "inactive" | "disabled">("all");
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => api<{ users: AdminUser[] }>(`/admin/users?today=${today()}`).then((r) => setUsers(r.users)), []);
  useEffect(() => {
    load();
  }, [load]);

  if (!users) return <div className="flex justify-center py-20"><Spinner /></div>;

  const weekAgo = shiftDay(today(), -7);
  const shown = users.filter((u) => {
    const s = q.trim().toLowerCase();
    if (s && !u.name.toLowerCase().includes(s) && !u.email.toLowerCase().includes(s)) return false;
    if (filter === "active") return u.active && !!u.lastLogDate && u.lastLogDate >= weekAgo;
    if (filter === "inactive") return u.active && (!u.lastLogDate || u.lastLogDate < weekAgo);
    if (filter === "disabled") return !u.active;
    return true;
  });

  return (
    <>
      <div className="space-y-3 px-4 pb-4">
        <div className="flex gap-2">
          <TextInput placeholder="🔍  Search name or email" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button className="shrink-0" onClick={() => setAdding(true)}>
            + Add
          </Button>
        </div>
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: `All (${users.length})` },
            { value: "active", label: "Active this week" },
            { value: "inactive", label: "Inactive" },
            { value: "disabled", label: "Disabled" },
          ]}
        />
      </div>
      <Section>
        {shown.length === 0 ? (
          <Empty emoji="🔍" title="No users found" />
        ) : (
          <List>
            {shown.map((u) => (
              <Row
                key={u.id}
                icon={<Avatar user={u} />}
                label={
                  <span className={cx(!u.active && "text-ink2 line-through")}>
                    {u.name}
                  </span>
                }
                detail={`Last log: ${u.lastLogDate ? (u.lastLogDate === today() ? "today" : shortDay(u.lastLogDate)) : "never"} · Sync: ${timeAgo(u.lastSyncAt)}`}
                right={u.week ? <WeekScore week={u.week} /> : undefined}
                onClick={() => router.push(`/admin/users/${u.id}`)}
              />
            ))}
          </List>
        )}
      </Section>
      <AddPersonSheet open={adding} onClose={() => setAdding(false)} onAdded={load} />
    </>
  );
}

function AddPersonSheet({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [method, setMethod] = useState<"google" | "password">("google");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const email = form.email.trim().toLowerCase();
      await api("/admin/users", {
        body: { name: form.name, email, password: method === "password" ? form.password : undefined },
      });
      onAdded();
      onClose();
      setForm({ name: "", email: "", password: "" });
      const how =
        method === "google"
          ? `Tap “Continue with Google” and pick ${email}.`
          : `Log in with ${email} and the password I gave you, then change it in Profile.`;
      const text = `You're added to Vitals 💪\n${location.origin}/login\n${how}`;
      if (navigator.share) {
        await navigator.share({ text }).catch(() => {});
      } else {
        await navigator.clipboard?.writeText(text).catch(() => {});
        toast("Added. Message copied, paste it in WhatsApp");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title="Add Person">
      <List>
        <Field label="Name" placeholder="Rahul" value={form.name} onChange={set("name")} />
        <Field label="Email" type="email" inputMode="email" autoCapitalize="none" placeholder="name@gmail.com" value={form.email} onChange={set("email")} />
      </List>
      <p className="mt-5 mb-2 px-1 text-[13px] font-medium uppercase tracking-wide text-ink2">How they sign in</p>
      <Segmented
        value={method}
        onChange={setMethod}
        options={[
          { value: "google", label: "Google" },
          { value: "password", label: "Password" },
        ]}
      />
      {method === "password" ? (
        <div className="mt-3">
          <List>
            <Field label="Password" type="text" autoCapitalize="none" autoComplete="off" placeholder="8+ characters" value={form.password} onChange={set("password")} />
          </List>
          <p className="mt-2 px-1 text-[13px] text-ink2">They can change it later in Profile.</p>
        </div>
      ) : (
        <p className="mt-2 px-1 text-[13px] text-ink2">They tap “Continue with Google” with this Gmail. No password needed.</p>
      )}
      <ErrorText>{error}</ErrorText>
      <Button
        className="mt-5 w-full"
        loading={busy}
        disabled={!form.name.trim() || !form.email.includes("@") || (method === "password" && form.password.length < 8)}
        onClick={submit}
      >
        Add & share
      </Button>
    </Sheet>
  );
}

// ---------- Invites ----------

interface Invite {
  code: string;
  note: string | null;
  usedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  usedBy: { name: string; email: string } | null;
}

function Invites() {
  const toast = useToast();
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [expires, setExpires] = useState<number>(7);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api<{ invites: Invite[] }>("/admin/invites").then((r) => setInvites(r.invites)), []);
  useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    setBusy(true);
    try {
      const r = await api<{ invite: Invite }>("/admin/invites", { body: { note: note || undefined, expiresInDays: expires || undefined } });
      setOpen(false);
      setNote("");
      await load();
      share(r.invite.code);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const share = async (code: string) => {
    const url = `${location.origin}/register`;
    const text = `Join me on Vitals to track your health 💪\nInvite code: ${code}\n${url}`;
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch {
        /* cancelled */
      }
    }
    await navigator.clipboard?.writeText(text).catch(() => {});
    toast("Invite copied, paste it in WhatsApp");
  };

  const revoke = async (code: string) => {
    if (!confirm(`Delete invite ${code}?`)) return;
    await api(`/admin/invites/${code}`, { method: "DELETE" });
    load();
  };

  if (!invites) return <div className="flex justify-center py-20"><Spinner /></div>;
  const openInv = invites.filter((i) => !i.usedBy);
  const used = invites.filter((i) => i.usedBy);

  return (
    <>
      <Section>
        <Button className="w-full" onClick={() => setOpen(true)}>
          + New invite
        </Button>
      </Section>
      <Section title="Open invites" footer="Tap an invite to share it again. Each code works once.">
        {openInv.length === 0 ? (
          <Card><Empty emoji="🎟️" title="No open invites" text="Create one to invite a friend." /></Card>
        ) : (
          <List>
            {openInv.map((i) => {
              const expired = i.expiresAt && new Date(i.expiresAt) < new Date();
              return (
                <Row
                  key={i.code}
                  label={<span className="font-mono tracking-widest">{i.code}</span>}
                  detail={`${i.note ? i.note + " · " : ""}${expired ? "Expired" : i.expiresAt ? `Expires ${shortDay(i.expiresAt.slice(0, 10))}` : "No expiry"}`}
                  right={
                    <button onClick={(e) => { e.stopPropagation(); revoke(i.code); }} className="px-2 text-[15px] text-crit-ink">
                      Delete
                    </button>
                  }
                  onClick={() => share(i.code)}
                />
              );
            })}
          </List>
        )}
      </Section>
      {used.length > 0 && (
        <Section title="Used">
          <List>
            {used.map((i) => (
              <Row key={i.code} label={<span className="font-mono tracking-widest text-ink2">{i.code}</span>} detail={`${i.usedBy!.name} · joined ${timeAgo(i.usedAt)}`} />
            ))}
          </List>
        </Section>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="New Invite">
        <List>
          <Field label="For" placeholder="e.g. Rahul (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        </List>
        <p className="mt-5 mb-2 px-1 text-[13px] font-medium uppercase tracking-wide text-ink2">Expires in</p>
        <Segmented
          value={expires}
          onChange={setExpires}
          options={[
            { value: 1, label: "1 day" },
            { value: 7, label: "7 days" },
            { value: 30, label: "30 days" },
            { value: 0, label: "Never" },
          ]}
        />
        <Button className="mt-5 w-full" loading={busy} onClick={create}>
          Create & share
        </Button>
      </Sheet>
    </>
  );
}

// ---------- Master lists ----------

type Editing = { id?: number; [k: string]: string | number | null | undefined };

function Lists() {
  const toast = useToast();
  const [kind, setKind] = useState<"foods" | "exercises">("foods");
  const [foods, setFoods] = useState<FoodItem[] | null>(null);
  const [exercises, setExercises] = useState<Exercise[] | null>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [f, e] = await Promise.all([api<{ foods: FoodItem[] }>("/catalog/foods"), api<{ exercises: Exercise[] }>("/catalog/exercises")]);
    setFoods(f.foods);
    setExercises(e.exercises);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    if (!editing) return;
    setBusy(true);
    setError("");
    const body =
      kind === "foods"
        ? { name: editing.name, unit: editing.unit, calories: Number(editing.calories), protein: Number(editing.protein ?? 0), carbs: Number(editing.carbs ?? 0), fat: Number(editing.fat ?? 0), category: editing.category || null }
        : { name: editing.name, met: Number(editing.met), category: editing.category };
    try {
      await api(`/catalog/${kind}${editing.id ? `/${editing.id}` : ""}`, { method: editing.id ? "PATCH" : "POST", body });
      setEditing(null);
      toast("Saved");
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!editing?.id || !confirm(`Delete "${editing.name}"? Past logs keep their values.`)) return;
    await api(`/catalog/${kind}/${editing.id}`, { method: "DELETE" });
    setEditing(null);
    load();
  };

  if (!foods || !exercises) return <div className="flex justify-center py-20"><Spinner /></div>;
  const s = q.trim().toLowerCase();
  const matches: (FoodItem | Exercise)[] = (kind === "foods" ? foods : exercises).filter((x) => !s || x.name.toLowerCase().includes(s));
  // The exercise library has 900+ entries: show the first 150 and let search narrow it down
  const items = matches.slice(0, 150);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) => setEditing({ ...editing!, [k]: e.target.value });

  return (
    <>
      <div className="space-y-3 px-4 pb-4">
        <Chips
          value={kind}
          onChange={(k) => { setKind(k); setQ(""); }}
          options={[
            { value: "foods", label: `🍽️ Foods (${foods.length})` },
            { value: "exercises", label: `🏋️ Exercises (${exercises.length})` },
          ]}
        />
        <div className="flex gap-2">
          <TextInput placeholder="🔍  Search" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button className="shrink-0" onClick={() => { setError(""); setEditing({}); }}>
            Add
          </Button>
        </div>
      </div>
      <Section>
        <List>
          {items.map((x) => (
            <Row
              key={x.id}
              label={x.name}
              detail={"unit" in x ? `${x.unit} · ${x.calories} kcal · P ${x.protein} g` : `${x.category} · MET ${x.met}`}
              chevron
              onClick={() => { setError(""); setEditing("unit" in x ? { id: x.id, name: x.name, unit: x.unit, calories: x.calories, protein: x.protein, carbs: x.carbs, fat: x.fat, category: x.category } : { id: x.id, name: x.name, met: x.met, category: x.category }); }}
            />
          ))}
        </List>
        {matches.length > items.length && <p className="px-1 pt-2.5 text-[13px] text-ink2">Showing 150 of {matches.length}. Search to find the rest.</p>}
      </Section>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Edit" : kind === "foods" ? "New Food" : "New Exercise"}>
        {editing && (
          <>
            <List>
              <Field label="Name" value={editing.name ?? ""} onChange={set("name")} />
              {kind === "foods" ? (
                <>
                  <Field label="Unit" placeholder="1 bowl (150 g)" value={editing.unit ?? ""} onChange={set("unit")} />
                  <Field label="Calories" suffix="kcal" inputMode="decimal" value={String(editing.calories ?? "")} onChange={set("calories")} />
                  <Field label="Protein" suffix="g" inputMode="decimal" value={String(editing.protein ?? "")} onChange={set("protein")} />
                  <Field label="Carbs" suffix="g" inputMode="decimal" value={String(editing.carbs ?? "")} onChange={set("carbs")} />
                  <Field label="Fat" suffix="g" inputMode="decimal" value={String(editing.fat ?? "")} onChange={set("fat")} />
                  <Field label="Category" placeholder="optional" value={editing.category ?? ""} onChange={set("category")} />
                </>
              ) : (
                <>
                  <Field label="MET value" inputMode="decimal" placeholder="e.g. 5" value={String(editing.met ?? "")} onChange={set("met")} />
                  <Field label="Category" placeholder="Cardio / Strength…" value={editing.category ?? ""} onChange={set("category")} />
                </>
              )}
            </List>
            {kind === "exercises" && <p className="mt-2 px-1 text-[13px] text-ink2">MET = energy cost vs resting. Walking ≈ 3.5, weights ≈ 5, running ≈ 9.</p>}
            <div className="mt-3"><ErrorText>{error}</ErrorText></div>
            <Button className="mt-4 w-full" loading={busy} onClick={save}>
              Save
            </Button>
            {editing.id && (
              <Button variant="danger" className="mt-2 w-full" onClick={remove}>
                Delete
              </Button>
            )}
          </>
        )}
      </Sheet>
    </>
  );
}
