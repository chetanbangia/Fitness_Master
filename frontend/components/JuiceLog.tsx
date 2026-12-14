"use client";

import { useEffect, useState } from "react";
import { api, type Juice } from "@/lib/api";
import { scaleMicros } from "@/lib/micros";
import { Label, SaveButton, Stat } from "./FoodLookup";
import { MicroPreview } from "./Micros";
import { Chips, cx, ErrorText, Field, List, Row, Stepper } from "./ui";

let juiceCache: { juices: Juice[]; sugarTspG: number } | null = null;

/** Sugar per teaspoon: IFCT white sugar, 5 g (the server adds the same). */
const SUGAR_KCAL_PER_G = 3.87;

const MEALS = [
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch", label: "Lunch" },
  { value: "snack", label: "Snack" },
  { value: "dinner", label: "Dinner" },
];

/**
 * Fresh juices (beetroot, carrot, amla…): pick one, say how much you drank, and its protein, calories,
 * vitamins and minerals are logged with the meal; the ml also count toward water.
 */
export function JuiceList({ group = "juice", onPick, onPlain }: { group?: "juice" | "milk"; onPick: (j: Juice) => void; onPlain: () => void }) {
  const [data, setData] = useState(juiceCache);
  const [error, setError] = useState("");
  useEffect(() => {
    if (juiceCache) return;
    api<{ juices: Juice[]; sugarTspG: number }>("/catalog/juices")
      .then((r) => {
        juiceCache = r;
        setData(r);
      })
      .catch((e) => setError((e as Error).message));
  }, []);
  return (
    <div>
      <Label>{group === "milk" ? "Milk · calcium, protein and more counted" : "Fresh juices · nutrition counted"}</Label>
      {error && <ErrorText>{error}</ErrorText>}
      {!data && !error && <p className="px-1 text-[15px] text-ink2">Loading juices…</p>}
      {data && (
        <List>
          {data.juices.filter((j) => (j.group ?? "juice") === group).map((j) => (
            <Row
              key={j.id}
              icon={<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-fill text-[19px]" aria-hidden>{j.emoji}</span>}
              label={j.name}
              detail={`${j.hindi} · ${j.note}`}
              chevron
              onClick={() => onPick(j)}
            />
          ))}
        </List>
      )}
      <button type="button" className="mt-3 px-1 text-[15px] text-accent" onClick={onPlain}>
        {group === "milk" ? "Count only the ml (no nutrition)" : "Packaged or other juice: count only the ml"}
      </button>
    </div>
  );
}

export function JuicePicker({
  juice,
  initialMeal,
  save,
  busy,
  error,
  onBack,
}: {
  juice: Juice;
  initialMeal: string;
  save: (path: string, body: object) => Promise<void>;
  busy: boolean;
  error: string;
  onBack: () => void;
}) {
  const milk = juice.group === "milk";
  const presets = juice.shot ? [30, 50, 100, 200] : [150, 200, 250, 300];
  const [ml, setMl] = useState(juice.shot ? 30 : 250);
  const [custom, setCustom] = useState("");
  const [sugar, setSugar] = useState(0);
  const [meal, setMeal] = useState(initialMeal);
  const customMl = Number(custom);
  const amount = custom.trim() !== "" && customMl > 0 ? customMl : ml;
  const k = amount / 100;
  const sugarG = sugar * (juiceCache?.sugarTspG ?? 5);
  const p = juice.per100;
  const v = {
    kcal: Math.round(p.kcal * k + sugarG * SUGAR_KCAL_PER_G),
    protein: Math.round(p.protein * k * 10) / 10,
    carbs: Math.round((p.carbs * k + sugarG) * 10) / 10,
    sugar: Math.round((p.sugar * k + sugarG) * 10) / 10,
  };
  const valid = amount >= 10 && amount <= 2000;

  return (
    <div>
      <Label>
        {juice.emoji} {juice.name}
      </Label>
      <p className="-mt-1 px-1 text-[13px] leading-snug text-ink2">
        {milk ? (
          <>{juice.hindi}. Values from the ICMR-NIN Indian food tables (packet milk: FSSAI standard).</>
        ) : (
          <>
        Fresh, undiluted: about the same as the raw {juice.name.toLowerCase().includes("coconut") || juice.name.toLowerCase().includes("sugarcane") ? "drink" : "produce"} per 100 ml, with most of the fibre left in the pulp
        (ICMR-NIN Indian food tables).
          </>
        )}
      </p>

      <Label>How much did you drink?</Label>
      <div className="rounded-2xl bg-card p-5">
        <Stepper
          value={ml}
          onChange={(x) => {
            setMl(x);
            setCustom("");
          }}
          step={juice.shot ? 10 : 50}
          min={10}
          max={1000}
          format={(x) => `${x} ml`}
        />
        <div className="mt-4 grid grid-cols-4 gap-2">
          {presets.map((x) => (
            <button
              type="button"
              key={x}
              onClick={() => {
                setMl(x);
                setCustom("");
              }}
              className={cx("pressable rounded-xl py-2 text-[15px] font-medium", amount === x ? "bg-accent text-white" : "bg-fill")}
            >
              {x}
            </button>
          ))}
        </div>
        <p className="mt-2 text-center text-[12px] text-ink2">{juice.shot ? "A shot is about 30 ml; mix it in water as usual" : "A glass is about 250 ml"}</p>
      </div>
      <div className="mt-3">
        <List>
          <Field label="Or exact amount" suffix="ml" inputMode="numeric" placeholder="e.g. 180" value={custom} onChange={(e) => setCustom(e.target.value)} />
        </List>
      </div>

      <Label>Sugar added</Label>
      <div className="rounded-2xl bg-card p-4">
        <Stepper value={sugar} onChange={setSugar} step={1} min={0} max={6} format={(x) => (x ? `${x} tsp` : "None")} />
      </div>

      <Label>Meal</Label>
      <Chips value={meal} onChange={setMeal} options={MEALS} />

      <div className="mt-4 rounded-2xl bg-card p-5">
        <p className="text-center text-[13px] text-ink2">In {Math.round(amount)} ml</p>
        <div className="mt-3 grid grid-cols-4 gap-2 text-center">
          <Stat label="kcal" value={v.kcal} />
          <Stat label="protein" value={`${v.protein} g`} />
          <Stat label="carbs" value={`${Math.round(v.carbs)} g`} />
          <Stat label="sugar" value={`${Math.round(v.sugar)} g`} />
        </div>
        <MicroPreview micros={scaleMicros(p.micros, k)} note={milk ? undefined : "Fresh juice loses some vitamin C if it stands."} />
      </div>

      <button type="button" className="mt-3 px-1 text-[15px] text-accent" onClick={onBack}>
        ← {milk ? "Other milk" : "All juices"}
      </button>
      <ErrorText>{error || (!valid ? "Between 10 and 2,000 ml" : "")}</ErrorText>
      <SaveButton busy={busy} disabled={!valid} onClick={() => save("/logs/food", { meal, juiceId: juice.id, ml: Math.round(amount), sugarTsp: sugar, quantity: 1 })} />
    </div>
  );
}
