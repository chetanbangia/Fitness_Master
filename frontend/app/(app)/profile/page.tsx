"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/date";
import { bmiBand, bmiOf, healthyWeightRange } from "@/lib/meta";
import { Button, ErrorText, Field, IconBadge, LargeTitle, List, Row, Section, Sheet, TextInput, Toggle, useToast } from "@/components/ui";
import { ACTIVITY_META, GOAL_META } from "@/components/Targets";

type Form = Record<"name" | "calorieGoal" | "stepGoal" | "waterGoalMl" | "sleepGoalHours" | "moveGoalKcal", string>;

const str = (v: number | null | undefined) => (v == null ? "" : String(v));

export default function ProfilePage() {
  const { user, profile, targets, refresh, logout } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  useEffect(() => {
    if (!profile || !user) return;
    setForm({
      name: user.name,
      calorieGoal: str(profile.calorieGoal),
      stepGoal: str(profile.stepGoal),
      waterGoalMl: str(profile.waterGoalMl),
      sleepGoalHours: str(profile.sleepGoalHours),
      moveGoalKcal: str(profile.moveGoalKcal),
    });
  }, [profile, user]);

  if (!form || !profile || !user) return null;

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const n = (s: string) => (s.trim() === "" ? null : Number(s));

  const save = async () => {
    setSaving(true);
    try {
      await api("/me/profile", {
        method: "PATCH",
        body: {
          name: form.name,
          calorieGoal: n(form.calorieGoal) ?? undefined,
          stepGoal: n(form.stepGoal) ?? undefined,
          waterGoalMl: n(form.waterGoalMl) ?? undefined,
          sleepGoalHours: n(form.sleepGoalHours) ?? undefined,
          moveGoalKcal: n(form.moveGoalKcal) ?? undefined,
        },
      });
      await refresh();
      toast("Profile saved");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  const setShare = async (v: boolean) => {
    try {
      await api("/me/profile", { method: "PATCH", body: { shareWithAdmin: v } });
      await refresh();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  };

  const bmi = bmiOf(profile.weightKg, profile.heightCm);
  const healthy = profile.heightCm ? healthyWeightRange(profile.heightCm) : null;

  return (
    <div>
      <LargeTitle title="Profile" />

      <Section>
        <List>
          <Row
            icon={
              user.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={user.avatarUrl} alt="" referrerPolicy="no-referrer" className="h-14 w-14 rounded-full object-cover" />
              ) : (
                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#34c759] to-[#007aff] text-[22px] font-semibold text-white">
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
              )
            }
            label={<span className="text-[20px] font-semibold">{user.name}</span>}
            detail={`${user.email}${user.role === "ADMIN" ? " · Admin" : ""}`}
          />
        </List>
      </Section>

      <Section
        title="Body & goal"
        footer={
          bmi && healthy
            ? `BMI ${bmi.toFixed(1)}: ${bmiBand(bmi).label.toLowerCase()} (Asian adult cut-offs). Healthy weight for your height: ${healthy[0]}–${healthy[1]} kg.`
            : "Used for your BMI, calories burned and protein target."
        }
      >
        <List>
          <Row
            icon={<IconBadge emoji={profile.goal ? GOAL_META[profile.goal].emoji : "🎯"} color="#ff9f0a33" />}
            label={profile.goal ? GOAL_META[profile.goal].label : "Set your goal"}
            detail={
              profile.weightKg && profile.heightCm
                ? [
                    profile.age && `${profile.age} yrs`,
                    `${profile.heightCm} cm`,
                    `${profile.weightKg} kg`,
                    profile.activityLevel && `${ACTIVITY_META[profile.activityLevel].label.toLowerCase()} activity`,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : "Add your height, weight and age"
            }
            chevron
            onClick={() => router.push("/setup")}
          />
          {targets && (
            <Row
              icon={<IconBadge emoji="🥗" color="#30d15833" />}
              label="Daily targets"
              detail={`${targets.calories.toLocaleString("en-IN")} kcal · protein ${targets.proteinG} g · carbs ${targets.carbsG} g · fat ${targets.fatG} g`}
              chevron
              onClick={() => router.push("/nutrition")}
            />
          )}
        </List>
      </Section>

      <Section title="Name">
        <List>
          <Field label="Name" value={form.name} onChange={set("name")} />
        </List>
      </Section>

      <Section title="Daily goals" footer="Calories are set from your goal. Change them here if you want a different number; protein stays the same and carbs and fat adjust.">
        <List>
          <Field label="Calories" inputMode="numeric" value={form.calorieGoal} onChange={set("calorieGoal")} suffix="kcal" />
          <Field label="Steps" inputMode="numeric" value={form.stepGoal} onChange={set("stepGoal")} />
          <Field label="Water" inputMode="numeric" value={form.waterGoalMl} onChange={set("waterGoalMl")} suffix="ml" />
          <Field label="Sleep" inputMode="decimal" value={form.sleepGoalHours} onChange={set("sleepGoalHours")} suffix="h" />
          <Field label="Move" inputMode="numeric" value={form.moveGoalKcal} onChange={set("moveGoalKcal")} suffix="kcal" />
        </List>
        <Button className="mt-3 w-full" loading={saving} onClick={save}>
          Save
        </Button>
      </Section>

      <Section title="iPhone Fitness" footer="Steps, distance, Move calories and workouts from your iPhone's Fitness app.">
        <List>
          <Row
            icon={<IconBadge emoji="❤️" color="#ff375f33" />}
            label={user.lastSyncAt ? "iPhone Health data" : "Add iPhone Health data"}
            detail={user.lastSyncAt ? `Updated ${timeAgo(user.lastSyncAt).toLowerCase()} · tap to import newer data` : "Import from the Health app in about a minute"}
            chevron
            onClick={() => router.push("/connect")}
          />
        </List>
      </Section>

      <Section title="Privacy" footer="When on, the admin can see your scores and logs to help you. Turn off to keep them private.">
        <List>
          <Row label="Share my data with admin" right={<Toggle checked={profile.shareWithAdmin} onChange={setShare} />} />
        </List>
      </Section>

      <Section
        title="Sign-in"
        footer={
          user.hasGoogle
            ? "You can log in with Google or with your email and password."
            : `Tip: ${user.email.endsWith("@gmail.com") ? "you" : "if this is a Google account, you"} can also tap “Continue with Google” on the login screen. It links automatically.`
        }
      >
        <List>
          <Row icon={<IconBadge emoji="🔵" color="#0a84ff33" />} label="Google" value={user.hasGoogle ? "Linked" : "Not linked yet"} />
          <Row icon={<IconBadge emoji="🔒" color="#8e8e9333" />} label="Password" value={user.hasPassword ? "Set" : "Not set"} />
          <Row label={<span className="text-accent">{user.hasPassword ? "Change password" : "Set a password"}</span>} onClick={() => setPwOpen(true)} />
        </List>
      </Section>

      <Section>
        <List>
          <Row label="Log out" danger onClick={() => logout()} />
        </List>
      </Section>

      <PasswordSheet open={pwOpen} hasPassword={user.hasPassword} onClose={() => setPwOpen(false)} onDone={refresh} />
    </div>
  );
}

function PasswordSheet({ open, hasPassword, onClose, onDone }: { open: boolean; hasPassword: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await api("/me/password", { body: { currentPassword: hasPassword ? cur : undefined, newPassword: next } });
      toast(hasPassword ? "Password changed" : "Password set");
      onDone();
      setCur("");
      setNext("");
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title={hasPassword ? "Change Password" : "Set a Password"}>
      <div className="space-y-3">
        {hasPassword && (
          <TextInput type="password" placeholder="Current password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} />
        )}
        <TextInput type="password" placeholder="New password (8+ characters)" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
        <ErrorText>{error}</ErrorText>
        <Button className="w-full" loading={busy} disabled={(hasPassword && !cur) || next.length < 8} onClick={submit}>
          {hasPassword ? "Change Password" : "Set Password"}
        </Button>
      </div>
    </Sheet>
  );
}
