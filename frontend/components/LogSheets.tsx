"use client";

import { useEffect, useMemo, useState } from "react";
import { api, type ExerciseLog, type Checkin, type Cigarette, type ExtFood, type FoodItem, type Juice, type UserFood } from "@/lib/api";
import { MICRO_META, scaleMicros, type MicroKey, type Micros } from "@/lib/micros";
import { MicroPreview } from "./Micros";
import { JuiceList, JuicePicker } from "./JuiceLog";
import { MealBuilder } from "./MealBuilder";
import { ExerciseForm } from "./WorkoutLog";
import { useAuth } from "@/lib/auth";
import { alcoholHarm, sleepHarm, smokingHarm, type Harm, type Stick } from "@/lib/harms";
import { Chips, cx, ErrorText, Field, List, Row, Segmented, Sheet, Stepper, TextInput, useToast } from "./ui";
import { ExtFoodPicker, Label, num, OnlineResults, SaveButton, Stat, useOnlineLookup } from "./FoodLookup";
import { ScanStatus, useLabelScan } from "./LabelScan";
import type { LabelRead } from "@/lib/labelscan";

export type LogKind = "food" | "drink" | "alcohol" | "smoking" | "exercise" | "other" | "checkin";

export const KINDS: { kind: LogKind; label: string; emoji: string; color: string }[] = [
  { kind: "food", label: "Food", emoji: "🍽️", color: "#ff9f0a33" },
  { kind: "drink", label: "Drink", emoji: "💧", color: "#0a84ff33" },
  { kind: "exercise", label: "Workout", emoji: "🏋️", color: "#30d15833" },
  { kind: "checkin", label: "Sleep & Mood", emoji: "😴", color: "#5e5ce633" },
  { kind: "alcohol", label: "Alcohol", emoji: "🥃", color: "#bf5af233" },
  { kind: "smoking", label: "Smoking", emoji: "🚬", color: "#8e8e9333" },
  { kind: "other", label: "Other", emoji: "✨", color: "#64d2ff33" },
];

// Cached master lists (they rarely change)
let foodCache: FoodItem[] | null = null;
let cigaretteCache: Cigarette[] | null = null;

export function LogSheet({
  kind,
  date,
  checkin,
  meal,
  onClose,
  onSaved,
  exerciseEntry,
  gym,
}: {
  kind: LogKind | null;
  date: string;
  checkin?: Checkin | null;
  /** Food only: which meal to add to (defaults to the one for the time of day). */
  meal?: string;
  onClose: () => void;
  onSaved: () => void;
  /** Workout only: edit this logged exercise instead of adding one */
  exerciseEntry?: ExerciseLog | null;
  /** Workout only: shown above the exercise list (today's gym time) */
  gym?: React.ReactNode;
}) {
  const meta = KINDS.find((k) => k.kind === kind);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => setError(""), [kind]);

  const save = async (path: string, body: object, method = "POST") => {
    setBusy(true);
    setError("");
    try {
      await api(path, { method, body: { date, ...body } });
      toast(method === "DELETE" ? "Deleted" : "Saved");
      onSaved();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const props = { save, busy, error };
  return (
    <Sheet open={!!kind} onClose={onClose} title={exerciseEntry && kind === "exercise" ? "Edit workout" : (meta?.label ?? "")}>
      {kind === "food" && <FoodForm {...props} initialMeal={meal} />}
      {kind === "drink" && <DrinkForm {...props} />}
      {kind === "alcohol" && <AlcoholForm {...props} />}
      {kind === "smoking" && <SmokingForm {...props} />}
      {kind === "exercise" && <ExerciseForm {...props} editEntry={exerciseEntry} gym={gym} />}
      {kind === "other" && <OtherForm {...props} />}
      {kind === "checkin" && <CheckinForm {...props} initial={checkin ?? null} />}
    </Sheet>
  );
}

type FormProps = { save: (path: string, body: object, method?: string) => Promise<void>; busy: boolean; error: string };


// ---------- Food ----------

function defaultMeal() {
  const h = new Date().getHours();
  if (h < 11) return "breakfast";
  if (h < 16) return "lunch";
  if (h < 19) return "snack";
  return "dinner";
}

const COMBOS = "Combos & Thali";
export const KIND_EMOJI: Record<UserFood["kind"], string> = { salad: "🥗", meal: "🍱", food: "🍽️" };
/** Hindi and English names people type for the same thing. */
const SUPPLEMENTS = "Supplements";

const SYNONYMS: Record<string, string[]> = {
  nescafe: ["nescafé", "coffee"],
  bru: ["coffee"],
  kaafi: ["coffee"],
  multivitamin: ["multivitamin", "supplements"],
  vitamin: ["supplements"],
  supplement: ["supplements"],
  tablet: ["supplements"],
  protein: ["whey", "protein"],
  whey: ["whey"],
  creatine: ["creatine"],
  rice: ["chawal"],
  chawal: ["rice"],
  chaval: ["chawal", "rice"],
  chana: ["chole"],
  chhole: ["chole"],
  dahi: ["curd"],
  curd: ["dahi"],
  roti: ["chapati"],
  chapati: ["roti"],
};

function FoodForm({ save, busy, error, initialMeal }: FormProps & { initialMeal?: string }) {
  const [foods, setFoods] = useState<FoodItem[]>(foodCache ?? []);
  const [meal, setMeal] = useState(initialMeal ?? defaultMeal());
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<FoodItem | null>(null);
  const [qty, setQty] = useState(1);
  const [custom, setCustom] = useState(false);
  const [c, setC] = useState({ name: "", calories: "", protein: "", carbs: "", fat: "" });
  const [cm, setCm] = useState<Partial<Record<MicroKey, string>>>({});
  const [ext, setExt] = useState<ExtFood | null>(null);
  const [mine, setMine] = useState<UserFood[]>([]);
  const [pickedMine, setPickedMine] = useState<UserFood | null>(null);
  const [building, setBuilding] = useState(false);
  const [intl, setIntl] = useState(false);
  // A pack's nutrition label read from a photo: its values, and how much was had
  const [scan, setScan] = useState<LabelRead | null>(null);
  const [amount, setAmount] = useState("");
  const fillFromScan = (r: LabelRead, amt: string) => {
    const a = Number(amt);
    if (!(a > 0)) return;
    const factor = r.perServing ? (r.servingSize ? a / r.servingSize : a) : a / (r.per ?? 100);
    const f = (v: number | null) => (v == null ? "" : String(Math.round(v * factor * 10) / 10));
    setC((prev) => ({ ...prev, calories: r.kcal == null ? "" : String(Math.round(r.kcal * factor)), protein: f(r.protein), carbs: f(r.carbs), fat: f(r.fat) }));
    setCm(Object.fromEntries(Object.entries(r.micros).map(([k, v]) => [k, String(Number((v * factor).toPrecision(3)))])) as Partial<Record<MicroKey, string>>);
  };
  const scanner = useLabelScan((r) => {
    const amt = r.perServing && !r.servingSize ? "1" : String(r.servingSize ?? 100);
    setCustom(true);
    setScan(r);
    setAmount(amt);
    fillFromScan(r, amt);
  });
  const online = useOnlineLookup(picked || pickedMine || custom || ext || building ? "" : q, intl);
  useEffect(() => setIntl(false), [q]);

  const loadMine = () => api<{ foods: UserFood[] }>("/me/foods").then((r) => setMine(r.foods)).catch(() => {});
  useEffect(() => {
    loadMine();
  }, []);

  const mineShown = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (words.length ? mine.filter((f) => words.every((w) => f.name.toLowerCase().includes(w))) : mine).slice(0, words.length ? 10 : 6);
  }, [mine, q]);

  useEffect(() => {
    if (foodCache) return;
    api<{ foods: FoodItem[] }>("/catalog/foods").then((r) => {
      foodCache = r.foods;
      setFoods(r.foods);
    });
  }, []);

  const results = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    // No search yet: full and half plates first, since most lunches and dinners are one of those
    if (!words.length) return [...foods.filter((f) => f.category === COMBOS), ...foods.filter((f) => f.category !== COMBOS)].slice(0, 40);
    // Every word must match, in any order: "rajma half", "half plate kadhi" and "rajma rice" all work
    return foods
      .filter((f) => {
        const text = `${f.name} ${f.category ?? ""}`.toLowerCase();
        return words.every((w) => text.includes(w) || (SYNONYMS[w] ?? []).some((s) => text.includes(s)));
      })
      .slice(0, 40);
  }, [foods, q]);

  return (
    <div>
      {scanner.input}
      <Chips
        value={meal}
        onChange={setMeal}
        options={[
          { value: "breakfast", label: "Breakfast" },
          { value: "lunch", label: "Lunch" },
          { value: "snack", label: "Snack" },
          { value: "dinner", label: "Dinner" },
        ]}
      />

      {building ? (
        <MealBuilder
          meal={meal}
          save={save}
          busy={busy}
          error={error}
          onBack={(saved) => {
            setBuilding(false);
            if (saved) loadMine();
          }}
        />
      ) : pickedMine ? (
        <>
          <Label>
            {KIND_EMOJI[pickedMine.kind]} {pickedMine.name}
          </Label>
          <div className="rounded-2xl bg-card p-5">
            <Stepper value={qty} onChange={setQty} step={0.5} min={0.5} max={20} format={(v) => `${v}×`} />
            <p className="mt-2 text-center text-[15px] text-ink2">{pickedMine.unit}</p>
            <div className="mt-4 grid grid-cols-4 gap-2 text-center">
              <Stat label="kcal" value={Math.round(pickedMine.calories * qty)} />
              <Stat label="protein" value={`${Math.round(pickedMine.protein * qty)} g`} />
              <Stat label="carbs" value={`${Math.round(pickedMine.carbs * qty)} g`} />
              <Stat label="fat" value={`${Math.round(pickedMine.fat * qty)} g`} />
            </div>
            {pickedMine.ingredients && (
              <p className="mt-3 text-center text-[13px] text-ink2">
                {pickedMine.ingredients.map((i) => i.name).join(", ")}
                {pickedMine.servings > 1 ? ` · makes ${pickedMine.servings} portions` : ""}
              </p>
            )}
            <MicroPreview micros={scaleMicros(pickedMine.micros, qty)} />
          </div>
          <button className="mt-3 px-1 text-[15px] text-accent" onClick={() => setPickedMine(null)}>
            ← Choose another food
          </button>
          <ErrorText>{error}</ErrorText>
          <SaveButton busy={busy} onClick={() => save("/logs/food", { meal, userFoodId: pickedMine.id, quantity: qty })} />
        </>
      ) : ext ? (
        <ExtFoodPicker
          food={ext}
          busy={busy}
          error={error}
          onBack={() => setExt(null)}
          onSave={(entry) => save("/logs/food", { meal, ...entry })}
        />
      ) : custom ? (
        <>
          <Label>Custom food</Label>
          <p className="-mt-1 mb-2 px-1 text-[13px] text-ink2">It&rsquo;s saved to My foods, so next time it&rsquo;s one tap.</p>
          <button type="button" className="liquid pressable mb-1 w-full rounded-2xl px-4 py-3 text-left text-[16px] font-semibold text-accent" onClick={scanner.open} disabled={scanner.state.status === "reading"}>
            📷 {scan ? "Scan the label again" : "Scan the nutrition label"}
          </button>
          <ScanStatus state={scanner.state} />
          {scan && scanner.state.status !== "reading" && (
            <div className="mt-2 mb-1 rounded-2xl bg-card p-4">
              <p className="text-[14px] leading-snug">
                Read {scan.found} values from the label,{" "}
                {scan.perServing ? (scan.servingSize ? `per serving (${scan.servingSize} ${scan.basis})` : "per serving") : `per 100 ${scan.basis}`}
                . <span className="text-ink2">Check them against the pack: a blurry photo can misread a number, and anything it couldn&rsquo;t read is left blank.</span>
              </p>
              <List>
                <Field
                  label="You had"
                  suffix={scan.perServing && !scan.servingSize ? "servings" : scan.basis}
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    fillFromScan(scan, e.target.value);
                  }}
                />
              </List>
            </div>
          )}
          <List>
            <Field label="Name" placeholder="e.g. Home thali" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
            <Field label="Calories" suffix="kcal" inputMode="numeric" placeholder="0" value={c.calories} onChange={(e) => setC({ ...c, calories: e.target.value })} />
            <Field label="Protein" suffix="g" inputMode="decimal" placeholder="optional" value={c.protein} onChange={(e) => setC({ ...c, protein: e.target.value })} />
            <Field label="Carbs" suffix="g" inputMode="decimal" placeholder="optional" value={c.carbs} onChange={(e) => setC({ ...c, carbs: e.target.value })} />
            <Field label="Fat" suffix="g" inputMode="decimal" placeholder="optional" value={c.fat} onChange={(e) => setC({ ...c, fat: e.target.value })} />
          </List>
          <LabelMicros key={scan ? "scanned" : "typed"} values={cm} onChange={setCm} initiallyOpen={!!scan && Object.keys(scan.micros).length > 0} />
          <button className="mt-3 px-1 text-[15px] text-accent" onClick={() => { setCustom(false); setScan(null); }}>
            ← Pick from food list
          </button>
          <ErrorText>{error}</ErrorText>
          <SaveButton
            busy={busy}
            disabled={!c.name || !c.calories}
            onClick={() =>
              save("/logs/food", {
                meal,
                name: c.name,
                quantity: 1,
                ...(scan && Number(amount) > 0 ? { unit: scan.perServing && !scan.servingSize ? `${amount} serving${Number(amount) === 1 ? "" : "s"}` : `${amount} ${scan.basis}` } : {}),
                calories: Number(c.calories),
                protein: num(c.protein),
                carbs: num(c.carbs),
                fat: num(c.fat),
                micros: typedMicros(cm),
              })
            }
          />
        </>
      ) : picked && picked.category === SUPPLEMENTS ? (
        <SupplementForm item={picked} meal={meal} save={save} busy={busy} error={error} onBack={() => setPicked(null)} />
      ) : picked ? (
        <>
          <Label>{picked.name}</Label>
          <div className="rounded-2xl bg-card p-5">
            <Stepper value={qty} onChange={setQty} step={0.5} min={0.5} max={20} format={(v) => `${v}×`} />
            <p className="mt-2 text-center text-[15px] text-ink2">{picked.unit}</p>
            <div className="mt-4 grid grid-cols-4 gap-2 text-center">
              <Stat label="kcal" value={Math.round(picked.calories * qty)} />
              <Stat label="protein" value={`${Math.round(picked.protein * qty)} g`} />
              <Stat label="carbs" value={`${Math.round(picked.carbs * qty)} g`} />
              <Stat label="fat" value={`${Math.round(picked.fat * qty)} g`} />
            </div>
            <MicroPreview micros={scaleMicros(picked.micros, qty)} note="Worked out from a typical home recipe (ICMR-NIN food tables)." />
          </div>
          <button className="mt-3 px-1 text-[15px] text-accent" onClick={() => setPicked(null)}>
            ← Choose another food
          </button>
          <ErrorText>{error}</ErrorText>
          <SaveButton busy={busy} onClick={() => save("/logs/food", { meal, foodItemId: picked.id, quantity: qty })} />
        </>
      ) : (
        <>
          <div className="mt-4">
            <TextInput placeholder="🔍  Search food (rajma chawal, roti, dal…)" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {mineShown.length > 0 && (
            <>
              <Label>My foods &amp; meals</Label>
              <List>
                {mineShown.map((f) => (
                  <Row
                    key={f.id}
                    label={`${KIND_EMOJI[f.kind]} ${f.name}`}
                    detail={`${f.unit} · ${Math.round(f.calories)} kcal · ${Math.round(f.protein)} g protein`}
                    chevron
                    onClick={() => {
                      setPickedMine(f);
                      setQty(1);
                    }}
                  />
                ))}
              </List>
            </>
          )}
          <button className="liquid pressable mt-3 w-full rounded-2xl px-4 py-3.5 text-left text-[16px] font-semibold text-accent" onClick={() => setBuilding(true)}>
            🥗 Create a salad or meal
          </button>
          {!q.trim() && (
            <button className="liquid pressable mt-2 w-full rounded-2xl px-4 py-3.5 text-left text-[16px] font-semibold text-accent" onClick={() => setQ("supplements")}>
              💊 Supplements: multivitamins, protein, creatine
            </button>
          )}
          <button className="liquid pressable mt-2 w-full rounded-2xl px-4 py-3.5 text-left text-[16px] font-semibold text-accent" onClick={() => { setC({ ...c, name: q }); scanner.open(); }}>
            📷 Scan a nutrition label
          </button>
          <ScanStatus state={scanner.state} />
          {mineShown.length > 0 && <Label>Food list</Label>}
          <div className={mineShown.length ? "" : "mt-3"}>
            <List>
              {results.map((f) => (
                <Row
                  key={f.id}
                  label={f.name}
                  detail={`${f.unit} · ${f.calories} kcal · ${f.protein} g protein`}
                  chevron
                  onClick={() => {
                    setPicked(f);
                    setQty(1);
                  }}
                />
              ))}
              <Row label={<span className="text-accent">+ Add custom food{q ? ` "${q}"` : ""}</span>} onClick={() => { setCustom(true); setC({ ...c, name: q }); }} />
            </List>
          </div>
          <OnlineResults state={online} onPick={setExt} onIntl={() => setIntl(true)} />
        </>
      )}
    </div>
  );
}


// ---------- Drink ----------

function DrinkForm({ save, busy, error }: FormProps) {
  const [type, setType] = useState("water");
  const [ml, setMl] = useState(250);
  const [juice, setJuice] = useState<Juice | null>(null);
  // Juice: pick a fresh juice to log its nutrition, or just the ml
  const [plainJuice, setPlainJuice] = useState(false);
  const [coffee, setCoffee] = useState<FoodItem | null>(null);
  if (coffee) return <CoffeePicker item={coffee} save={save} busy={busy} error={error} onBack={() => setCoffee(null)} />;
  if (juice) return <JuicePicker juice={juice} initialMeal={defaultMeal()} save={save} busy={busy} error={error} onBack={() => setJuice(null)} />;
  const pickType = (t: string) => {
    setType(t);
    setPlainJuice(false);
  };
  return (
    <div>
      <Chips
        value={type}
        onChange={pickType}
        options={[
          { value: "water", label: "💧 Water" },
          { value: "tea", label: "🍵 Tea" },
          { value: "coffee", label: "☕ Coffee" },
          { value: "milk", label: "🥛 Milk" },
          { value: "juice", label: "🧃 Juice" },
          { value: "soft_drink", label: "🥤 Soft drink" },
          { value: "other", label: "Other" },
        ]}
      />
      {(type === "juice" || type === "milk") && !plainJuice ? (
        <JuiceList group={type === "milk" ? "milk" : "juice"} onPick={setJuice} onPlain={() => setPlainJuice(true)} />
      ) : type === "coffee" && !plainJuice ? (
        <CoffeeList onPick={setCoffee} onPlain={() => setPlainJuice(true)} />
      ) : (
        <>
      <div className="mt-5 rounded-2xl bg-card p-5">
        <Stepper value={ml} onChange={setMl} step={50} min={50} max={3000} format={(v) => `${v} ml`} />
        <div className="mt-4 grid grid-cols-4 gap-2">
          {[150, 250, 500, 1000].map((v) => (
            <button key={v} onClick={() => setMl(v)} className={cx("pressable rounded-xl py-2 text-[15px] font-medium", ml === v ? "bg-accent text-white" : "bg-fill")}>
              {v >= 1000 ? `${v / 1000} L` : v}
            </button>
          ))}
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
      <SaveButton busy={busy} onClick={() => save("/logs/drink", { type, quantityMl: ml })} />
        </>
      )}
    </div>
  );
}

// ---------- Coffee (black coffee, sachets, filter): calories counted, ml toward water ----------

function useFoodList() {
  const [foods, setFoods] = useState<FoodItem[]>(foodCache ?? []);
  useEffect(() => {
    if (foodCache) return;
    api<{ foods: FoodItem[] }>("/catalog/foods").then((r) => {
      foodCache = r.foods;
      setFoods(r.foods);
    });
  }, []);
  return foods;
}

function CoffeeList({ onPick, onPlain }: { onPick: (f: FoodItem) => void; onPlain: () => void }) {
  const foods = useFoodList();
  // Black coffee first: the sachet most people mean by "a coffee"
  const coffees = foods.filter((f) => /coffee/i.test(f.name)).sort((a, b) => Number(/black/i.test(b.name)) - Number(/black/i.test(a.name)));
  return (
    <div>
      <Label>Coffee · calories counted</Label>
      {!foods.length && <p className="px-1 text-[15px] text-ink2">Loading…</p>}
      <List>
        {coffees.map((f) => (
          <Row key={f.id} label={`☕ ${f.name}`} detail={`${f.unit} · ${f.calories} kcal`} chevron onClick={() => onPick(f)} />
        ))}
      </List>
      <button type="button" className="mt-3 px-1 text-[15px] text-accent" onClick={onPlain}>
        Count only the ml
      </button>
    </div>
  );
}

function CoffeePicker({ item, save, busy, error, onBack }: FormProps & { item: FoodItem; onBack: () => void }) {
  const [cups, setCups] = useState(1);
  const [ml, setMl] = useState(150);
  return (
    <div>
      <Label>☕ {item.name}</Label>
      <p className="-mt-1 mb-2 px-1 text-[13px] text-ink2">{item.unit}. The ml count toward your water.</p>
      <div className="rounded-2xl bg-card p-5">
        <Stepper value={cups} onChange={setCups} step={1} min={1} max={8} format={(v) => `${v} cup${v > 1 ? "s" : ""}`} />
        <div className="mt-4 grid grid-cols-4 gap-2">
          {[100, 150, 200, 250].map((v) => (
            <button key={v} onClick={() => setMl(v)} className={cx("pressable rounded-xl py-2 text-[15px] font-medium", ml === v ? "bg-accent text-white" : "bg-fill")}>
              {v} ml
            </button>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          <Stat label="kcal" value={Math.round(item.calories * cups)} />
          <Stat label="protein" value={`${Math.round(item.protein * cups * 10) / 10} g`} />
          <Stat label="carbs" value={`${Math.round(item.carbs * cups * 10) / 10} g`} />
          <Stat label="fat" value={`${Math.round(item.fat * cups * 10) / 10} g`} />
        </div>
        <MicroPreview micros={scaleMicros(item.micros, cups)} />
      </div>
      <button className="mt-3 px-1 text-[15px] text-accent" onClick={onBack}>
        ← Other coffee
      </button>
      <ErrorText>{error}</ErrorText>
      <SaveButton busy={busy} onClick={() => save("/logs/food", { meal: defaultMeal(), foodItemId: item.id, quantity: cups, ml: cups * ml })} />
    </div>
  );
}

// ---------- Vitamins and minerals typed from a label (custom foods, supplements) ----------

const LABEL_FIRST: MicroKey[] = ["magnesium", "calcium", "iron", "zinc", "vitD", "b12", "vitC", "fiber", "sodium"];
const LABEL_REST: MicroKey[] = ["potassium", "phosphorus", "selenium", "vitA", "vitE", "vitK", "b1", "b2", "b3", "b6", "folate"];

/** The typed values as numbers (empty and invalid ones left out). */
function typedMicros(v: Partial<Record<MicroKey, string>>): Micros | undefined {
  const out: Micros = {};
  for (const [k, s] of Object.entries(v) as [MicroKey, string][]) {
    const n = Number(s.replace(",", "."));
    if (s.trim() !== "" && Number.isFinite(n) && n >= 0) out[k] = n;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * A supplement from the food list, opened with its label values filled in: they vary between batches, so
 * every value can be changed to match the pack. Logged as the member's own food, so the edited values are
 * what My foods offers next time.
 */
function SupplementForm({ item, meal, save, busy, error, onBack }: FormProps & { item: FoodItem; meal: string; onBack: () => void }) {
  const [count, setCount] = useState(1);
  const [m, setM] = useState({ calories: String(item.calories), protein: String(item.protein), carbs: String(item.carbs), fat: String(item.fat) });
  const [cm, setCm] = useState<Partial<Record<MicroKey, string>>>(() =>
    Object.fromEntries(Object.entries(item.micros ?? {}).map(([k, v]) => [k, String(Math.round((v as number) * 1000) / 1000)])),
  );
  const powder = item.protein > 0 || /scoop/i.test(item.unit);
  const known = Object.keys(item.micros ?? {}).length > 0;
  const per = typedMicros(cm);
  return (
    <>
      <Label>💊 {item.name}</Label>
      <p className="-mt-1 px-1 text-[13px] leading-snug text-ink2">
        {known || powder
          ? "Typical label values: check them against your pack and change any that differ. Your version is saved to My foods."
          : "Enter the amounts printed on your pack once; they're saved to My foods for next time."}
      </p>
      <div className="mt-3 rounded-2xl bg-card p-5">
        <Stepper value={count} onChange={setCount} step={1} min={1} max={10} format={(v) => `${v} × ${item.unit.replace(/^1 /, "")}`} />
      </div>
      {powder && (
        <>
          <Label>Per {item.unit.replace(/^1 /, "")}</Label>
          <List>
            <Field label="Calories" suffix="kcal" inputMode="decimal" value={m.calories} onChange={(e) => setM({ ...m, calories: e.target.value })} />
            <Field label="Protein" suffix="g" inputMode="decimal" value={m.protein} onChange={(e) => setM({ ...m, protein: e.target.value })} />
            <Field label="Carbs" suffix="g" inputMode="decimal" value={m.carbs} onChange={(e) => setM({ ...m, carbs: e.target.value })} />
            <Field label="Fat" suffix="g" inputMode="decimal" value={m.fat} onChange={(e) => setM({ ...m, fat: e.target.value })} />
          </List>
        </>
      )}
      <LabelMicros values={cm} onChange={setCm} initiallyOpen={!powder} title={`Vitamins & minerals per ${item.unit.replace(/^1 /, "")}`} />
      <button className="mt-3 px-1 text-[15px] text-accent" onClick={onBack}>
        ← Choose another food
      </button>
      <ErrorText>{error}</ErrorText>
      <SaveButton
        busy={busy}
        onClick={() =>
          save("/logs/food", {
            meal,
            name: item.name,
            unit: item.unit,
            quantity: count,
            calories: (Number(m.calories) || 0) * count,
            protein: (num(m.protein) ?? 0) * count,
            carbs: (num(m.carbs) ?? 0) * count,
            fat: (num(m.fat) ?? 0) * count,
            micros: scaleMicros(per, count) ?? undefined,
          })
        }
      />
    </>
  );
}

function LabelMicros({
  values,
  onChange,
  initiallyOpen = false,
  title,
}: {
  values: Partial<Record<MicroKey, string>>;
  onChange: (v: Partial<Record<MicroKey, string>>) => void;
  initiallyOpen?: boolean;
  title?: string;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  // Values already filled in further down the list (a B-complex tablet) show the whole list
  const [more, setMore] = useState(() => LABEL_REST.some((k) => values[k]));
  const field = (k: MicroKey) => (
    <Field
      key={k}
      label={MICRO_META[k].label.replace(/ \(.*\)/, "")}
      suffix={MICRO_META[k].unit}
      inputMode="decimal"
      placeholder="optional"
      value={values[k] ?? ""}
      onChange={(e) => onChange({ ...values, [k]: e.target.value })}
    />
  );
  return (
    <div className="mt-3">
      <button type="button" className="px-1 text-[15px] font-medium text-accent" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? (title ?? "Hide vitamins & minerals") : "+ Vitamins & minerals (from the label or a supplement)"}
      </button>
      {open && (
        <>
          {!title && (
            <p className="mt-1 mb-2 px-1 text-[13px] leading-snug text-ink2">
              For the whole amount you had. A supplement works too: e.g. &ldquo;Magnesium tablet&rdquo;, 0 kcal, magnesium 250 mg.
            </p>
          )}
          {title && <div className="mt-2" />}
          <List>
            {LABEL_FIRST.map(field)}
            {more && LABEL_REST.map(field)}
          </List>
          {!more && (
            <button type="button" className="mt-2 px-1 text-[14px] text-accent" onClick={() => setMore(true)}>
              More vitamins and minerals
            </button>
          )}
        </>
      )}
    </div>
  );
}

// ---------- Alcohol ----------

const ALCOHOL: Record<string, { label: string; abv: number; sizes: number[]; unit: string }> = {
  whisky: { label: "🥃 Whisky", abv: 42.8, sizes: [30, 60], unit: "peg" },
  rum: { label: "Rum", abv: 42.8, sizes: [30, 60], unit: "peg" },
  vodka: { label: "Vodka", abv: 42.8, sizes: [30, 60], unit: "peg" },
  gin: { label: "Gin", abv: 42.8, sizes: [30, 60], unit: "peg" },
  brandy: { label: "Brandy", abv: 42.8, sizes: [30, 60], unit: "peg" },
  beer: { label: "🍺 Beer", abv: 5, sizes: [330, 500, 650], unit: "bottle/can" },
  wine: { label: "🍷 Wine", abv: 12.5, sizes: [150, 750], unit: "glass" },
  other: { label: "Other", abv: 40, sizes: [30, 60], unit: "drink" },
};

function AlcoholForm({ save, busy, error }: FormProps) {
  const { profile } = useAuth();
  const [type, setType] = useState("whisky");
  const [pegs, setPegs] = useState(1);
  const [pegMl, setPegMl] = useState(30);
  const [abv, setAbv] = useState("42.8");
  const cfg = ALCOHOL[type];
  const sd = (pegs * pegMl * (Number(abv) / 100) * 0.789) / 10;

  const pickType = (t: string) => {
    setType(t);
    setPegMl(ALCOHOL[t].sizes[0]);
    setAbv(String(ALCOHOL[t].abv));
  };

  return (
    <div>
      <Chips value={type} onChange={pickType} options={Object.entries(ALCOHOL).map(([value, v]) => ({ value, label: v.label }))} />
      <Label>Size of one {cfg.unit}</Label>
      <Segmented
        value={pegMl}
        onChange={setPegMl}
        options={cfg.sizes.map((s) => ({ value: s, label: cfg.unit === "peg" ? `${s} ml${s === 30 ? " (small)" : " (large)"}` : `${s} ml` }))}
      />
      <Label>How many</Label>
      <div className="rounded-2xl bg-card p-5">
        <Stepper value={pegs} onChange={setPegs} step={type === "beer" || type === "wine" ? 1 : 0.5} min={0.5} max={30} format={(v) => `${v}`} />
        <p className="mt-2 text-center text-[15px] text-ink2">
          {cfg.unit}
          {pegs !== 1 ? "s" : ""} · {Math.round(pegs * pegMl)} ml total
        </p>
      </div>
      <div className="mt-3">
        <List>
          <Field label="Alcohol %" suffix="% ABV" inputMode="decimal" value={abv} onChange={(e) => setAbv(e.target.value)} />
        </List>
      </div>
      <p className="mt-3 px-1 text-[15px] text-ink2">
        = <span className="font-semibold text-ink">{sd.toFixed(1)} standard drinks</span> ({Math.round(sd * 10)} g pure alcohol)
      </p>
      <HarmCard harm={alcoholHarm(sd, profile?.goal)} />
      <ErrorText>{error}</ErrorText>
      <SaveButton busy={busy} disabled={!Number(abv)} onClick={() => save("/logs/alcohol", { drinkType: type, pegs, pegMl, abv: Number(abv) })} />
    </div>
  );
}

// ---------- Smoking ----------

const LAST_CIG = "vitals.lastCigarette";

function SmokingForm({ save, busy, error }: FormProps) {
  const [type, setType] = useState("cigarette");
  const [count, setCount] = useState(1);
  const [list, setList] = useState<Cigarette[]>(cigaretteCache ?? []);
  const [productId, setProductId] = useState<string>(() => (typeof window === "undefined" ? "" : localStorage.getItem(LAST_CIG) ?? ""));
  const [choosing, setChoosing] = useState(false);
  const [q, setQ] = useState("");
  const [pack, setPack] = useState({ name: "", nicotine: "", tar: "", co: "" });

  useEffect(() => {
    if (cigaretteCache) return;
    api<{ cigarettes: Cigarette[] }>("/catalog/cigarettes").then((r) => {
      cigaretteCache = r.cigarettes;
      setList(r.cigarettes);
    });
  }, []);

  const isPack = productId === "pack";
  const product = type === "bidi" ? list.find((c) => c.id === "bidi") : list.find((c) => c.id === productId);
  const stick: Stick | null = isPack && type === "cigarette"
    ? { name: pack.name || null, nicotineMg: num(pack.nicotine) ?? null, tarMg: num(pack.tar) ?? null, coMg: num(pack.co) ?? null }
    : product
      ? { name: product.name, nicotineMg: product.nicotineMg, tarMg: product.tarMg, coMg: product.coMg, note: product.note }
      : null;
  const needsPick = type === "cigarette" && !product && !isPack;
  const packEmpty = isPack && !pack.nicotine && !pack.tar && !pack.co;

  const pick = (id: string) => {
    setProductId(id);
    setChoosing(false);
    setQ("");
    if (id !== "pack") localStorage.setItem(LAST_CIG, id);
  };

  if (type === "cigarette" && (choosing || (needsPick && list.length > 0))) {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const shown = list.filter((c) => c.type === "cigarette" && words.every((w) => `${c.name} ${c.label}`.toLowerCase().includes(w)));
    const brands = shown.filter((c) => !c.id.startsWith("other-"));
    const others = shown.filter((c) => c.id.startsWith("other-"));
    return (
      <div>
        <p className="px-1 pb-3 text-[15px] text-ink2">Which cigarette? Different kinds put different amounts of nicotine, tar and carbon monoxide into your body.</p>
        <TextInput placeholder="🔍  Search brand (Gold Flake, Classic, Marlboro…)" value={q} onChange={(e) => setQ(e.target.value)} />
        <Label>Brands</Label>
        <List>
          {brands.map((c) => (
            <Row key={c.id} label={c.name} detail={`${c.label} · ${c.nicotineMg} mg nicotine · ${c.tarMg} mg tar`} chevron onClick={() => pick(c.id)} />
          ))}
          {!brands.length && <Row label={<span className="text-ink2">No brand matches. Pick the kind below.</span>} />}
        </List>
        <Label>Other brand: pick the kind</Label>
        <List>
          {others.map((c) => (
            <Row key={c.id} label={c.label} detail={`${c.nicotineMg} mg nicotine · ${c.tarMg} mg tar · ${c.coMg} mg CO`} chevron onClick={() => pick(c.id)} />
          ))}
          <Row label={<span className="text-accent">✎ Enter values from the pack</span>} onClick={() => pick("pack")} />
        </List>
        {product && (
          <button className="mt-3 px-1 text-[15px] text-accent" onClick={() => setChoosing(false)}>
            ← Keep {product.name}
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <Chips
        value={type}
        onChange={setType}
        options={[
          { value: "cigarette", label: "🚬 Cigarette" },
          { value: "bidi", label: "Bidi" },
          { value: "vape", label: "Vape session" },
          { value: "hookah", label: "Hookah" },
          { value: "other", label: "Other" },
        ]}
      />
      {type === "cigarette" && isPack && (
        <>
          <Label>From the pack</Label>
          <List>
            <Field label="Brand" placeholder="optional" value={pack.name} onChange={(e) => setPack({ ...pack, name: e.target.value })} />
            <Field label="Nicotine" suffix="mg" inputMode="decimal" placeholder="per cigarette" value={pack.nicotine} onChange={(e) => setPack({ ...pack, nicotine: e.target.value })} />
            <Field label="Tar" suffix="mg" inputMode="decimal" placeholder="per cigarette" value={pack.tar} onChange={(e) => setPack({ ...pack, tar: e.target.value })} />
            <Field label="Carbon monoxide" suffix="mg" inputMode="decimal" placeholder="per cigarette" value={pack.co} onChange={(e) => setPack({ ...pack, co: e.target.value })} />
          </List>
          <p className="mt-2 px-1 text-[13px] text-ink2">Pack numbers come from a smoking machine. Real smokers usually take in 2–3× more, so treat them as a minimum.</p>
          <button className="mt-2 px-1 text-[15px] text-accent" onClick={() => setChoosing(true)}>
            ← Pick from the list instead
          </button>
        </>
      )}
      {(type === "bidi" || (type === "cigarette" && !isPack)) && product && (
        <button onClick={() => type === "cigarette" && setChoosing(true)} className="pressable mt-5 w-full rounded-2xl bg-card p-4 text-left" disabled={type === "bidi"}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[17px] font-semibold">{product.name}</div>
              <div className="text-[13px] text-ink2">{product.label} · per stick</div>
            </div>
            {type === "cigarette" && <span className="text-[15px] text-accent">Change</span>}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <Stat label="nicotine" value={`${product.nicotineMg} mg`} />
            <Stat label="tar" value={`${product.tarMg} mg`} />
            <Stat label="CO" value={`${product.coMg} mg`} />
          </div>
        </button>
      )}
      <div className="mt-5 rounded-2xl bg-card p-5">
        <Stepper value={count} onChange={setCount} min={1} max={60} />
        <p className="mt-2 text-center text-[15px] text-ink2">{type === "cigarette" ? "cigarettes" : type === "bidi" ? "bidis" : "count"}</p>
      </div>
      <HarmCard harm={smokingHarm(type, count, stick)} />
      <ErrorText>{error}</ErrorText>
      <SaveButton
        busy={busy}
        disabled={(type === "cigarette" && (needsPick || packEmpty))}
        onClick={() =>
          save("/logs/smoking", {
            type,
            count,
            ...(type === "bidi" && product ? { product: "bidi" } : {}),
            ...(type === "cigarette" && isPack
              ? { product: "pack", productName: pack.name.trim() || undefined, nicotineMg: num(pack.nicotine), tarMg: num(pack.tar), coMg: num(pack.co) }
              : type === "cigarette" && product
                ? { product: product.id }
                : {}),
          })
        }
      />
    </div>
  );
}

// ---------- Other ----------

function OtherForm({ save, busy, error }: FormProps) {
  const [name, setName] = useState("");
  const [duration, setDuration] = useState("");
  const [notes, setNotes] = useState("");
  return (
    <div>
      <p className="px-1 pb-3 text-[15px] text-ink2">Meditation, a long drive, late-night work, a party… anything worth noting.</p>
      <List>
        <Field label="Activity" placeholder="e.g. Meditation" value={name} onChange={(e) => setName(e.target.value)} />
        <Field label="Duration" suffix="min" inputMode="numeric" placeholder="optional" value={duration} onChange={(e) => setDuration(e.target.value)} />
        <Field label="Notes" placeholder="optional" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </List>
      <ErrorText>{error}</ErrorText>
      <SaveButton busy={busy} disabled={!name.trim()} onClick={() => save("/logs/other", { name, durationMin: num(duration), notes: notes || undefined })} />
    </div>
  );
}

// ---------- Daily check-in ----------

const MOODS = ["😫", "😕", "😐", "🙂", "😄"];
const STRESS = ["😌", "🙂", "😐", "😟", "🤯"];

function CheckinForm({ save, busy, error, initial }: FormProps & { initial: Checkin | null }) {
  const { profile } = useAuth();
  const sleepGoal = profile?.sleepGoalHours ?? 7.5;
  const [sleep, setSleep] = useState(initial?.sleepHours ?? 7);
  const [mood, setMood] = useState<number | null>(initial?.mood ?? null);
  const [stress, setStress] = useState<number | null>(initial?.stress ?? null);
  const [weight, setWeight] = useState(initial?.weightKg != null ? String(initial.weightKg) : "");

  return (
    <div>
      <Label>Sleep last night</Label>
      <div className="rounded-2xl bg-card p-5">
        <Stepper value={sleep} onChange={setSleep} step={0.5} min={0} max={16} format={(v) => `${v} h`} />
        <p className="mt-2 text-center text-[14px] text-ink2">Goal {sleepGoal} h</p>
      </div>
      {(() => {
        const h = sleepHarm(sleep, sleepGoal);
        return h && <HarmCard harm={h} title="Sleep not complete" />;
      })()}
      <Label>Mood</Label>
      <EmojiScale options={MOODS} value={mood} onChange={setMood} />
      <Label>Stress</Label>
      <EmojiScale options={STRESS} value={stress} onChange={setStress} />
      <Label>Body</Label>
      <List>
        <Field label="Weight" suffix="kg" inputMode="decimal" placeholder="optional" value={weight} onChange={(e) => setWeight(e.target.value)} />
      </List>
      <ErrorText>{error}</ErrorText>
      <SaveButton busy={busy} onClick={() => save("/logs/checkin", { sleepHours: sleep, mood, stress, weightKg: num(weight) ?? null }, "PUT")}>
        Save
      </SaveButton>
    </div>
  );
}

function EmojiScale({ options, value, onChange }: { options: string[]; value: number | null; onChange: (v: number) => void }) {
  return (
    <div className="grid grid-cols-5 gap-2">
      {options.map((e, i) => (
        <button
          key={i}
          onClick={() => onChange(i + 1)}
          className={cx("pressable rounded-2xl py-3 text-[30px]", value === i + 1 ? "bg-accent/20 ring-2 ring-accent" : "bg-card")}
          aria-label={`${i + 1} of 5`}
        >
          {e}
        </button>
      ))}
    </div>
  );
}

/** What this does to the body, shown before saving a cigarette, a drink or a short night. */
export function HarmCard({ harm, title = "What this does to you" }: { harm: Harm; title?: string }) {
  if (!harm.headline) return null;
  return (
    <div className="animate-rise mt-4 rounded-[20px] border border-crit/25 bg-crit/[0.07] p-4" role="note">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[13px] font-semibold uppercase tracking-[0.06em] text-crit-ink">
          <span aria-hidden>⚠️</span> {title}
        </span>
        <span className="num text-[15px] font-bold text-crit-ink">{harm.headline}</span>
      </div>
      <ul className="mt-2.5 space-y-1.5">
        {harm.points.map((t) => (
          <li key={t} className="flex gap-2 text-[14px] leading-snug">
            <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-crit-ink/60" aria-hidden />
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}
