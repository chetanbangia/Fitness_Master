/**
 * Vitamins, minerals, fibre and sodium: the same keys, units and daily targets as backend/src/micros.ts.
 * Targets are the ICMR-NIN 2020 Recommended Dietary Allowances for Indians (sedentary adult); potassium is
 * its adequate intake; sodium is a limit (WHO: under 2,000 mg a day, about 5 g salt).
 */

export const MICRO_KEYS = [
  "fiber",
  "sodium",
  "calcium",
  "magnesium",
  "iron",
  "zinc",
  "potassium",
  "phosphorus",
  "selenium",
  "vitA",
  "vitC",
  "vitD",
  "vitE",
  "vitK",
  "b1",
  "b2",
  "b3",
  "b6",
  "folate",
  "b12",
] as const;
export type MicroKey = (typeof MICRO_KEYS)[number];
export type Micros = Partial<Record<MicroKey, number>>;

export interface MicroMeta {
  label: string;
  short: string;
  unit: "g" | "mg" | "µg";
  group: "mineral" | "vitamin" | "other";
  /** ICMR-NIN 2020 RDA [men, women]; null for fibre (from the calorie target) and sodium (a limit). */
  rda: [number, number] | null;
  /** What it does, in a few words. */
  why: string;
  /** Everyday Indian sources. */
  sources: string;
}

export const MICRO_META: Record<MicroKey, MicroMeta> = {
  fiber: { label: "Fibre", short: "Fibre", unit: "g", group: "other", rda: null, why: "Digestion, steady blood sugar", sources: "whole dals, rajma, chana, atta, vegetables, fruit" },
  sodium: { label: "Sodium", short: "Sodium", unit: "mg", group: "other", rda: null, why: "Too much raises blood pressure", sources: "salt, pickles, papad, namkeen, sauces" },
  calcium: { label: "Calcium", short: "Calcium", unit: "mg", group: "mineral", rda: [1000, 1000], why: "Bones and teeth, muscles", sources: "curd, milk, paneer, ragi, til" },
  magnesium: { label: "Magnesium", short: "Magnesium", unit: "mg", group: "mineral", rda: [440, 370], why: "Muscles and nerves, sleep, energy", sources: "bajra, ragi, rajma, chana, almonds, peanuts, pumpkin and flax seeds" },
  iron: { label: "Iron", short: "Iron", unit: "mg", group: "mineral", rda: [19, 29], why: "Carries oxygen in the blood", sources: "dal, chana, rajma, palak, bajra, jaggery; with lemon or amla" },
  zinc: { label: "Zinc", short: "Zinc", unit: "mg", group: "mineral", rda: [17, 13.2], why: "Immunity, healing, testosterone", sources: "chana, rajma, pumpkin seeds, cashews, eggs, chicken" },
  potassium: { label: "Potassium", short: "Potassium", unit: "mg", group: "mineral", rda: [3500, 3500], why: "Blood pressure, muscle cramps", sources: "banana, coconut water, potato, dal, curd" },
  phosphorus: { label: "Phosphorus", short: "Phosphorus", unit: "mg", group: "mineral", rda: [1000, 1000], why: "Bones, energy", sources: "milk, paneer, dal, whole grains" },
  selenium: { label: "Selenium", short: "Selenium", unit: "µg", group: "mineral", rda: [40, 40], why: "Thyroid, antioxidant", sources: "eggs, fish, whole wheat, sunflower seeds" },
  vitA: { label: "Vitamin A", short: "Vit A", unit: "µg", group: "vitamin", rda: [1000, 840], why: "Eyesight, skin, immunity", sources: "carrot, papaya, mango, palak, methi" },
  vitC: { label: "Vitamin C", short: "Vit C", unit: "mg", group: "vitamin", rda: [80, 65], why: "Immunity, iron absorption, skin", sources: "amla, guava, orange, mosambi, lemon" },
  vitD: { label: "Vitamin D", short: "Vit D", unit: "µg", group: "vitamin", rda: [15, 15], why: "Bones, muscles, immunity", sources: "mostly sunlight (15–20 min of midday sun); eggs and fish add a little" },
  vitE: { label: "Vitamin E", short: "Vit E", unit: "mg", group: "vitamin", rda: [10, 7.5], why: "Antioxidant, skin", sources: "almonds, sunflower seeds, peanuts, oils" },
  vitK: { label: "Vitamin K", short: "Vit K", unit: "µg", group: "vitamin", rda: [55, 55], why: "Blood clotting, bones", sources: "palak, methi, other greens" },
  b1: { label: "Vitamin B1 (thiamine)", short: "B1", unit: "mg", group: "vitamin", rda: [1.4, 1.4], why: "Turns food into energy", sources: "whole wheat atta, dal, peanuts" },
  b2: { label: "Vitamin B2 (riboflavin)", short: "B2", unit: "mg", group: "vitamin", rda: [2.0, 1.9], why: "Energy, skin, eyes", sources: "milk, curd, eggs, almonds" },
  b3: { label: "Vitamin B3 (niacin)", short: "B3", unit: "mg", group: "vitamin", rda: [14, 11], why: "Energy, nerves, skin", sources: "peanuts, chicken, fish, whole grains" },
  b6: { label: "Vitamin B6", short: "B6", unit: "mg", group: "vitamin", rda: [1.9, 1.9], why: "Protein use, brain, mood", sources: "banana, chana, potato, chicken" },
  folate: { label: "Folate (B9)", short: "Folate", unit: "µg", group: "vitamin", rda: [300, 220], why: "New cells and blood", sources: "dal, chana, rajma, palak, methi, sprouts" },
  b12: { label: "Vitamin B12", short: "B12", unit: "µg", group: "vitamin", rda: [2.5, 2.5], why: "Nerves and blood; only in animal foods", sources: "milk, curd, paneer, eggs, fish, chicken; vegetarians often need a supplement" },
};

export const SODIUM_LIMIT_MG = 2000;

/** The daily target: the RDA for the gender (the midpoint when unknown); fibre from the plan; sodium is a limit. */
export function microTarget(key: MicroKey, gender: string | null | undefined, fiberG?: number): number | null {
  if (key === "sodium") return SODIUM_LIMIT_MG;
  if (key === "fiber") return fiberG ?? null;
  const [m, f] = MICRO_META[key].rda!;
  return gender === "male" ? m : gender === "female" ? f : (m + f) / 2;
}

/** "0.42", "8.6", "37", "1,240". */
export function microNum(v: number) {
  if (v >= 100) return Math.round(v).toLocaleString("en-IN");
  if (v >= 10) return String(Math.round(v));
  if (v >= 1) return String(Math.round(v * 10) / 10);
  return String(Math.round(v * 100) / 100);
}

export const microText = (k: MicroKey, v: number) => `${microNum(v)} ${MICRO_META[k].unit}`;

const sig = (v: number) => (v === 0 ? 0 : Number(v.toPrecision(3)));

export function scaleMicros(m: Micros | null | undefined, factor: number): Micros | null {
  if (!m) return null;
  const out: Micros = {};
  for (const k of MICRO_KEYS) if (m[k] != null) out[k] = sig(m[k]! * factor);
  return Object.keys(out).length ? out : null;
}

/** Sum of what is known; `known[k]` counts how many of the list had the nutrient. */
export function sumMicros(list: (Micros | null | undefined)[]) {
  const total: Micros = {};
  const known: Partial<Record<MicroKey, number>> = {};
  for (const m of list) {
    if (!m) continue;
    for (const k of MICRO_KEYS) {
      if (m[k] == null) continue;
      total[k] = (total[k] ?? 0) + m[k]!;
      known[k] = (known[k] ?? 0) + 1;
    }
  }
  return { total, known };
}

/** The nutrients worth showing on a small preview: the ones this portion gives most of the day's need. */
export function topMicros(m: Micros | null | undefined, gender: string | null | undefined, n = 4): { key: MicroKey; pct: number }[] {
  if (!m) return [];
  return MICRO_KEYS.filter((k) => k !== "sodium" && k !== "fiber" && m[k] != null)
    .map((k) => ({ key: k, pct: (m[k]! / microTarget(k, gender)!) * 100 }))
    .filter((x) => x.pct >= 5)
    .sort((a, b) => b.pct - a.pct)
    .slice(0, n);
}

// ---------- Safe upper limits ----------

export interface UpperLimit {
  /** Tolerable upper intake level a day, adults (same unit as the key). */
  max: number;
  /** The limit is for tablets and powders only: from food the same nutrient is not harmful. */
  suppOnly?: boolean;
  /** What too much does. */
  risk: string;
  note?: string;
}

/**
 * Tolerable upper intake levels for adults: the most a day that is unlikely to cause harm (US National
 * Academies, as the NIH Office of Dietary Supplements lists them). Sodium uses the WHO limit above.
 * Nutrients with no known harm from too much (B1, B2, B12, K, potassium from food) have none.
 */
export const MICRO_UL: Partial<Record<MicroKey, UpperLimit>> = {
  sodium: { max: SODIUM_LIMIT_MG, risk: "Raises blood pressure; strains heart and kidneys over time" },
  calcium: { max: 2500, risk: "Kidney stones and constipation; blocks iron and zinc" },
  iron: { max: 45, risk: "Stomach upset and constipation; builds up in the liver over time" },
  zinc: { max: 40, risk: "Nausea; lowers copper and weakens immunity over time" },
  magnesium: { max: 350, suppOnly: true, risk: "Diarrhoea and cramps", note: "The limit counts tablets only: magnesium from food is safe." },
  phosphorus: { max: 4000, risk: "Weakens bones when calcium is low" },
  selenium: { max: 400, risk: "Hair and nail loss, nerve problems" },
  vitA: { max: 3000, suppOnly: true, risk: "Liver damage and headaches; harmful in pregnancy", note: "The limit counts tablets only: vitamin A from carrots, papaya and greens is safe." },
  vitC: { max: 2000, risk: "Diarrhoea; kidney stones" },
  vitD: {
    max: 100,
    risk: "Too much calcium in the blood: nausea, weakness, kidney damage",
    note: "A weekly 60,000 IU dose goes over on the day it is taken by design: fine when a doctor prescribed it, not on top of daily D3.",
  },
  vitE: { max: 1000, suppOnly: true, risk: "Bleeding risk", note: "The limit counts tablets only." },
  b3: { max: 35, suppOnly: true, risk: "Skin flushing; liver strain at high doses", note: "The limit counts tablets only: niacin from food is safe." },
  b6: { max: 100, risk: "Nerve damage: numbness and tingling in hands and feet" },
  folate: { max: 1000, suppOnly: true, risk: "Can hide a B12 deficiency until nerves are harmed", note: "The limit counts folic acid tablets only: folate from dal and greens is safe." },
};

const SUPP_UNIT = /tablet|capsule|softgel|sachet|\bdrops?\b|\bcap\b|\btab\b/i;
const SUPP_NAME = /vitamin|multivit|supplement|neurobion|shelcal|limcee|zincovit|supradyn|revital|uprise|becosules|glycinate|citrate|ferrous|methylcobalamin|folic acid|\bd3\b|\b60k\b|omega|fish oil/i;

/** A tablet, capsule or other supplement, by its portion or name. */
export const isSupplement = (f: { name: string; unit: string }) => SUPP_UNIT.test(f.unit) || SUPP_NAME.test(f.name);

export interface Overload {
  key: MicroKey;
  total: number;
  limit: UpperLimit;
  /** What it came from, largest first (same food logged twice is one line). */
  parts: { name: string; amount: number; share: number }[];
}

/** Nutrients over their safe daily limit, and which foods or tablets put them there. */
export function overloads(food: { name: string; unit: string; micros: Micros | null }[]): Overload[] {
  const out: Overload[] = [];
  for (const [k, limit] of Object.entries(MICRO_UL) as [MicroKey, UpperLimit][]) {
    const by = new Map<string, number>();
    for (const f of food) {
      const v = f.micros?.[k];
      if (!v || (limit.suppOnly && !isSupplement(f))) continue;
      by.set(f.name, (by.get(f.name) ?? 0) + v);
    }
    const total = [...by.values()].reduce((a, b) => a + b, 0);
    if (total <= limit.max) continue;
    const parts = [...by.entries()].map(([name, amount]) => ({ name, amount, share: amount / total })).sort((a, b) => b.amount - a.amount);
    out.push({ key: k, total, limit, parts });
  }
  return out.sort((a, b) => b.total / b.limit.max - a.total / a.limit.max);
}
