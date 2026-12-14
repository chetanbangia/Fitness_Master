"use client";

import { useState } from "react";
import { api, type ExtFood, type Ingredient, type UserFood } from "@/lib/api";
import { ExtFoodPicker, Label, num, OnlineResults, SaveButton, Stat, useOnlineLookup } from "./FoodLookup";
import { Button, Chips, ErrorText, Field, List, Row, Segmented, Stepper, TextInput, useToast } from "./ui";

type Kind = "salad" | "meal" | "food";
type Mode = "ingredients" | "macros";

const UNIT: Record<Kind, string> = { salad: "1 bowl", meal: "1 plate", food: "1 serving" };

/**
 * Make your own salad or meal: add ingredients (from the Indian food tables, packaged products, or by hand)
 * or type the macros yourself. It's saved to My foods, so next time it's one tap.
 */
export function MealBuilder({
  meal,
  save,
  busy,
  error,
  onBack,
}: {
  meal: string;
  save: (path: string, body: object) => Promise<void>;
  busy: boolean;
  error: string;
  /** saved = a new food was stored (the list should reload) */
  onBack: (saved: boolean) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind>("salad");
  const [mode, setMode] = useState<Mode>("ingredients");
  const [unit, setUnit] = useState(UNIT.salad);
  const [items, setItems] = useState<Ingredient[]>([]);
  const [servings, setServings] = useState(1);
  const [m, setM] = useState({ calories: "", protein: "", carbs: "", fat: "" });
  // Adding an ingredient
  const [q, setQ] = useState("");
  const [ext, setExt] = useState<ExtFood | null>(null);
  const [byHand, setByHand] = useState(false);
  const [h, setH] = useState({ name: "", amount: "", calories: "", protein: "", carbs: "", fat: "" });
  const [intl, setIntl] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const online = useOnlineLookup(ext || byHand || mode !== "ingredients" ? "" : q, intl);

  const total = (k: "calories" | "protein" | "carbs" | "fat") => items.reduce((s, i) => s + i[k], 0);
  const per =
    mode === "ingredients"
      ? { calories: total("calories") / servings, protein: total("protein") / servings, carbs: total("carbs") / servings, fat: total("fat") / servings }
      : { calories: Number(m.calories) || 0, protein: num(m.protein) ?? 0, carbs: num(m.carbs) ?? 0, fat: num(m.fat) ?? 0 };
  const ready = name.trim() && (mode === "ingredients" ? items.length > 0 : m.calories.trim() !== "");

  const pickKind = (k: Kind) => {
    if (unit === UNIT[kind]) setUnit(UNIT[k]);
    setKind(k);
  };

  async function store(): Promise<UserFood | null> {
    setSaving(true);
    setErr("");
    try {
      const body =
        mode === "ingredients"
          ? { name: name.trim(), kind, unit: unit.trim() || UNIT[kind], ingredients: items, servings }
          : { name: name.trim(), kind, unit: unit.trim() || UNIT[kind], calories: per.calories, protein: per.protein, carbs: per.carbs, fat: per.fat };
      const r = await api<{ food: UserFood }>("/me/foods", { method: "POST", body });
      return r.food;
    } catch (e) {
      setErr((e as Error).message);
      return null;
    } finally {
      setSaving(false);
    }
  }

  // ---- Picking an ingredient ----
  if (ext) {
    return (
      <ExtFoodPicker
        food={ext}
        busy={false}
        error=""
        onBack={() => setExt(null)}
        onSave={(e) => {
          setItems([...items, { name: e.name, amount: e.quantity === 1 ? e.unit : `${e.quantity} × ${e.unit}`, calories: e.calories, protein: e.protein, carbs: e.carbs, fat: e.fat, micros: e.micros ?? null }]);
          setExt(null);
          setQ("");
        }}
      />
    );
  }
  if (byHand) {
    return (
      <div>
        <Label>Ingredient</Label>
        <List>
          <Field label="Name" placeholder="e.g. Sprouts" value={h.name} onChange={(e) => setH({ ...h, name: e.target.value })} />
          <Field label="Amount" placeholder="e.g. 1 katori" value={h.amount} onChange={(e) => setH({ ...h, amount: e.target.value })} />
          <Field label="Calories" suffix="kcal" inputMode="numeric" placeholder="0" value={h.calories} onChange={(e) => setH({ ...h, calories: e.target.value })} />
          <Field label="Protein" suffix="g" inputMode="decimal" placeholder="0" value={h.protein} onChange={(e) => setH({ ...h, protein: e.target.value })} />
          <Field label="Carbs" suffix="g" inputMode="decimal" placeholder="0" value={h.carbs} onChange={(e) => setH({ ...h, carbs: e.target.value })} />
          <Field label="Fat" suffix="g" inputMode="decimal" placeholder="0" value={h.fat} onChange={(e) => setH({ ...h, fat: e.target.value })} />
        </List>
        <button className="mt-3 px-1 text-[15px] text-accent" onClick={() => setByHand(false)}>
          ← Back
        </button>
        <Button
          className="mt-5 w-full"
          disabled={!h.name.trim() || !h.calories.trim()}
          onClick={() => {
            setItems([...items, { name: h.name.trim(), amount: h.amount.trim(), calories: Number(h.calories) || 0, protein: num(h.protein) ?? 0, carbs: num(h.carbs) ?? 0, fat: num(h.fat) ?? 0 }]);
            setH({ name: "", amount: "", calories: "", protein: "", carbs: "", fat: "" });
            setByHand(false);
          }}
        >
          Add ingredient
        </Button>
      </div>
    );
  }

  return (
    <div>
      <Label>New</Label>
      <Chips
        value={kind}
        onChange={pickKind}
        options={[
          { value: "salad" as Kind, label: "🥗 Salad" },
          { value: "meal" as Kind, label: "🍱 Meal" },
          { value: "food" as Kind, label: "🍽️ Food" },
        ]}
      />
      <div className="mt-3">
        <List>
          <Field label="Name" placeholder={kind === "salad" ? "e.g. Paneer sprout salad" : "e.g. Post-workout bowl"} value={name} onChange={(e) => setName(e.target.value)} />
          <Field label="One portion is" placeholder={UNIT[kind]} value={unit} onChange={(e) => setUnit(e.target.value)} />
        </List>
      </div>

      <Label>Macros</Label>
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { value: "ingredients" as Mode, label: "From ingredients" },
          { value: "macros" as Mode, label: "Type them myself" },
        ]}
      />

      {mode === "macros" ? (
        <div className="mt-3">
          <List>
            <Field label="Calories" suffix="kcal" inputMode="numeric" placeholder="per portion" value={m.calories} onChange={(e) => setM({ ...m, calories: e.target.value })} />
            <Field label="Protein" suffix="g" inputMode="decimal" placeholder="0" value={m.protein} onChange={(e) => setM({ ...m, protein: e.target.value })} />
            <Field label="Carbs" suffix="g" inputMode="decimal" placeholder="0" value={m.carbs} onChange={(e) => setM({ ...m, carbs: e.target.value })} />
            <Field label="Fat" suffix="g" inputMode="decimal" placeholder="0" value={m.fat} onChange={(e) => setM({ ...m, fat: e.target.value })} />
          </List>
        </div>
      ) : (
        <>
          {items.length > 0 && (
            <div className="mt-3">
              <List>
                {items.map((i, n) => (
                  <Row
                    key={`${i.name}-${n}`}
                    label={i.name}
                    detail={`${i.amount ? `${i.amount} · ` : ""}${Math.round(i.calories)} kcal · ${Math.round(i.protein)} g protein`}
                    right={
                      <button className="px-2 text-[15px] text-crit-ink" aria-label={`Remove ${i.name}`} onClick={() => setItems(items.filter((_, k) => k !== n))}>
                        Remove
                      </button>
                    }
                  />
                ))}
              </List>
            </div>
          )}
          <div className="mt-3">
            <TextInput placeholder="🔍  Add ingredient (kheera, paneer, sprouts…)" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <OnlineResults state={online} onPick={setExt} onIntl={() => setIntl(true)} />
          <button className="mt-3 px-1 text-[15px] text-accent" onClick={() => setByHand(true)}>
            + Type an ingredient by hand
          </button>
          {items.length > 0 && (
            <div className="mt-4 rounded-2xl bg-card p-5">
              <Stepper value={servings} onChange={setServings} step={1} min={1} max={20} format={(v) => `${v}`} />
              <p className="mt-2 text-center text-[15px] text-ink2">{servings === 1 ? "portion: this is one serving" : "portions it makes"}</p>
            </div>
          )}
        </>
      )}

      {ready && (
        <div className="mt-4 rounded-2xl bg-card p-4">
          <p className="mb-3 text-center text-[13px] text-ink2">Per portion ({unit || UNIT[kind]})</p>
          <div className="grid grid-cols-4 gap-2 text-center">
            <Stat label="kcal" value={Math.round(per.calories)} />
            <Stat label="protein" value={`${Math.round(per.protein)} g`} />
            <Stat label="carbs" value={`${Math.round(per.carbs)} g`} />
            <Stat label="fat" value={`${Math.round(per.fat)} g`} />
          </div>
        </div>
      )}

      <button className="mt-3 px-1 text-[15px] text-accent" onClick={() => onBack(false)}>
        ← Back to food search
      </button>
      <ErrorText>{err || error}</ErrorText>
      <SaveButton
        busy={busy || saving}
        disabled={!ready}
        onClick={async () => {
          const food = await store();
          if (food) await save("/logs/food", { meal, userFoodId: food.id, quantity: 1 });
        }}
      >
        Save &amp; add to {meal}
      </SaveButton>
      <Button
        variant="secondary"
        className="mt-2 w-full"
        disabled={!ready || saving}
        onClick={async () => {
          const food = await store();
          if (food) {
            toast(`Saved to My foods`);
            onBack(true);
          }
        }}
      >
        Just save it for later
      </Button>
    </div>
  );
}
