"use client";

import { useEffect, useState } from "react";
import { api, type ActivityLevel, type Goal, type Profile, type Targets, type User } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { BMI_BANDS, bmiBand, bmiOf, healthyWeightRange } from "@/lib/meta";
import { Button, cx, ErrorText, Segmented, TextInput } from "./ui";
import { ACTIVITY_META, GOAL_META, planExplainer, TargetsGrid } from "./Targets";

const TONE = {
  good: { bg: "bg-good", ink: "text-good-ink", icon: "✓" },
  warn: { bg: "bg-warn", ink: "text-warn-ink", icon: "!" },
  crit: { bg: "bg-crit", ink: "text-crit-ink", icon: "!" },
} as const;

const skipKey = (userId: string) => `ht_onboarding_skipped:${userId}`;

/**
 * Body details and goal are asked for on the first login, and confirmed again after every login
 * (prefilled, so it's one tap when nothing changed). "Skip" only lasts for this visit.
 */
export function needsOnboarding(user: User, p: Profile | null) {
  if (!p || sessionStorage.getItem(skipKey(user.id))) return false;
  if (p.age == null || p.gender == null || p.heightCm == null || p.weightKg == null || p.goal == null) return true;
  if (!p.detailsConfirmedAt) return true;
  return !!user.lastLoginAt && new Date(user.lastLoginAt) > new Date(p.detailsConfirmedAt);
}

type Step = "body" | "goal" | "result";

/**
 * Setup in three steps: body details → goal and activity → BMI and daily targets.
 * Used full-screen after login, and from Profile to change details or goal.
 */
export function Onboarding({ onDone, fromProfile }: { onDone: () => void; fromProfile?: boolean }) {
  const { user, profile, refresh } = useAuth();
  const returning = !!(profile?.age && profile.heightCm && profile.weightKg && profile.gender);
  const [step, setStep] = useState<Step>("body");
  const [gender, setGender] = useState<Profile["gender"]>(profile?.gender ?? null);
  const [age, setAge] = useState(profile?.age?.toString() ?? "");
  const [unit, setUnit] = useState<"cm" | "ft">("cm");
  const [cm, setCm] = useState(profile?.heightCm?.toString() ?? "");
  const [ft, setFt] = useState("");
  const [inch, setInch] = useState("");
  const [weight, setWeight] = useState(profile?.weightKg?.toString() ?? "");
  const [goal, setGoal] = useState<Goal | null>(profile?.goal ?? null);
  const [activity, setActivity] = useState<ActivityLevel>(profile?.activityLevel ?? "light");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<{ heightCm: number; weightKg: number; targets: Targets | null } | null>(null);

  // Clear an old error as soon as they start fixing things
  useEffect(() => setError(""), [gender, age, unit, cm, ft, inch, weight, goal, activity]);

  const heightCm = unit === "cm" ? Number(cm) : Math.round((Number(ft) * 12 + Number(inch || 0)) * 2.54);
  const w = Number(weight.replace(",", "."));

  const next = (e: React.FormEvent) => {
    e.preventDefault();
    const a = Number(age);
    if (!gender) return setError("Please choose your gender.");
    if (!Number.isInteger(a) || a < 10 || a > 120) return setError("Please enter your age in years (10–120).");
    if (!(heightCm >= 100 && heightCm <= 250)) return setError("Please enter a height between 100 and 250 cm (3′3″–8′2″).");
    if (!(w >= 25 && w <= 300)) return setError("Please enter a weight between 25 and 300 kg.");
    setStep("goal");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal) return setError("Please pick your goal.");
    setBusy(true);
    try {
      const r = await api<{ targets: Targets | null }>("/me/profile", {
        method: "PATCH",
        body: { gender, age: Number(age), heightCm, weightKg: w, goal, activityLevel: activity, confirm: true },
      });
      setSaved({ heightCm, weightKg: w, targets: r.targets });
      setStep("result");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    await refresh();
    onDone();
  };

  const skip = () => {
    if (user) sessionStorage.setItem(skipKey(user.id), "1");
    onDone();
  };

  return (
    <main className="pt-safe pb-safe mx-auto flex min-h-dvh max-w-md flex-col px-6">
      {step === "result" && saved ? (
        <Result {...saved} onContinue={finish} cta={fromProfile ? "Done" : "Start tracking"} />
      ) : step === "goal" ? (
        <form onSubmit={submit} className="animate-rise flex flex-1 flex-col py-8">
          <StepDots step={2} />
          <h1 className="mt-3 text-[32px] font-bold leading-tight tracking-tight">What&apos;s your goal?</h1>
          <p className="mt-2 text-[16px] text-ink2">Your protein and other targets depend on it.</p>

          <div className="mt-6 space-y-2.5" role="radiogroup" aria-label="Goal">
            {(Object.keys(GOAL_META) as Goal[]).map((g) => {
              const m = GOAL_META[g];
              const on = goal === g;
              return (
                <button
                  key={g}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setGoal(g)}
                  className={cx(
                    "surface pressable flex w-full items-center gap-3.5 rounded-[20px] p-4 text-left transition-shadow",
                    on && "ring-2 ring-accent",
                  )}
                >
                  <span className="text-[30px]" aria-hidden>{m.emoji}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-semibold">{m.label}</span>
                    <span className="block text-[14px] text-ink2">{m.detail}</span>
                  </span>
                  <span className={cx("flex h-6 w-6 items-center justify-center rounded-full border-2 text-[13px] font-bold text-white", on ? "border-accent bg-accent" : "border-ink2/30")}>
                    {on && "✓"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-7">
            <Label text="How active are you?">
              <Segmented
                value={activity}
                onChange={setActivity}
                options={(Object.keys(ACTIVITY_META) as ActivityLevel[]).map((a) => ({ value: a, label: ACTIVITY_META[a].label }))}
              />
            </Label>
            <p className="mt-2 px-1 text-[14px] text-ink2">{ACTIVITY_META[activity].detail}</p>
          </div>

          <div className="mt-6">
            <ErrorText>{error}</ErrorText>
          </div>

          <div className="mt-auto space-y-2 pt-8">
            <Button type="submit" loading={busy} className="w-full">
              Show my BMI & daily targets
            </Button>
            <Button type="button" variant="plain" className="w-full" onClick={() => setStep("body")}>
              ← Back
            </Button>
          </div>
        </form>
      ) : (
        <form onSubmit={next} className="animate-rise flex flex-1 flex-col py-8">
          <StepDots step={1} />
          <p className="mt-3 text-[15px] font-medium uppercase tracking-wide text-ink2">
            {returning && !fromProfile ? `Welcome back, ${user?.name.split(" ")[0]} 👋` : `Hi ${user?.name.split(" ")[0]} 👋`}
          </p>
          <h1 className="mt-1 text-[32px] font-bold leading-tight tracking-tight">
            {returning ? "Still the same?" : "Let\u2019s set you up"}
          </h1>
          <p className="mt-2 text-[16px] text-ink2">
            {returning
              ? "Check your details. Update your weight if it changed, then tap Next."
              : "These details let Vitals work out your BMI, how many calories you burn and your protein target."}
          </p>

          <div className="mt-7 space-y-5">
            <Label text="Gender">
              <Segmented
                value={gender ?? ""}
                onChange={(v) => setGender((v || null) as Profile["gender"])}
                options={[
                  { value: "male", label: "Male" },
                  { value: "female", label: "Female" },
                  { value: "other", label: "Other" },
                ]}
              />
            </Label>

            <Label text="Age">
              <Unit suffix="years">
                <TextInput inputMode="numeric" placeholder="e.g. 28" value={age} onChange={(e) => setAge(e.target.value.replace(/\D/g, ""))} />
              </Unit>
            </Label>

            <Label
              text="Height"
              right={
                <Segmented
                  className="w-32"
                  value={unit}
                  onChange={setUnit}
                  options={[
                    { value: "cm", label: "cm" },
                    { value: "ft", label: "ft/in" },
                  ]}
                />
              }
            >
              {unit === "cm" ? (
                <Unit suffix="cm">
                  <TextInput inputMode="decimal" placeholder="e.g. 172" value={cm} onChange={(e) => setCm(e.target.value)} />
                </Unit>
              ) : (
                <div className="flex gap-2">
                  <Unit suffix="ft">
                    <TextInput inputMode="numeric" placeholder="5" value={ft} onChange={(e) => setFt(e.target.value.replace(/\D/g, ""))} />
                  </Unit>
                  <Unit suffix="in">
                    <TextInput inputMode="numeric" placeholder="8" value={inch} onChange={(e) => setInch(e.target.value.replace(/\D/g, ""))} />
                  </Unit>
                </div>
              )}
            </Label>

            <Label text="Weight">
              <Unit suffix="kg">
                <TextInput inputMode="decimal" placeholder="e.g. 72" value={weight} onChange={(e) => setWeight(e.target.value)} />
              </Unit>
            </Label>
          </div>

          <div className="mt-6">
            <ErrorText>{error}</ErrorText>
          </div>

          <div className="mt-auto space-y-2 pt-8">
            <Button type="submit" className="w-full">
              Next
            </Button>
            <Button type="button" variant="plain" className="w-full" onClick={fromProfile ? onDone : skip}>
              {fromProfile ? "Cancel" : "Skip for now"}
            </Button>
          </div>
        </form>
      )}
    </main>
  );
}

function StepDots({ step }: { step: 1 | 2 }) {
  return (
    <div className="flex items-center gap-1.5" aria-label={`Step ${step} of 2`}>
      {[1, 2].map((i) => (
        <span key={i} className={cx("h-1.5 rounded-full transition-all", i === step ? "w-6 bg-accent" : "w-1.5 bg-ink2/30")} />
      ))}
    </div>
  );
}

function Label({ text, right, children }: { text: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between px-1">
        <span className="text-[13px] font-medium uppercase tracking-wide text-ink2">{text}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

function Unit({ suffix, children }: { suffix: string; children: React.ReactNode }) {
  return (
    <div className="relative flex-1">
      {children}
      <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-[17px] text-ink2">{suffix}</span>
    </div>
  );
}

const SCALE_MIN = 15;
const SCALE_MAX = 35;

function Result({ heightCm, weightKg, targets, onContinue, cta }: { heightCm: number; weightKg: number; targets: Targets | null; onContinue: () => void; cta: string }) {
  const bmi = bmiOf(weightKg, heightCm)!;
  const band = bmiBand(bmi);
  const tone = TONE[band.tone];
  const [lo, hi] = healthyWeightRange(heightCm);
  const pos = (v: number) => ((Math.min(Math.max(v, SCALE_MIN), SCALE_MAX) - SCALE_MIN) / (SCALE_MAX - SCALE_MIN)) * 100;

  const advice =
    band.label === "Healthy"
      ? "You're in the healthy range for your height. Keep it up!"
      : band.label === "Underweight"
        ? `A healthy weight for your height is ${lo}–${hi} kg. Aim to gain slowly with enough protein and strength training.`
        : `A healthy weight for your height is ${lo}–${hi} kg. Losing even ${Math.max(2, Math.round(weightKg * 0.05))} kg (5%) brings real health benefits.`;

  return (
    <div className="flex flex-1 flex-col py-8">
      <p className="animate-rise text-[15px] font-medium uppercase tracking-wide text-ink2">Your result</p>
      <h1 className="mt-1 text-[32px] font-bold leading-tight tracking-tight">Body Mass Index</h1>

      <div className="mt-6 rounded-3xl bg-card p-6 text-center">
        <div className="text-[64px] font-bold leading-none tabular-nums">{bmi.toFixed(1)}</div>
        <div className={cx("mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[15px] font-semibold", tone.ink)}>
          <span className={cx("flex h-5 w-5 items-center justify-center rounded-full text-[12px] text-white", tone.bg)}>{tone.icon}</span>
          {band.label}
        </div>

        {/* Scale: each band is labelled, so colour is never the only cue */}
        <div className="relative mt-8">
          <div className="flex h-3 gap-0.5 overflow-hidden rounded-full">
            {BMI_BANDS.map((b, i) => {
              const from = i === 0 ? SCALE_MIN : BMI_BANDS[i - 1].max;
              const to = Math.min(b.max, SCALE_MAX);
              return <div key={b.label} className={cx(TONE[b.tone].bg, "opacity-80")} style={{ width: `${pos(to) - pos(from)}%` }} />;
            })}
          </div>
          <div className="absolute -top-2 h-7 w-1.5 -translate-x-1/2 rounded-full bg-ink ring-2 ring-card" style={{ left: `${pos(bmi)}%` }} />
          <div className="relative mt-2 h-4 text-[11px] text-ink2">
            {[18.5, 23, 27.5].map((v) => (
              <span key={v} className="absolute -translate-x-1/2 tabular-nums" style={{ left: `${pos(v)}%` }}>
                {v}
              </span>
            ))}
          </div>
          <div className="mt-1 flex text-[11px] font-medium text-ink2">
            {BMI_BANDS.map((b, i) => {
              const from = i === 0 ? SCALE_MIN : BMI_BANDS[i - 1].max;
              return (
                <span key={b.label} className="text-center" style={{ width: `${pos(Math.min(b.max, SCALE_MAX)) - pos(from)}%` }}>
                  {b.short}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <div className="rounded-2xl bg-card p-4">
          <div className="text-[13px] text-ink2">Your weight</div>
          <div className="mt-1 text-[22px] font-bold tabular-nums">{weightKg} kg</div>
        </div>
        <div className="rounded-2xl bg-card p-4">
          <div className="text-[13px] text-ink2">Healthy range</div>
          <div className="mt-1 text-[22px] font-bold tabular-nums">
            {lo}–{hi} kg
          </div>
        </div>
      </div>

      <p className="mt-4 px-1 text-[15px] leading-snug text-ink2">{advice}</p>
      {targets && (
        <>
          <h2 className="mt-8 text-[24px] font-bold tracking-tight">
            Your daily targets <span className="text-[17px] font-semibold text-ink2">· {GOAL_META[targets.goal].emoji} {GOAL_META[targets.goal].label}</span>
          </h2>
          <p className="mt-1 mb-3 text-[15px] leading-snug text-ink2">{planExplainer(targets)}</p>
          <TargetsGrid t={targets} />
          <p className="mt-3 px-1 text-[13px] leading-snug text-ink2">
            {targets.goal === "muscle"
              ? `Split the ${targets.proteinG} g of protein over 3–4 meals (about ${Math.round(targets.proteinG / 4)} g each) and train with weights 3–5 times a week.`
              : targets.goal === "lose"
                ? "High protein keeps you full and protects your muscle while you lose fat."
                : "Spread protein across meals; dal, paneer, curd, eggs, chicken and soya all count."}{" "}
            The Nutrition tab tracks what you eat against these.
          </p>
        </>
      )}

      <p className="mt-3 px-1 text-[12px] text-ink2">
        Uses the WHO cut-offs for Asian adults (healthy 18.5–22.9). BMI doesn&apos;t tell muscle from fat, so it&apos;s a rough guide, not a diagnosis.
      </p>

      <div className="mt-auto pt-8">
        <Button className="w-full" onClick={onContinue}>
          {cta}
        </Button>
      </div>
    </div>
  );
}
