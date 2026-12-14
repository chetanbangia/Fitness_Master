/**
 * Vitamins, minerals, fibre and sodium. A food carries the ones its source knows; a missing key means
 * "not known", never zero. Units are fixed per key (below). Values:
 *  - Indian foods: ICMR-NIN Indian Food Composition Tables 2017 (B12 from USDA, see scripts/build-ifct.mjs)
 *  - Generic foods: USDA FoodData Central; packaged products: the pack label via Open Food Facts
 *
 * Daily targets are the ICMR-NIN 2020 Recommended Dietary Allowances for Indians (sedentary adult);
 * potassium is the ICMR-NIN adequate intake; sodium is a limit (WHO: under 2,000 mg, about 5 g salt).
 */
import { z } from "zod";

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

/** Units: fibre g; sodium, minerals and vitamins C, E, B1-B6 mg; selenium, A (RAE), D, K, folate, B12 µg. */
export const MICRO_UNIT: Record<MicroKey, "g" | "mg" | "µg"> = {
  fiber: "g",
  sodium: "mg",
  calcium: "mg",
  magnesium: "mg",
  iron: "mg",
  zinc: "mg",
  potassium: "mg",
  phosphorus: "mg",
  selenium: "µg",
  vitA: "µg",
  vitC: "mg",
  vitD: "µg",
  vitE: "mg",
  vitK: "µg",
  b1: "mg",
  b2: "mg",
  b3: "mg",
  b6: "mg",
  folate: "µg",
  b12: "µg",
};

/** ICMR-NIN 2020 RDA, sedentary adult: [men, women]. Fibre comes from the calorie target instead. */
export const MICRO_RDA: Record<Exclude<MicroKey, "fiber" | "sodium">, [number, number]> = {
  calcium: [1000, 1000],
  magnesium: [440, 370],
  iron: [19, 29],
  zinc: [17, 13.2],
  potassium: [3500, 3500],
  phosphorus: [1000, 1000],
  selenium: [40, 40],
  vitA: [1000, 840],
  vitC: [80, 65],
  vitD: [15, 15],
  vitE: [10, 7.5],
  vitK: [55, 55],
  b1: [1.4, 1.4],
  b2: [2.0, 1.9],
  b3: [14, 11],
  b6: [1.9, 1.9],
  folate: [300, 220],
  b12: [2.5, 2.5],
};
export const SODIUM_LIMIT_MG = 2000;

export const MICRO_LABEL: Record<MicroKey, string> = {
  fiber: "Fibre",
  sodium: "Sodium",
  calcium: "Calcium",
  magnesium: "Magnesium",
  iron: "Iron",
  zinc: "Zinc",
  potassium: "Potassium",
  phosphorus: "Phosphorus",
  selenium: "Selenium",
  vitA: "Vitamin A",
  vitC: "Vitamin C",
  vitD: "Vitamin D",
  vitE: "Vitamin E",
  vitK: "Vitamin K",
  b1: "Vitamin B1 (thiamine)",
  b2: "Vitamin B2 (riboflavin)",
  b3: "Vitamin B3 (niacin)",
  b6: "Vitamin B6",
  folate: "Folate (B9)",
  b12: "Vitamin B12",
};

/** The daily target for one nutrient (fibre needs the calorie-based target from targets.ts). */
export function microTarget(key: Exclude<MicroKey, "fiber" | "sodium">, gender: string | null | undefined) {
  const [m, f] = MICRO_RDA[key];
  return gender === "male" ? m : gender === "female" ? f : (m + f) / 2;
}

/** Three significant figures: enough for 0.42 mg of B1 and 1,240 mg of potassium alike. */
const sig = (v: number) => (v === 0 ? 0 : Number(v.toPrecision(3)));

export const microsSchema = z
  .object(Object.fromEntries(MICRO_KEYS.map((k) => [k, z.number().min(0).max(1_000_000).optional()])) as Record<MicroKey, z.ZodOptional<z.ZodNumber>>)
  .strip();

/** The same nutrients times a factor (a portion of a per-100 g value, or several servings). */
export function scaleMicros(m: Micros | null | undefined, factor: number): Micros | null {
  if (!m) return null;
  const out: Micros = {};
  for (const k of MICRO_KEYS) if (m[k] != null) out[k] = sig(m[k]! * factor);
  return Object.keys(out).length ? out : null;
}

/** Totals of several foods. A nutrient counts only if every food knows it, unless `partial` is set. */
export function addMicros(list: (Micros | null | undefined)[], partial = true): Micros | null {
  const out: Micros = {};
  for (const k of MICRO_KEYS) {
    const vals = list.map((m) => m?.[k]);
    if (!partial && vals.some((v) => v == null)) continue;
    const known = vals.filter((v): v is number => v != null);
    if (known.length) out[k] = sig(known.reduce((a, b) => a + b, 0));
  }
  return Object.keys(out).length ? out : null;
}

/** Reads a stored JSON value back as Micros, dropping anything unexpected. */
export function asMicros(v: unknown): Micros | null {
  if (!v || typeof v !== "object") return null;
  const out: Micros = {};
  for (const k of MICRO_KEYS) {
    const x = (v as Record<string, unknown>)[k];
    if (typeof x === "number" && Number.isFinite(x)) out[k] = x;
  }
  return Object.keys(out).length ? out : null;
}
