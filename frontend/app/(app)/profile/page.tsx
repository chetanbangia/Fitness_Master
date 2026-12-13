"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type Profile } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { timeAgo } from "@/lib/date";
import { bmiBand, bmiOf, healthyWeightRange } from "@/lib/meta";
import { Button, ErrorText, Field, IconBadge, LargeTitle, List, Row, Section, Segmented, Sheet, TextInput, Toggle, useToast } from "@/components/ui";

type Form = Record<"name" | "age" | "heightCm" | "weightKg" | "calorieGoal" | "stepGoal" | "waterGoalMl" | "sleepGoalHours" | "moveGoalKcal", string> & {
  gender: Profile["gender"];
};

const str = (v: number | null | undefined) => (v == null ? "" : String(v));

export default function ProfilePage() {
  const { user, profile, refresh, logout } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  useEffect(() => {
    if (!profile || !user) return;
    setForm({
      name: user.name,
      gender: profile.gender,
      age: str(profile.age),
      heightCm: str(profile.heightCm),
      weightKg: str(profile.weightKg),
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
          gender: form.gender,
          age: n(form.age),
          heightCm: n(form.heightCm),
          weightKg: n(form.weightKg),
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

      <Section title="About you" footer={bmi && healthy ? `BMI ${bmi.toFixed(1)}: ${bmiBand(bmi).label.toLowerCase()} (Asian adult cut-offs). Healthy weight for your height: ${healthy[0]}–${healthy[1]} kg.` : "Weight is used to estimate calories burned."}>
        <List>
          <Field label="Name" value={form.name} onChange={set("name")} />
          <Field label="Age" inputMode="numeric" placeholder="–" value={form.age} onChange={set("age")} suffix="yrs" />
          <div className="flex min-h-[48px] items-center gap-3 px-4">
            <span className="w-28 shrink-0 text-[17px]">Gender</span>
            <Segmented
              className="flex-1"
              value={form.gender ?? ""}
              onChange={(v) => setForm({ ...form, gender: (v || null) as Profile["gender"] })}
              options={[
                { value: "male", label: "Male" },
                { value: "female", label: "Female" },
                { value: "other", label: "Other" },
              ]}
            />
          </div>
          <Field label="Height" inputMode="decimal" placeholder="–" value={form.heightCm} onChange={set("heightCm")} suffix="cm" />
          <Field label="Weight" inputMode="decimal" placeholder="–" value={form.weightKg} onChange={set("weightKg")} suffix="kg" />
        </List>
      </Section>

      <Section title="Daily goals">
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
