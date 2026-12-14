"use client";

import { useEffect, useState } from "react";
import { api, type ExtFood, type FoodLookup } from "@/lib/api";
import { scaleMicros, type Micros } from "@/lib/micros";
import { MicroPreview } from "./Micros";
import { Button, ErrorText, Field, List, Row, Stepper } from "./ui";

/** Shared pieces of the log sheets: buttons, labels, and the online food lookup with its portion picker. */

export function SaveButton({ busy, onClick, disabled, children = "Add" }: { busy: boolean; onClick: () => void; disabled?: boolean; children?: React.ReactNode }) {
  return (
    <Button className="mt-5 w-full" loading={busy} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  );
}

export function Label({ children }: { children: React.ReactNode }) {
  return <p className="mt-5 mb-2 px-1 text-[13px] font-medium uppercase tracking-wide text-ink2">{children}</p>;
}

export const num = (s: string) => (s.trim() === "" ? undefined : Number(s));

// ---------- Online lookup: Open Food Facts (packaged) + USDA (generic foods) ----------

const lookupCache = new Map<string, FoodLookup>();

export type OnlineState = { q: string; loading: boolean; data: FoodLookup | null; error: string };

/** Searches the food databases 0.7 s after typing stops (3+ letters, or a barcode). */
export function useOnlineLookup(query: string, intl: boolean): OnlineState {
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

export function OnlineResults({ state, onPick, onIntl }: { state: OnlineState; onPick: (f: ExtFood) => void; onIntl: () => void }) {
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
export function ExtFoodPicker({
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
  onSave: (entry: { name: string; quantity: number; unit: string; calories: number; protein: number; carbs: number; fat: number; micros?: Micros }) => void;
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
  const micros = scaleMicros(food.per100.micros, k);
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
        {!loading && <MicroPreview micros={micros} note={food.source === "off" ? (food.note ?? "From the pack label: many labels list only a few.") : undefined} />}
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
            ...(micros ? { micros } : {}),
          })
        }
      />
    </div>
  );
}

export function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-fill py-2">
      <div className="text-[17px] font-semibold tabular-nums">{value}</div>
      <div className="text-[12px] text-ink2">{label}</div>
    </div>
  );
}
