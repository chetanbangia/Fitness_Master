"use client";

import { useEffect, useMemo, useState } from "react";
import { api, type Exercise, type ExerciseDetail, type LiftHistory, type UserExercise } from "@/lib/api";
import { MUSCLES } from "@/lib/muscles";
import {
  AREAS,
  areaOf,
  CATEGORY_EMOJI,
  CATEGORY_ORDER,
  doseText,
  EQUIPMENT_LABEL,
  exerciseImage,
  isRepBased,
  isStretch,
  isWeighted,
  muscleGroup,
} from "@/lib/workout";
import { Chips, cx, ErrorText, Field, List, Row, Segmented, Stepper, TextInput, useToast } from "./ui";
import { Label, SaveButton } from "./FoodLookup";

type FormProps = { save: (path: string, body: object, method?: string) => Promise<void>; busy: boolean; error: string };

/** A row in the picker: a library exercise or one of the member's own. */
type Item = Exercise & { userExerciseId?: string };

const MINE = "My exercises";
const PAGE = 40;
const STRETCH_KINDS = ["Static stretch", "Dynamic warm-up", "Foam rolling", "With a partner"];
const EQUIPMENT_FILTER = ["dumbbell", "barbell", "machine", "cable", "kettlebells", "bands", "e-z curl bar", "body only"];

// The library rarely changes: keep it for the session
let libraryCache: Exercise[] | null = null;
const detailCache = new Map<number, ExerciseDetail>();

/** Estimated one-rep max (Epley), same formula as the strength forecast. */
const e1rm = (w: number, reps: number) => (reps <= 1 ? w : w * (1 + reps / 30));
const LEVEL: Record<string, string> = { beginner: "Beginner", intermediate: "Intermediate", expert: "Advanced" };

/** Ranks a search match: whole name start > word start > anywhere; muscle and equipment count too. */
function score(e: Item, words: string[]) {
  const name = e.name.toLowerCase();
  const extra = `${e.muscle ?? ""} ${(e.secondary ?? []).join(" ")} ${e.equipment ?? ""} ${e.kind ?? ""} ${e.category}`.toLowerCase();
  let s = 0;
  for (const w of words) {
    if (name.startsWith(w)) s += 6;
    else if (new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(name)) s += 4;
    else if (name.includes(w)) s += 2;
    else if (extra.includes(w)) s += 1;
    else return 0;
  }
  return s;
}

export function ExerciseForm({ save, busy, error }: FormProps) {
  const [list, setList] = useState<Exercise[]>(libraryCache ?? []);
  const [mine, setMine] = useState<UserExercise[]>([]);
  const [lifts, setLifts] = useState<LiftHistory[]>([]);
  const [loadErr, setLoadErr] = useState("");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("Weights");
  const [area, setArea] = useState("All");
  const [equip, setEquip] = useState("Any");
  const [kind, setKind] = useState("All");
  const [limit, setLimit] = useState(PAGE);
  const [picked, setPicked] = useState<Item | null>(null);
  const [custom, setCustom] = useState(false);

  useEffect(() => {
    if (!libraryCache)
      api<{ exercises: Exercise[] }>("/catalog/exercises")
        .then((r) => {
          libraryCache = r.exercises;
          setList(r.exercises);
        })
        .catch((e) => setLoadErr((e as Error).message));
    api<{ exercises: UserExercise[] }>("/me/exercises").then((r) => setMine(r.exercises)).catch(() => {});
    api<{ lifts: LiftHistory[] }>("/me/exercises/lifts").then((r) => setLifts(r.lifts)).catch(() => {});
  }, []);

  const mineItems: Item[] = useMemo(
    () => mine.map((e) => ({ id: -1, name: e.name, met: e.met, category: e.category, muscle: e.muscle, userExerciseId: e.id })),
    [mine],
  );
  const cats = useMemo(() => {
    const present = new Set(list.map((e) => e.category));
    const rank = (c: string) => (CATEGORY_ORDER.includes(c) ? CATEGORY_ORDER.indexOf(c) : CATEGORY_ORDER.length);
    return [...(mine.length ? [MINE] : []), ...[...present].sort((a, b) => rank(a) - rank(b))];
  }, [list, mine.length]);

  const lastLift = (name: string) => lifts.find((l) => l.name === name);

  // Search covers everything; otherwise browse one category with its filters
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const inCat = cat === MINE ? mineItems : list.filter((e) => e.category === cat);
  const areaCounts = new Map<string, number>();
  for (const e of inCat) {
    const a = areaOf(e.muscle);
    if (a) areaCounts.set(a, (areaCounts.get(a) ?? 0) + 1);
  }
  const showAreas = !words.length && areaCounts.size > 1;
  const showEquip = !words.length && cat === "Weights";
  const showKinds = !words.length && cat === "Stretching";

  const lifted = new Set(lifts.map((l) => l.name));
  const results: Item[] = words.length
    ? [...mineItems, ...list]
        .map((e) => [e, score(e, words)] as const)
        .filter(([, s]) => s > 0)
        .sort((a, b) => b[1] - a[1] || a[0].name.length - b[0].name.length)
        .map(([e]) => e)
    : inCat
      .filter((e) => !showAreas || area === "All" || areaOf(e.muscle) === area)
      .filter((e) => !showEquip || equip === "Any" || e.equipment === equip)
      .filter((e) => !showKinds || kind === "All" || e.kind === kind)
        // Exercises already lifted first, then the everyday list and classic stretches, then A-Z
        .sort(
          (a, b) =>
            Number(lifted.has(b.name)) - Number(lifted.has(a.name)) ||
            Number(b.source === "vitals") - Number(a.source === "vitals") ||
            a.name.localeCompare(b.name),
        );

  useEffect(() => setLimit(PAGE), [q, cat, area, equip, kind]);

  if (custom)
    return (
      <CustomExercise
        onBack={() => setCustom(false)}
        onSaved={(e) => {
          setMine([...mine.filter((x) => x.id !== e.id), e]);
          setCustom(false);
          setPicked({ id: -1, name: e.name, met: e.met, category: e.category, muscle: e.muscle, userExerciseId: e.id });
        }}
      />
    );

  if (picked) return <ExerciseLogger item={picked} lift={lastLift(picked.name)} onBack={() => setPicked(null)} save={save} busy={busy} error={error} />;

  const pickCat = (c: string) => {
    setCat(c);
    setArea("All");
    setEquip("Any");
    setKind("All");
  };

  return (
    <div>
      <TextInput
        type="search"
        placeholder={`🔍  Search ${list.length ? `${Math.floor(list.length / 50) * 50}+ ` : ""}exercises & stretches`}
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {!words.length && (
        <div className="mt-3">
          <Chips value={cat} onChange={pickCat} options={cats.map((c) => ({ value: c, label: `${c === MINE ? "⭐" : CATEGORY_EMOJI[c] ?? "•"} ${c}` }))} />
        </div>
      )}
      {showAreas && (
        <SmallChips
          value={area}
          onChange={setArea}
          options={["All", ...AREAS.filter((a) => areaCounts.has(a))].map((a) => ({ value: a, label: a === "All" ? "All body" : a }))}
        />
      )}
      {showEquip && (
        <SmallChips
          value={equip}
          onChange={setEquip}
          options={[{ value: "Any", label: "Any equipment" }, ...EQUIPMENT_FILTER.map((e) => ({ value: e, label: EQUIPMENT_LABEL[e] ?? e }))]}
        />
      )}
      {showKinds && <SmallChips value={kind} onChange={setKind} options={["All", ...STRETCH_KINDS].map((k) => ({ value: k, label: k === "All" ? "All types" : k }))} />}

      <p className="mt-3 px-1 pb-2 text-[13px] text-ink2">
        {!list.length && !loadErr
          ? "Loading the exercise library…"
          : `${results.length} ${results.length === 1 ? "exercise" : "exercises"}${words.length ? ` for “${q.trim()}”` : ""}`}
      </p>
      <ErrorText>{loadErr}</ErrorText>
      <List>
        {results.slice(0, limit).map((e) => (
          <Row
            key={e.userExerciseId ?? e.id}
            icon={<Thumb item={e} />}
            label={e.name}
            detail={rowDetail(e, lastLift(e.name))}
            chevron
            onClick={() => setPicked(e)}
          />
        ))}
        {results.length > limit && (
          <Row label={<span className="text-accent">Show {Math.min(PAGE, results.length - limit)} more</span>} onClick={() => setLimit(limit + PAGE)} />
        )}
        <Row label={<span className="text-accent">+ Add your own exercise</span>} onClick={() => setCustom(true)} />
      </List>
      {list.length > 0 && (
        <p className="px-1 pt-3 text-[12px] leading-snug text-ink2">
          Exercise pictures and steps: free-exercise-db (public domain). Calories use the 2024 Compendium of Physical Activities.
        </p>
      )}
    </div>
  );
}

function rowDetail(e: Item, lift?: LiftHistory) {
  const parts = [
    e.muscle,
    isStretch(e.category) ? doseText({ holdSec: e.holdSec ?? null, reps: e.reps ?? null, perSide: e.perSide ?? false }) : e.equipment ? EQUIPMENT_LABEL[e.equipment] : null,
    lift ? `last ${lift.last.weightKg} kg × ${lift.last.reps}` : null,
  ];
  return parts.filter(Boolean).join(" · ") || undefined;
}

function Thumb({ item, size = 48 }: { item: Item; size?: number }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size };
  if (item.image && !broken)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={exerciseImage(item.image)} alt="" loading="lazy" onError={() => setBroken(true)} style={style} className="shrink-0 rounded-[12px] bg-white object-cover" />
    );
  return (
    <span style={style} className="flex shrink-0 items-center justify-center rounded-[12px] bg-fill text-[22px]" aria-hidden>
      {item.userExerciseId ? "⭐" : CATEGORY_EMOJI[item.category] ?? "🏅"}
    </span>
  );
}

function SmallChips({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <div className="no-scrollbar -mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4">
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            "pressable shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors",
            o.value === value ? "bg-accent text-white" : "bg-fill/80 text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Start and end positions, alternating, so the movement reads like a short animation. */
function Demo({ images, name }: { images: string[]; name: string }) {
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    if (images.length < 2 || !playing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setFrame((f) => (f + 1) % images.length), 1100);
    return () => clearInterval(t);
  }, [images.length, playing]);
  return (
    <button
      type="button"
      onClick={() => setPlaying(!playing)}
      className="relative block w-full overflow-hidden rounded-[22px] bg-white"
      aria-label={playing ? "Pause the demonstration" : "Play the demonstration"}
    >
      {images.map((src, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={exerciseImage(src)}
          alt={i === 0 ? `${name}: start position` : `${name}: end position`}
          className={cx("aspect-[4/3] w-full object-contain transition-opacity duration-300", i === frame ? "opacity-100" : "absolute inset-0 opacity-0")}
        />
      ))}
      {images.length > 1 && (
        <span className="absolute bottom-2.5 left-2.5 rounded-full bg-black/55 px-2.5 py-1 text-[12px] font-semibold text-white">
          {playing ? "❚❚" : "▶"} {frame === 0 ? "Start" : "End"}
        </span>
      )}
    </button>
  );
}

function Badge({ children, tone = "fill" }: { children: React.ReactNode; tone?: "fill" | "accent" }) {
  return (
    <span className={cx("rounded-full px-2.5 py-1 text-[12px] font-semibold", tone === "accent" ? "bg-accent/15 text-accent" : "bg-fill text-ink2")}>
      {children}
    </span>
  );
}

function ExerciseLogger({ item, lift, onBack, save, busy, error }: FormProps & { item: Item; lift?: LiftHistory; onBack: () => void }) {
  const [detail, setDetail] = useState<ExerciseDetail | null>(item.id > 0 ? detailCache.get(item.id) ?? null : null);
  const [allSteps, setAllSteps] = useState(false);
  const weighted = isWeighted(item.category);
  const repBased = isRepBased(item.category);
  // Stretches, plus yoga flows counted in rounds (Sun Salutation)
  const stretch = isStretch(item.category) || !!item.kind;
  const rounds = item.category === "Yoga & Pilates" && !!item.reps;
  const timed = stretch && !item.reps; // held stretches and foam rolling
  const secPerRep = rounds ? 60 : 3;
  const sides = item.perSide ? 2 : 1;

  const [weight, setWeight] = useState(lift ? String(lift.last.weightKg) : "");
  const [reps, setReps] = useState(lift?.last.reps ?? item.reps ?? (repBased ? 12 : 8));
  const [sets, setSets] = useState(rounds ? 1 : stretch ? 2 : 3);
  const [hold, setHold] = useState(item.holdSec ?? 30);
  // A stretch's time follows the holds (plus a little to switch sides); anything else starts at 45 min
  const stretchMin = Math.max(1, Math.round((sets * sides * (timed ? hold : reps * secPerRep) + sets * 15) / 60));
  const [duration, setDuration] = useState(stretch ? stretchMin : repBased ? 15 : 45);
  const [touched, setTouched] = useState(false);
  const [intensity, setIntensity] = useState<"low" | "moderate" | "high">(stretch ? "low" : "moderate");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (item.id <= 0 || detailCache.has(item.id)) return;
    api<{ exercise: ExerciseDetail }>(`/catalog/exercises/${item.id}`)
      .then((r) => {
        detailCache.set(item.id, r.exercise);
        setDetail(r.exercise);
      })
      .catch(() => {});
  }, [item.id]);
  useEffect(() => {
    if (stretch && !touched) setDuration(stretchMin);
  }, [stretch, touched, stretchMin]);

  const w = Number(weight);
  const steps = detail?.instructions ?? [];
  const secondary = detail?.secondary ?? item.secondary ?? [];
  const equipment = detail?.equipment ?? item.equipment;
  const level = detail?.level ?? item.level;
  const kind = detail?.kind ?? item.kind;
  const dose = stretch ? doseText({ holdSec: item.holdSec ?? null, reps: item.reps ?? null, perSide: item.perSide ?? false }) : null;

  return (
    <div>
      <button type="button" className="mb-3 px-1 text-[15px] text-accent" onClick={onBack}>
        ← All exercises
      </button>
      {detail && detail.images.length > 0 ? (
        <Demo images={detail.images} name={item.name} />
      ) : (
        <div className="flex aspect-[5/2] items-center justify-center rounded-[22px] bg-fill/70 text-[64px]" aria-hidden>
          {item.userExerciseId ? "⭐" : CATEGORY_EMOJI[item.category] ?? "🏅"}
        </div>
      )}

      <h3 className="mt-4 px-1 text-[22px] font-bold leading-tight">{item.name}</h3>
      <div className="mt-2 flex flex-wrap gap-1.5 px-1">
        {item.muscle && <Badge tone="accent">🎯 {item.muscle}</Badge>}
        {secondary
          .filter((g) => g !== muscleGroup(item.muscle))
          .map((g) => (
            <Badge key={g}>+ {g}</Badge>
          ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5 px-1">
        {kind && <Badge>{kind}</Badge>}
        {dose && <Badge>⏱ {dose}</Badge>}
        {equipment && <Badge>{EQUIPMENT_LABEL[equipment] ?? equipment}</Badge>}
        {level && <Badge>{LEVEL[level] ?? level}</Badge>}
      </div>

      {steps.length > 0 && (
        <>
          <Label>How to do it</Label>
          <ol className="surface space-y-2.5 rounded-[18px] p-4 text-[15px] leading-snug">
            {(allSteps ? steps : steps.slice(0, 3)).map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="num flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[13px] font-bold text-accent">{i + 1}</span>
                <span>{s}</span>
              </li>
            ))}
            {steps.length > 3 && (
              <li>
                <button type="button" className="text-[15px] font-semibold text-accent" onClick={() => setAllSteps(!allSteps)}>
                  {allSteps ? "Show fewer steps" : `Show all ${steps.length} steps`}
                </button>
              </li>
            )}
          </ol>
        </>
      )}

      {weighted && (
        <>
          <Label>Heaviest set today</Label>
          <div className="surface rounded-[18px] p-4">
            <List>
              <Field label="Weight lifted" suffix="kg" inputMode="decimal" placeholder="e.g. 40" value={weight} onChange={(e) => setWeight(e.target.value)} />
            </List>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <MiniStepper label="Reps" value={reps} onChange={setReps} min={1} max={50} />
              <MiniStepper label="Sets" value={sets} onChange={setSets} min={1} max={15} />
            </div>
            <p className="mt-3 text-center text-[13px] text-ink2">
              {w > 0 && <>≈ {Math.round(e1rm(w, reps))} kg one-rep max · </>}
              {lift ? `Last: ${lift.last.weightKg} kg × ${lift.last.reps} · Best: ${lift.best.weightKg} kg × ${lift.best.reps}` : "First time: the strength forecast starts from this"}
            </p>
          </div>
        </>
      )}

      {repBased && (
        <>
          <Label>Reps & sets</Label>
          <div className="surface grid grid-cols-2 gap-3 rounded-[18px] p-4">
            <MiniStepper label="Reps per set" value={reps} onChange={setReps} min={1} max={100} />
            <MiniStepper label="Sets" value={sets} onChange={setSets} min={1} max={15} />
          </div>
        </>
      )}

      {stretch && (
        <>
          <Label>{timed ? "Holds" : rounds ? "Rounds" : "Reps"}</Label>
          <div className="surface rounded-[18px] p-4">
            <div className={cx("grid gap-3", rounds ? "grid-cols-1" : "grid-cols-2")}>
              {timed ? (
                <MiniStepper label="Seconds per hold" value={hold} onChange={setHold} step={5} min={5} max={300} />
              ) : (
                <MiniStepper label={rounds ? "Rounds (≈ 1 min each)" : "Reps"} value={reps} onChange={setReps} min={1} max={rounds ? 108 : 50} />
              )}
              {!rounds && <MiniStepper label={item.perSide ? "Sets (each side)" : "Sets"} value={sets} onChange={setSets} min={1} max={10} />}
            </div>
            <p className="mt-3 text-center text-[13px] text-ink2">
              {timed
                ? "Ease in, breathe slowly and hold without bouncing. A mild pull, never pain."
                : rounds
                  ? "Move with the breath; slow rounds stretch more than fast ones."
                  : "Move smoothly through a comfortable range; go a bit further each rep."}
            </p>
          </div>
        </>
      )}

      <Label>Duration</Label>
      <div className="surface rounded-[18px] p-5">
        <Stepper
          value={duration}
          onChange={(v) => {
            setTouched(true);
            setDuration(v);
          }}
          step={stretch ? 1 : 5}
          min={1}
          max={300}
          format={(v) => `${v} min`}
        />
        {!stretch && (
          <div className="mt-4 grid grid-cols-5 gap-2">
            {[15, 30, 45, 60, 90].map((v) => (
              <button
                type="button"
                key={v}
                onClick={() => setDuration(v)}
                className={cx("pressable rounded-xl py-2 text-[15px] font-medium", duration === v ? "bg-accent text-white" : "bg-fill")}
              >
                {v}
              </button>
            ))}
          </div>
        )}
      </div>
      {!stretch && (
        <>
          <Label>Intensity</Label>
          <Segmented
            value={intensity}
            onChange={setIntensity}
            options={[
              { value: "low", label: "Easy" },
              { value: "moderate", label: "Moderate" },
              { value: "high", label: "Hard" },
            ]}
          />
        </>
      )}
      <div className="mt-4">
        <TextInput placeholder="Notes (form, how it felt…)" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <ErrorText>{error}</ErrorText>
      <SaveButton
        busy={busy}
        onClick={() =>
          save("/logs/exercise", {
            exerciseId: item.id > 0 ? item.id : undefined,
            userExerciseId: item.userExerciseId,
            durationMin: duration,
            intensity,
            notes: notes || undefined,
            ...(weighted && w > 0 ? { weightKg: w, reps, sets } : {}),
            ...(repBased ? { reps, sets } : {}),
            ...(stretch ? (timed ? { holdSec: hold, sets } : { reps, sets }) : {}),
          })
        }
      />
    </div>
  );
}

function MiniStepper({ label, value, onChange, step = 1, min, max }: { label: string; value: number; onChange: (v: number) => void; step?: number; min: number; max: number }) {
  return (
    <div>
      <p className="mb-1 text-center text-[13px] text-ink2">{label}</p>
      <Stepper value={value} onChange={onChange} step={step} min={min} max={max} format={(v) => `${v}`} />
    </div>
  );
}

const CUSTOM_TYPES = ["Weights", "Bodyweight", "Stretching", "Cardio", "Yoga & Pilates", "Sports", "Outdoor"];

/** The member's own exercise, with exactly which muscle it targets. */
function CustomExercise({ onBack, onSaved }: { onBack: () => void; onSaved: (e: UserExercise) => void }) {
  const toast = useToast();
  const [ex, setEx] = useState({ name: "", category: "Weights", muscle: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const needsMuscle = ["Weights", "Bodyweight", "Stretching"].includes(ex.category);
  return (
    <div>
      <p className="px-1 pb-3 text-[15px] text-ink2">
        Add your own exercise. For weights, bodyweight moves and stretches, pick exactly which muscle it targets, so it can be tracked properly.
      </p>
      <List>
        <Field label="Exercise" placeholder="e.g. Bayesian cable curl" value={ex.name} onChange={(e) => setEx({ ...ex, name: e.target.value })} />
      </List>
      <Label>Type</Label>
      <Chips value={ex.category} onChange={(c) => setEx({ ...ex, category: c })} options={CUSTOM_TYPES.map((c) => ({ value: c, label: `${CATEGORY_EMOJI[c]} ${c}` }))} />
      {needsMuscle && (
        <>
          <Label>Target muscle</Label>
          <MusclePicker value={ex.muscle} onChange={(m) => setEx({ ...ex, muscle: m })} />
        </>
      )}
      <button type="button" className="mt-3 px-1 text-[15px] text-accent" onClick={onBack}>
        ← Back to the list
      </button>
      <ErrorText>{err}</ErrorText>
      <SaveButton
        busy={busy}
        disabled={!ex.name.trim() || (needsMuscle && !ex.muscle)}
        onClick={async () => {
          setBusy(true);
          setErr("");
          try {
            const r = await api<{ exercise: UserExercise }>("/me/exercises", {
              method: "POST",
              // Other types still need a muscle value: "Full body"
              body: { name: ex.name.trim(), category: ex.category, muscle: ex.muscle || "Full body · Compound (several muscles)" },
            });
            toast("Saved to My exercises");
            onSaved(r.exercise);
          } catch (e) {
            setErr((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Save exercise
      </SaveButton>
    </div>
  );
}

/** Pick the muscle group, then the exact head or part (e.g. Biceps → Long head). */
function MusclePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [group, setGroup] = useState(value ? value.split(" · ")[0] : "");
  const g = MUSCLES.find((m) => m.group === group);
  return (
    <div>
      <Chips value={group} onChange={setGroup} options={MUSCLES.map((m) => ({ value: m.group, label: m.group }))} />
      {g && (
        <div className="mt-3">
          <List>
            {g.parts.map((p) => {
              const v = `${g.group} · ${p}`;
              return <Row key={v} label={p} value={value === v ? <span className="text-accent">✓</span> : undefined} onClick={() => onChange(v)} />;
            })}
          </List>
        </div>
      )}
      {!g && <p className="mt-2 px-1 text-[13px] text-ink2">Pick a muscle group first.</p>}
    </div>
  );
}
