"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Exercise, type FoodItem, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { shiftDay, shortDay, timeAgo, today } from "@/lib/date";
import { Button, Card, Chips, cx, Empty, ErrorText, Field, LargeTitle, List, Row, Section, Segmented, Sheet, Spinner, TextInput, useToast } from "@/components/ui";

type Tab = "overview" | "users" | "invites" | "lists";

export default function AdminPage() {
  const { user } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("overview");

  useEffect(() => {
    if (user && user.role !== "ADMIN") router.replace("/");
  }, [user, router]);
  if (user?.role !== "ADMIN") return null;

  return (
    <div>
      <LargeTitle title="Admin" subtitle="Manage everyone" />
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
  const [s, setS] = useState<Stats | null>(null);
  useEffect(() => {
    api<Stats>("/admin/stats").then(setS);
  }, []);
  if (!s) return <div className="flex justify-center py-20"><Spinner /></div>;
  const tiles: [string, number, string][] = [
    ["👥 Members", s.users, `${s.activeUsers} active · ${s.admins} admin`],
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

type AdminUser = User & { shareWithAdmin: boolean; lastLogDate: string | null };

function Users() {
  const router = useRouter();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "inactive" | "disabled">("all");

  useEffect(() => {
    api<{ users: AdminUser[] }>("/admin/users").then((r) => setUsers(r.users));
  }, []);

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
        <TextInput placeholder="🔍  Search name or email" value={q} onChange={(e) => setQ(e.target.value)} />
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
                icon={
                  <span className={cx("flex h-10 w-10 items-center justify-center rounded-full text-[17px] font-semibold", u.active ? "bg-accent/15 text-accent" : "bg-fill text-ink2")}>
                    {u.name.slice(0, 1).toUpperCase()}
                  </span>
                }
                label={
                  <span className={cx(!u.active && "text-ink2 line-through")}>
                    {u.name}
                    {u.role === "ADMIN" && <span className="ml-2 rounded bg-fill px-1.5 py-0.5 text-[11px] font-semibold text-ink2">ADMIN</span>}
                  </span>
                }
                detail={`Last log: ${u.lastLogDate ? (u.lastLogDate === today() ? "today" : shortDay(u.lastLogDate)) : "never"} · Sync: ${timeAgo(u.lastSyncAt)}`}
                chevron
                onClick={() => router.push(`/admin/users/${u.id}`)}
              />
            ))}
          </List>
        )}
      </Section>
    </>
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
  const items: (FoodItem | Exercise)[] = (kind === "foods" ? foods : exercises).filter((x) => !s || x.name.toLowerCase().includes(s));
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
              onClick={() => { setError(""); setEditing({ ...x }); }}
            />
          ))}
        </List>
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
