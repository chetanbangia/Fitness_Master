"use client";

import { useEffect, useMemo, useState } from "react";
import { api, type Exercise, type ExerciseDetail, type ExerciseLog, type ExerciseSet, type LiftHistory, type UserExercise } from "@/lib/api";
import { shortDay } from "@/lib/date";
import { MUSCLES } from "@/lib/muscles";
import {
  AREAS,
  areaOf,
  CATEGORY_EMOJI,
  CATEGORY_ORDER,
  doseText,
  durationText,
  secText,
  EQUIPMENT_LABEL,
  exerciseImage,
  isSetBased,
  isStretch,
  isWeighted,
  muscleGroup,
  setsText,
} from "@/lib/workout";
import { Button, Chips, cx, ErrorText, Field, List, Row, Segmented, Stepper, TextInput, useToast } from "./ui";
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

/** The Workout sheet: pick an exercise and log it, or (editEntry) change or delete a logged one. */
export function ExerciseForm({ save, busy, error, editEntry, gym }: FormProps & { editEntry?: ExerciseLog | null; gym?: React.ReactNode }) {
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

  if (editEntry) {
    const lib = list.find((e) => e.id === editEntry.exerciseId);
    const item: Item = lib
      ? { ...lib }
      : {
          id: editEntry.exerciseId ?? -1,
          name: editEntry.name,
          met: 0,
          // Older entries without a category: sets mean a gym exercise, otherwise timed
          category: editEntry.category ?? (editEntry.setList.length ? "Weights" : "Cardio"),
          muscle: editEntry.muscle,
          userExerciseId: editEntry.userExerciseId ?? undefined,
        };
    return <ExerciseLogger key={editEntry.id} item={item} entry={editEntry} save={save} busy={busy} error={error} />;
  }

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
      {gym}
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
    lift?.lastSets.length ? `last: ${setsText({ setList: lift.lastSets.map((x, i) => ({ ...x, position: i + 1 })) })}` : null,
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

type SetMode = "weight" | "reps" | "hold" | "both";
type SetRow = { weight: string; reps: string; hold: string };

const toRows = (sets: ExerciseSet[]): SetRow[] =>
  sets.map((s) => ({ weight: s.weightKg != null ? String(s.weightKg) : "", reps: s.reps != null ? String(s.reps) : "", hold: s.holdSec != null ? String(s.holdSec) : "" }));

/** How an exercise's sets are recorded: kg × reps, reps alone, or seconds held. */
function setMode(item: Item, entry?: ExerciseLog | null): SetMode {
  if (entry?.setList.length) {
    if (entry.setList.some((s) => s.weightKg != null)) return "weight";
    const reps = entry.setList.some((s) => s.reps != null);
    const hold = entry.setList.some((s) => s.holdSec != null);
    return reps && hold ? "both" : hold ? "hold" : "reps";
  }
  if (isWeighted(item.category)) return "weight";
  if (!isSetBased(item.category)) return "reps";
  if (isStretch(item.category)) return item.reps ? "reps" : "hold";
  return "reps";
}

function defaultRows(mode: SetMode, item: Item): SetRow[] {
  if (mode === "weight") return [{ weight: "", reps: "10", hold: "" }];
  if (mode === "hold") return Array.from({ length: 2 }, () => ({ weight: "", reps: "", hold: String(item.holdSec ?? 30) }));
  return Array.from({ length: isSetBased(item.category) ? 3 : 1 }, () => ({ weight: "", reps: String(item.reps ?? (isSetBased(item.category) ? 12 : 30)), hold: "" }));
}

/** Switching how sets are counted keeps what was typed and fills the new field with a sensible start. */
function rowsForMode(mode: SetMode, rows: SetRow[], item: Item): SetRow[] {
  const reps = String(item.reps ?? 12);
  const hold = String(item.holdSec ?? 30);
  return rows.map((r) => ({
    ...r,
    reps: (mode === "reps" || mode === "both" || mode === "weight") && !r.reps.trim() ? reps : r.reps,
    hold: (mode === "hold" || mode === "both") && !r.hold.trim() ? hold : r.hold,
  }));
}

const MODE_LABEL: Record<SetMode, string> = { weight: "Sets · weight and reps", reps: "Sets · reps", hold: "Sets · time", both: "Sets · reps and time" };

/** Rows to sets; an error names the first set that is not filled in. */
function parseRows(mode: SetMode, rows: SetRow[]): { sets: ExerciseSet[]; error: string } {
  const sets: ExerciseSet[] = [];
  for (const [i, r] of rows.entries()) {
    const w = r.weight.trim() === "" ? null : Number(r.weight.replace(",", "."));
    const reps = r.reps.trim() === "" ? null : Math.round(Number(r.reps));
    const hold = r.hold.trim() === "" ? null : Math.round(Number(r.hold));
    const n = i + 1;
    if (mode === "both") {
      if (reps == null && hold == null) continue;
      if (reps != null && (!(reps >= 1) || reps > 1000)) return { sets, error: `Set ${n}: reps between 1 and 1000` };
      if (hold != null && (!(hold >= 1) || hold > 3600)) return { sets, error: `Set ${n}: time between 1 second and 60 minutes` };
      sets.push({ weightKg: null, reps, holdSec: hold });
    } else if (mode === "weight") {
      if (w == null && reps == null) continue; // empty row: skipped
      if (w == null || !(w >= 0) || w > 600) return { sets, error: `Set ${n}: add the weight in kg` };
      if (reps == null || !(reps >= 1) || reps > 200) return { sets, error: `Set ${n}: add the reps` };
      sets.push({ weightKg: w, reps, holdSec: null });
    } else if (mode === "hold") {
      if (hold == null) continue;
      if (!(hold >= 1) || hold > 3600) return { sets, error: `Set ${n}: time between 1 second and 60 minutes` };
      sets.push({ weightKg: null, reps: null, holdSec: hold });
    } else {
      if (reps == null) continue;
      if (!(reps >= 1) || reps > 1000) return { sets, error: `Set ${n}: reps between 1 and 1000` };
      sets.push({ weightKg: null, reps, holdSec: null });
    }
  }
  if (!sets.length) return { sets, error: "Add at least one set" };
  return { sets, error: "" };
}

function ExerciseLogger({
  item,
  entry,
  lift,
  onBack,
  save,
  busy,
  error,
}: FormProps & { item: Item; entry?: ExerciseLog | null; lift?: LiftHistory; onBack?: () => void }) {
  const [detail, setDetail] = useState<ExerciseDetail | null>(item.id > 0 ? detailCache.get(item.id) ?? null : null);
  const [allSteps, setAllSteps] = useState(false);
  const apple = entry?.source === "apple";
  const gymSets = isSetBased(item.category);
  // Timed activities (cardio, sport, yoga) can be logged by total time or, with no clock, in sets of reps
  const [bySets, setBySets] = useState(gymSets || (entry?.setList.length ?? 0) > 0);
  const setBased = !apple && bySets;
  const [mode, setModeState] = useState<SetMode>(() => setMode(item, entry));
  const rounds = item.category === "Yoga & Pilates" && !!(item.reps ?? entry?.reps);

  const [rows, setRows] = useState<SetRow[]>(() =>
    entry?.setList.length ? toRows(entry.setList) : lift?.lastSets.length ? toRows(lift.lastSets) : defaultRows(mode, item),
  );
  const [fromLast] = useState(!entry && !!lift?.lastSets.length);
  const [roundCount, setRoundCount] = useState(entry?.reps ?? item.reps ?? 5);
  const [duration, setDuration] = useState(entry?.durationMin ?? (rounds ? (item.reps ?? 5) : 45));
  const [touched, setTouched] = useState(!!entry);
  const [intensity, setIntensity] = useState<"low" | "moderate" | "high">((entry?.intensity as "low" | "moderate" | "high") ?? "moderate");
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (item.id <= 0 || detailCache.has(item.id)) return;
    api<{ exercise: ExerciseDetail }>(`/catalog/exercises/${item.id}`)
      .then((r) => {
        detailCache.set(item.id, r.exercise);
        setDetail(r.exercise);
      })
      .catch(() => {});
  }, [item.id]);
  // Sun Salutation: about a minute a round, until the time is set by hand
  useEffect(() => {
    if (rounds && !touched) setDuration(roundCount);
  }, [rounds, touched, roundCount]);

  const steps = detail?.instructions ?? [];
  const secondary = detail?.secondary ?? item.secondary ?? [];
  const equipment = detail?.equipment ?? item.equipment;
  const level = detail?.level ?? item.level;
  const kind = detail?.kind ?? item.kind;
  const dose = isStretch(item.category) ? doseText({ holdSec: item.holdSec ?? null, reps: item.reps ?? null, perSide: item.perSide ?? false }) : null;
  const parsed = parseRows(mode, rows);

  const setRow = (i: number, patch: Partial<SetRow>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const changeMode = (m: SetMode) => {
    setModeState(m);
    setRows(rowsForMode(m, rows, item));
  };
  const addSet = () => setRows([...rows, rows.length ? { ...rows[rows.length - 1] } : defaultRows(mode, item)[0]]);

  const submit = () => {
    setFormError("");
    if (setBased) {
      if (parsed.error) return setFormError(parsed.error);
      const body = { setList: parsed.sets, ...(gymSets ? {} : { intensity }), notes: notes.trim() || (entry ? null : undefined) };
      return entry
        ? save(`/logs/exercise/${entry.id}`, body, "PUT")
        : save("/logs/exercise", { exerciseId: item.id > 0 ? item.id : undefined, userExerciseId: item.userExerciseId, ...body });
    }
    const body = { durationMin: duration, intensity, ...(rounds ? { reps: roundCount } : {}), notes: notes.trim() || (entry ? null : undefined) };
    return entry
      ? save(`/logs/exercise/${entry.id}`, body, "PUT")
      : save("/logs/exercise", { exerciseId: item.id > 0 ? item.id : undefined, userExerciseId: item.userExerciseId, ...body });
  };
  const remove = () => {
    if (entry && confirm(`Delete “${entry.name}” from this day?`)) save(`/logs/exercise/${entry.id}`, {}, "DELETE");
  };

  // Totals for the sets typed so far
  const valid = parseRows(mode, rows).sets;
  const volume = mode === "weight" ? valid.reduce((s, x) => s + (x.weightKg ?? 0) * (x.reps ?? 0), 0) : 0;
  const bestMax = mode === "weight" ? Math.max(0, ...valid.map((x) => e1rm(x.weightKg ?? 0, x.reps ?? 1))) : 0;
  const estMinutes = valid.reduce((t, x) => t + (x.holdSec ?? (x.reps ?? 0) * 2), 0) / 60; // same estimate as the server

  return (
    <div>
      {onBack && (
        <button type="button" className="mb-3 px-1 text-[15px] text-accent" onClick={onBack}>
          ← All exercises
        </button>
      )}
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

      {apple && (
        <>
          <Label>From the iPhone</Label>
          <div className="surface rounded-[18px] p-4 text-[15px] leading-snug text-ink2">
            Imported from the Fitness app: {entry!.durationMin != null ? durationText(entry!.durationMin) : ""} · {entry!.caloriesBurned} kcal. Change it in
            the Fitness app; you can delete it here.
          </div>
        </>
      )}

      {!apple && !gymSets && (
        <>
          <Label>Log it by</Label>
          <Segmented
            value={bySets ? "sets" : "time"}
            onChange={(v) => setBySets(v === "sets")}
            options={[
              { value: "time", label: "Total time" },
              { value: "sets", label: "Sets & reps" },
            ]}
          />
        </>
      )}

      {setBased && mode !== "weight" && (
        <>
          <Label>Count each set in</Label>
          <Segmented
            value={mode}
            onChange={changeMode}
            options={[
              { value: "reps", label: "Reps" },
              { value: "hold", label: "Time" },
              { value: "both", label: "Reps + time" },
            ]}
          />
        </>
      )}

      {setBased && (
        <>
          <Label>{MODE_LABEL[mode]}</Label>
          <div className="surface rounded-[18px] p-3">
            {(fromLast || lift?.best) && (
              <p className="px-1 pb-2.5 text-[13px] leading-snug text-ink2">
                {fromLast && <>Started from last time ({shortDay(lift!.lastDate)}). </>}
                {lift?.best && <>Best ever: {lift.best.weightKg} kg × {lift.best.reps}.</>}
              </p>
            )}
            <div className="space-y-2">
              {rows.map((r, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="num flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[14px] font-bold text-accent">{i + 1}</span>
                  {mode === "weight" && (
                    <>
                      <SetInput label={`Set ${i + 1} weight`} value={r.weight} onChange={(v) => setRow(i, { weight: v })} suffix="kg" decimal placeholder="0" />
                      <span className="text-ink2">×</span>
                    </>
                  )}
                  {mode !== "hold" && <SetInput label={`Set ${i + 1} reps`} value={r.reps} onChange={(v) => setRow(i, { reps: v })} suffix="reps" placeholder="10" />}
                  {mode === "both" && <span className="text-[13px] text-ink2">in</span>}
                  {(mode === "hold" || mode === "both") && (
                    <SetInput label={`Set ${i + 1} seconds`} value={r.hold} onChange={(v) => setRow(i, { hold: v })} suffix="sec" placeholder={mode === "both" ? "—" : "30"} />
                  )}
                  <button
                    type="button"
                    onClick={() => setRows(rows.filter((_, j) => j !== i))}
                    disabled={rows.length === 1}
                    aria-label={`Remove set ${i + 1}`}
                    className="ml-auto h-9 w-9 shrink-0 rounded-full text-[17px] text-ink2 active:bg-fill disabled:opacity-25"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
            <button type="button" onClick={addSet} disabled={rows.length >= 30} className="pressable mt-3 w-full rounded-[14px] bg-accent/10 py-2.5 text-[15px] font-semibold text-accent">
              + Add set{rows.length ? " (same as the last)" : ""}
            </button>
            {valid.length > 0 && (
              <p className="mt-2.5 text-center text-[13px] text-ink2">
                {valid.length} {valid.length === 1 ? "set" : "sets"}
                {mode === "weight" && volume > 0 && <> · {Math.round(volume).toLocaleString("en-IN")} kg lifted in total · best ≈ {Math.round(bestMax)} kg one-rep max</>}
                {(mode === "reps" || mode === "both") && <> · {valid.reduce((s, x) => s + (x.reps ?? 0), 0)} reps in total</>}
                {(mode === "hold" || mode === "both") && valid.some((x) => x.holdSec) && (
                  <> · {secText(valid.reduce((s, x) => s + (x.holdSec ?? 0), 0))}{item.perSide ? " (each side)" : ""}</>
                )}
              </p>
            )}
          </div>
          {gymSets ? (
            !entry && (
              <p className="px-1 pt-2 text-[13px] leading-snug text-ink2">
                No time needed here: add when you arrived and left the gym once, and it counts the whole session.
              </p>
            )
          ) : (
            <p className="px-1 pt-2 text-[13px] leading-snug text-ink2">
              {mode === "reps" ? "No clock needed: " : ""}counted as about {durationText(Math.max(1, Math.round(estMinutes)))} of exercise
              {mode !== "hold" && valid.some((x) => x.holdSec == null) ? " (≈ 2 s a rep where no time is given)" : ""}.
            </p>
          )}
          {!gymSets && (
            <>
              <Label>Effort</Label>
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
        </>
      )}

      {!setBased && !apple && (
        <>
          {rounds && (
            <>
              <Label>Rounds</Label>
              <div className="surface rounded-[18px] p-4">
                <MiniStepper label="Rounds (≈ 1 min each)" value={roundCount} onChange={setRoundCount} min={1} max={108} />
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
              step={rounds ? 1 : 5}
              min={1}
              max={300}
              format={(v) => `${v} min`}
            />
            {!rounds && (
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
          <Label>Effort</Label>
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

      {!apple && (
        <div className="mt-4">
          <TextInput placeholder="Notes (form, how it felt…)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      )}
      <ErrorText>{formError || error}</ErrorText>
      {!apple && (
        <SaveButton busy={busy} onClick={submit}>
          {entry ? "Save changes" : "Add"}
        </SaveButton>
      )}
      {entry && (
        <Button variant="plain" className="mt-2 w-full !text-crit-ink" disabled={busy} onClick={remove}>
          Delete this exercise
        </Button>
      )}
    </div>
  );
}

function SetInput({
  label,
  value,
  onChange,
  suffix,
  decimal,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  suffix: string;
  decimal?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="flex min-w-0 items-center gap-1.5 rounded-[12px] bg-fill/80 px-3 py-2 focus-within:ring-2 focus-within:ring-accent/50">
      <input
        aria-label={label}
        inputMode={decimal ? "decimal" : "numeric"}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value.replace(decimal ? /[^0-9.,]/g : /[^0-9]/g, ""))}
        className="num w-14 min-w-0 bg-transparent text-right text-[18px] font-semibold outline-none placeholder:text-ink2/50"
      />
      <span className="text-[13px] text-ink2">{suffix}</span>
    </label>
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
