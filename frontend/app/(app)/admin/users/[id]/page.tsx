"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api, type Profile, type Summary, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { shortDay, timeAgo, today } from "@/lib/date";
import { InsightsView } from "@/components/InsightsView";
import { Button, Card, ErrorText, Field, List, Row, Section, Segmented, Sheet, Spinner, Toggle, useToast } from "@/components/ui";

interface Detail {
  user: User & { lastLogDate: string | null };
  profile: Profile | null;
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
          <InsightsView fetchSummary={fetchSummary} />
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
                <Row label="Goals" detail={`${p.calorieGoal} kcal · ${p.stepGoal.toLocaleString("en-IN")} steps · ${p.waterGoalMl} ml · ${p.sleepGoalHours} h sleep`} />
              </List>
            </Section>
          )}

          <Section title="Manage">
            <List>
              <Row label={<span className="text-accent">Edit name / email</span>} onClick={() => setEdit(true)} />
              <Row
                label="Admin access"
                right={<Toggle checked={u.role === "ADMIN"} onChange={(v) => (isMe ? toast("You can't change your own role", "error") : patch({ role: v ? "ADMIN" : "USER" }, v ? "Now an admin" : "Admin removed"))} />}
              />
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
