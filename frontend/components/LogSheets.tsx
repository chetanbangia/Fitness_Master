"use client";

import { useEffect, useMemo, useState } from "react";
import { api, type Checkin, type Cigarette, type Exercise, type ExtFood, type FoodItem, type FoodLookup } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { alcoholHarm, sleepHarm, smokingHarm, type Harm, type Stick } from "@/lib/harms";
import { Button, Chips, cx, ErrorText, Field, List, Row, Segmented, Sheet, Stepper, TextInput, useToast } from "./ui";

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
let exerciseCache: Exercise[] | null = null;
let cigaretteCache: Cigarette[] | null = null;

export function LogSheet({
  kind,
  date,
  checkin,
  meal,
  onClose,
  onSaved,
}: {
  kind: LogKind | null;
  date: string;
  checkin?: Checkin | null;
  /** Food only: which meal to add to (defaults to the one for the time of day). */
  meal?: string;
  onClose: () => void;
  onSaved: () => void;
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
      toast("Saved");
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
    <Sheet open={!!kind} onClose={onClose} title={meta?.label ?? ""}>
      {kind === "food" && <FoodForm {...props} initialMeal={meal} />}
      {kind === "drink" && <DrinkForm {...props} />}
      {kind === "alcohol" && <AlcoholForm {...props} />}
      {kind === "smoking" && <SmokingForm {...props} />}
      {kind === "exercise" && <ExerciseForm {...props} />}
      {kind === "other" && <OtherForm {...props} />}
      {kind === "checkin" && <CheckinForm {...props} initial={checkin ?? null} />}
    </Sheet>
  );
}

type FormProps = { save: (path: string, body: object, method?: string) => Promise<void>; busy: boolean; error: string };

function SaveButton({ busy, onClick, disabled, children = "Add" }: { busy: boolean; onClick: () => void; disabled?: boolean; children?: React.ReactNode }) {
  return (
    <Button className="mt-5 w-full" loading={busy} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="mt-5 mb-2 px-1 text-[13px] font-medium uppercase tracking-wide text-ink2">{children}</p>;
}

const num = (s: string) => (s.trim() === "" ? undefined : Number(s));

// ---------- Food ----------

function defaultMeal() {
  const h = new Date().getHours();
  if (h < 11) return "breakfast";
  if (h < 16) return "lunch";
  if (h < 19) return "snack";
  return "dinner";
}

const COMBOS = "Combos & Thali";
/** Hindi and English names people type for the same thing. */
const SYNONYMS: Record<string, string[]> = {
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
  const [ext, setExt] = useState<ExtFood | null>(null);
  const [intl, setIntl] = useState(false);
  const online = useOnlineLookup(picked || custom || ext ? "" : q, intl);
  useEffect(() => setIntl(false), [q]);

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

      {ext ? (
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
          <List>
            <Field label="Name" placeholder="e.g. Home thali" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
            <Field label="Calories" suffix="kcal" inputMode="numeric" placeholder="0" value={c.calories} onChange={(e) => setC({ ...c, calories: e.target.value })} />
            <Field label="Protein" suffix="g" inputMode="decimal" placeholder="optional" value={c.protein} onChange={(e) => setC({ ...c, protein: e.target.value })} />
            <Field label="Carbs" suffix="g" inputMode="decimal" placeholder="optional" value={c.carbs} onChange={(e) => setC({ ...c, carbs: e.target.value })} />
            <Field label="Fat" suffix="g" inputMode="decimal" placeholder="optional" value={c.fat} onChange={(e) => setC({ ...c, fat: e.target.value })} />
          </List>
          <button className="mt-3 px-1 text-[15px] text-accent" onClick={() => setCustom(false)}>
            ← Pick from food list
          </button>
          <ErrorText>{error}</ErrorText>
          <SaveButton
            busy={busy}
            disabled={!c.name || !c.calories}
            onClick={() => save("/logs/food", { meal, name: c.name, quantity: 1, calories: Number(c.calories), protein: num(c.protein), carbs: num(c.carbs), fat: num(c.fat) })}
          />
        </>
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
          <div className="mt-3">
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

// ---------- Online lookup: Open Food Facts (packaged) + USDA (generic foods) ----------

const lookupCache = new Map<string, FoodLookup>();

type OnlineState = { q: string; loading: boolean; data: FoodLookup | null; error: string };

/** Searches the food databases 0.7 s after typing stops (3+ letters, or a barcode). */
function useOnlineLookup(query: string, intl: boolean): OnlineState {
  const q = query.trim().toLowerCase();
  const key = intl ? `${q}|intl` : q;
  const [state, setState] = useState<OnlineState>({ q: "", loading: false, data: null, error: "" });
  useEffect(() => {
    if (q.length < 3) return;
    const hit = lookupCache.get(key);
    if (hit) {
      setState({ q, loading: false, data: hit, error: "" });
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      setState({ q, loading: true, data: null, error: "" });
      api<FoodLookup>(`/catalog/lookup?q=${encodeURIComponent(q)}${intl ? "&intl=1" : ""}`)
        .then((d) => {
          lookupCache.set(key, d);
          if (live) setState({ q, loading: false, data: d, error: "" });
        })
        .catch((e) => live && setState({ q, loading: false, data: null, error: (e as Error).message }));
    }, intl ? 0 : 700);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, key, intl]);
  return q.length < 3 ? { q, loading: false, data: null, error: "" } : state.q === q ? state : { q, loading: true, data: null, error: "" };
}

const per100Text = (f: ExtFood) => `${Math.round(f.per100.kcal)} kcal · ${f.per100.protein} g protein per 100 ${f.basis}`;

function OnlineResults({ state, onPick, onIntl }: { state: OnlineState; onPick: (f: ExtFood) => void; onIntl: () => void }) {
  if (state.q.length < 3) return null;
  const d = state.data;
  const foreign = d ? d.products.length > 0 && !d.products.some((p) => p.india) : false;
  const packaged: [string, ExtFood[]] = [foreign ? "Packaged · not sold in India" : "Packaged in India · Open Food Facts", d?.products ?? []];
  const sections: [string, ExtFood[]][] = d
    ? ([
        ["Indian foods · ICMR-NIN tables", d.indian],
        ...(d.productsFirst ? [packaged] : []),
        ["International · USDA", d.foods],
        ...(d.productsFirst ? [] : [packaged]),
      ] as [string, ExtFood[]][]).filter((x) => x[1].length > 0)
    : [];
  return (
    <div>
      {state.loading && <p className="mt-4 px-1 text-[14px] text-ink2">Searching food databases…</p>}
      {state.error && <p className="mt-4 px-1 text-[14px] text-crit-ink">{state.error}</p>}
      {d && !sections.length && <p className="mt-4 px-1 text-[14px] text-ink2">Nothing found. Try the Hindi or English name, the barcode number, or add it as a custom food.</p>}
      {sections.map(([title, list]) => (
        <div key={title}>
          <Label>{title}</Label>
          <List>
            {list.map((f) => (
              <Row key={`${f.source}-${f.id}`} label={f.name} detail={per100Text(f)} chevron onClick={() => onPick(f)} />
            ))}
          </List>
        </div>
      ))}
      {d?.hasIntl && (
        <button className="mt-3 px-1 text-[15px] text-accent" onClick={onIntl}>
          Not here? Show international results (USDA)
        </button>
      )}
      {d && d.errors.length > 0 && !sections.length && <p className="mt-2 px-1 text-[12px] text-ink2">Some results missing: {d.errors.join(" · ")}</p>}
    </div>
  );
}

/** Pick a portion (or type grams / ml) and the macros fill in. */
function ExtFoodPicker({
  food: initial,
  busy,
  error,
  onBack,
  onSave,
}: {
  food: ExtFood;
  busy: boolean;
  error: string;
  onBack: () => void;
  onSave: (entry: { name: string; quantity: number; unit: string; calories: number; protein: number; carbs: number; fat: number }) => void;
}) {
  const [food, setFood] = useState(initial);
  const [loadErr, setLoadErr] = useState("");
  // Start on a typical single portion (medium, katori, 1 roti…) when there is one
  const [portion, setPortion] = useState(() => {
    const i = initial.portions.findIndex((p) => /medium|katori|1 roti|1 egg|1 cup|serving/i.test(p.label));
    return i >= 0 ? i : 0;
  });
  const [qty, setQty] = useState(1);
  const [custom, setCustom] = useState("");

  useEffect(() => {
    if (initial.complete) return;
    api<{ food: ExtFood }>(`/catalog/lookup/usda/${initial.id}`)
      .then((r) => {
        setFood(r.food);
        // Start on a typical single portion rather than the smallest (a floweret) when there is one
        const i = r.food.portions.findIndex((p) => /medium|1 cup|serving|1 piece/i.test(p.label));
        setPortion(i >= 0 ? i : 0);
      })
      .catch((e) => setLoadErr((e as Error).message));
  }, [initial]);

  const u = food.basis;
  const customAmt = Number(custom);
  const useCustom = custom.trim() !== "" && customAmt > 0;
  const p = food.portions[portion] ?? food.portions[0];
  const amount = useCustom ? customAmt : p.amount * qty;
  const k = amount / 100;
  const v = {
    calories: Math.round(food.per100.kcal * k),
    protein: Math.round(food.per100.protein * k * 10) / 10,
    carbs: Math.round(food.per100.carbs * k * 10) / 10,
    fat: Math.round(food.per100.fat * k * 10) / 10,
  };
  const extra = [
    food.per100.fiber != null && `fibre ${(food.per100.fiber * k).toFixed(1)} g`,
    food.per100.sugar != null && `sugar ${(food.per100.sugar * k).toFixed(1)} g`,
    food.per100.sodiumMg != null && `sodium ${Math.round(food.per100.sodiumMg * k)} mg`,
  ].filter(Boolean);
  const loading = !food.complete && !loadErr;

  return (
    <div>
      <Label>{food.name}</Label>
      <p className="-mt-1 px-1 text-[13px] text-ink2">
        {food.source === "ifct"
          ? food.note
          : food.source === "off"
            ? `Pack label values from Open Food Facts${food.india === false ? ", product sold outside India" : ""} (community data: check against your pack)`
            : "Lab values from USDA FoodData Central (US data)"}{" "}
        ·{" "}
        {food.per100.kcal} kcal per 100 {u}
      </p>

      <Label>Portion size</Label>
      {loading ? (
        <p className="px-1 text-[15px] text-ink2">Loading portion sizes…</p>
      ) : (
        <List>
          {food.portions.map((x, i) => (
            <Row
              key={x.label}
              label={x.label}
              value={!useCustom && i === portion ? <span className="text-accent">✓</span> : undefined}
              onClick={() => {
                setPortion(i);
                setCustom("");
              }}
            />
          ))}
          <Field label="Or exact amount" suffix={u} inputMode="decimal" placeholder={`e.g. 150`} value={custom} onChange={(e) => setCustom(e.target.value)} />
        </List>
      )}
      {loadErr && <ErrorText>{loadErr}</ErrorText>}

      <div className="mt-4 rounded-2xl bg-card p-5">
        {!useCustom && (
          <>
            <Stepper value={qty} onChange={setQty} step={0.5} min={0.5} max={20} format={(n) => `${n}×`} />
            <p className="mt-2 text-center text-[15px] text-ink2">{p.label}</p>
          </>
        )}
        <p className="mt-1 text-center text-[13px] text-ink2">= {Math.round(amount)} {u}</p>
        <div className="mt-4 grid grid-cols-4 gap-2 text-center">
          <Stat label="kcal" value={v.calories} />
          <Stat label="protein" value={`${Math.round(v.protein)} g`} />
          <Stat label="carbs" value={`${Math.round(v.carbs)} g`} />
          <Stat label="fat" value={`${Math.round(v.fat)} g`} />
        </div>
        {extra.length > 0 && <p className="mt-3 text-center text-[13px] text-ink2">{extra.join(" · ")}</p>}
      </div>
      <button className="mt-3 px-1 text-[15px] text-accent" onClick={onBack}>
        ← Back to search
      </button>
      <ErrorText>{error}</ErrorText>
      <SaveButton
        busy={busy}
        disabled={loading || amount <= 0}
        onClick={() =>
          onSave({
            name: food.name.slice(0, 120),
            quantity: useCustom ? 1 : qty,
            unit: useCustom ? `${Math.round(customAmt)} ${u}` : p.label.slice(0, 80),
            ...v,
          })
        }
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-fill py-2">
      <div className="text-[17px] font-semibold tabular-nums">{value}</div>
      <div className="text-[12px] text-ink2">{label}</div>
    </div>
  );
}

// ---------- Drink ----------

function DrinkForm({ save, busy, error }: FormProps) {
  const [type, setType] = useState("water");
  const [ml, setMl] = useState(250);
  return (
    <div>
      <Chips
        value={type}
        onChange={setType}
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

// ---------- Exercise ----------

function ExerciseForm({ save, busy, error }: FormProps) {
  const [list, setList] = useState<Exercise[]>(exerciseCache ?? []);
  const [cat, setCat] = useState("Strength");
  const [picked, setPicked] = useState<Exercise | null>(null);
  const [customName, setCustomName] = useState("");
  const [custom, setCustom] = useState(false);
  const [duration, setDuration] = useState(45);
  const [intensity, setIntensity] = useState<"low" | "moderate" | "high">("moderate");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    if (exerciseCache) return;
    api<{ exercises: Exercise[] }>("/catalog/exercises").then((r) => {
      exerciseCache = r.exercises;
      setList(r.exercises);
    });
  }, []);

  const cats = [...new Set(list.map((e) => e.category))];

  if (!picked && !custom) {
    return (
      <div>
        <Chips value={cat} onChange={setCat} options={cats.map((c) => ({ value: c, label: c }))} />
        <div className="mt-4">
          <List>
            {list
              .filter((e) => e.category === cat)
              .map((e) => (
                <Row key={e.id} label={e.name} chevron onClick={() => setPicked(e)} />
              ))}
            <Row label={<span className="text-accent">+ Something else</span>} onClick={() => setCustom(true)} />
          </List>
        </div>
      </div>
    );
  }

  return (
    <div>
      {custom ? (
        <List>
          <Field label="Activity" placeholder="e.g. Kabaddi" value={customName} onChange={(e) => setCustomName(e.target.value)} />
        </List>
      ) : (
        <p className="px-1 text-[20px] font-semibold">{picked!.name}</p>
      )}
      <button className="mt-2 px-1 text-[15px] text-accent" onClick={() => { setPicked(null); setCustom(false); }}>
        ← Change exercise
      </button>
      <Label>Duration</Label>
      <div className="rounded-2xl bg-card p-5">
        <Stepper value={duration} onChange={setDuration} step={5} min={5} max={300} format={(v) => `${v} min`} />
        <div className="mt-4 grid grid-cols-5 gap-2">
          {[15, 30, 45, 60, 90].map((v) => (
            <button key={v} onClick={() => setDuration(v)} className={cx("pressable rounded-xl py-2 text-[15px] font-medium", duration === v ? "bg-accent text-white" : "bg-fill")}>
              {v}
            </button>
          ))}
        </div>
      </div>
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
      <div className="mt-4">
        <TextInput placeholder="Notes (sets, reps, PRs…)" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <ErrorText>{error}</ErrorText>
      <SaveButton
        busy={busy}
        disabled={custom && !customName.trim()}
        onClick={() =>
          save("/logs/exercise", {
            exerciseId: picked?.id,
            name: custom ? customName : undefined,
            durationMin: duration,
            intensity,
            notes: notes || undefined,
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
