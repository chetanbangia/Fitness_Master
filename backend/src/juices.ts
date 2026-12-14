/**
 * Fresh juices, from the raw fruit and vegetables in IFCT 2017.
 *
 * Pressing moves the water and what is dissolved in it (sugars, minerals, water-soluble vitamins, most
 * protein) into the juice, so 100 ml of fresh, undiluted juice carries about what 100 g of the produce
 * does; most of the fibre stays in the pulp. Checked against USDA lab values for the juice and the raw
 * food: carrot juice 40 kcal, 0.95 g protein, 0.8 g fibre per 100 g vs raw carrot 41 kcal, 0.93 g, 2.8 g;
 * apple 46 vs 52 kcal, fibre 0.2 vs 2.4 g; orange vitamin C 50 vs 53 mg. So: produce per 100 g, fibre × 0.2.
 * Sugarcane juice and coconut water are already liquids in IFCT and are taken as they are.
 */
import { indianFood, microsOf } from "./indianfoods.js";
import { addMicros, scaleMicros, type Micros } from "./micros.js";

export interface Juice {
  id: string;
  /** Fresh juices, or milk (Drinks → Milk); both log their nutrition and count toward water. */
  group?: "juice" | "milk";
  name: string;
  hindi: string;
  emoji: string;
  /** IFCT codes and their share of the produce (shares add up to 1). */
  parts: [string, number][];
  /** Already a liquid in IFCT: no pulp removed. */
  liquid?: boolean;
  /** Usually taken as a small shot (amla, karela), so the first portion offered is 30 ml. */
  shot?: boolean;
  /** A line on why people drink it, shown in the picker. */
  note: string;
}

export const JUICES: Juice[] = [
  { id: "beetroot", name: "Beetroot juice", hindi: "Chukandar", emoji: "🟣", parts: [["F001", 1]], note: "Nitrates, folate, potassium" },
  { id: "carrot", name: "Carrot juice", hindi: "Gajar", emoji: "🥕", parts: [["F002", 1]], note: "Vitamin A (beta-carotene), potassium" },
  { id: "amla", name: "Amla juice", hindi: "Amla", emoji: "🟢", parts: [["E021", 1]], shot: true, note: "Very high in vitamin C" },
  { id: "abc", name: "ABC juice (apple, beetroot, carrot)", hindi: "Seb, chukandar, gajar", emoji: "🧃", parts: [["E001", 1 / 3], ["F001", 1 / 3], ["F002", 1 / 3]], note: "Vitamin A, folate, potassium" },
  { id: "carrot-beetroot", name: "Carrot & beetroot juice", hindi: "Gajar chukandar", emoji: "🥕", parts: [["F002", 0.5], ["F001", 0.5]], note: "Vitamin A, folate, potassium" },
  { id: "carrot-amla", name: "Carrot & amla juice", hindi: "Gajar amla", emoji: "🥕", parts: [["F002", 0.8], ["E021", 0.2]], note: "Vitamin A and vitamin C" },
  { id: "green", name: "Green juice (palak, cucumber, apple)", hindi: "Palak, kheera, seb", emoji: "🥬", parts: [["C033", 0.3], ["D043", 0.5], ["E001", 0.2]], note: "Vitamin K, folate, magnesium" },
  { id: "lauki", name: "Lauki juice (bottle gourd)", hindi: "Lauki / ghiya", emoji: "🥒", parts: [["D007", 1]], note: "Very low in calories" },
  { id: "karela", name: "Karela juice (bitter gourd)", hindi: "Karela", emoji: "🥒", parts: [["D004", 1]], shot: true, note: "Vitamin C, folate" },
  { id: "tomato", name: "Tomato juice", hindi: "Tamatar", emoji: "🍅", parts: [["D076", 1]], note: "Vitamin C, potassium" },
  { id: "mosambi", name: "Mosambi juice (sweet lime)", hindi: "Mosambi", emoji: "🍋", parts: [["E034", 1]], note: "Vitamin C" },
  { id: "orange", name: "Orange juice", hindi: "Santra", emoji: "🍊", parts: [["E047", 1]], note: "Vitamin C, folate" },
  { id: "pomegranate", name: "Pomegranate juice", hindi: "Anar", emoji: "🔴", parts: [["E055", 1]], note: "Potassium, vitamin K" },
  { id: "watermelon", name: "Watermelon juice", hindi: "Tarbooz", emoji: "🍉", parts: [["E065", 1]], note: "Hydrating, low in calories" },
  { id: "pineapple", name: "Pineapple juice", hindi: "Ananas", emoji: "🍍", parts: [["E053", 1]], note: "Vitamin C, manganese" },
  { id: "sugarcane", name: "Sugarcane juice", hindi: "Ganne ka ras", emoji: "🎋", parts: [["I002", 1]], liquid: true, note: "Mostly sugar: quick energy" },
  { id: "coconut-water", name: "Coconut water", hindi: "Nariyal pani", emoji: "🥥", parts: [["K002", 1]], liquid: true, note: "Potassium, electrolytes" },
  // Milk (Drinks → Milk)
  { id: "milk-toned", group: "milk", name: "Milk (toned)", hindi: "Toned doodh · 3% fat", emoji: "🥛", parts: [["X003", 1]], liquid: true, note: "Calcium, protein, B12" },
  { id: "milk-double-toned", group: "milk", name: "Milk (double toned)", hindi: "Double toned · 1.5% fat", emoji: "🥛", parts: [["X010", 1]], liquid: true, note: "Calcium, protein, B12" },
  { id: "milk-full-cream", group: "milk", name: "Milk (full cream, cow)", hindi: "Gai ka doodh · 4.5% fat", emoji: "🥛", parts: [["L002", 1]], liquid: true, note: "Calcium, protein, B12" },
  { id: "milk-buffalo", group: "milk", name: "Milk (buffalo)", hindi: "Bhains ka doodh · 6.5% fat", emoji: "🥛", parts: [["L001", 1]], liquid: true, note: "Calcium, protein, B12" },
  { id: "milk-skimmed", group: "milk", name: "Milk (skimmed)", hindi: "Skimmed · 0.5% fat", emoji: "🥛", parts: [["X011", 1]], liquid: true, note: "Calcium, protein, B12" },
];

const BY_ID = new Map(JUICES.map((j) => [j.id, j]));
export const juiceById = (id: string) => BY_ID.get(id);

const r1 = (n: number) => Math.round(n * 10) / 10;

/** Nutrition per 100 ml of fresh, undiluted juice. */
export function juicePer100(j: Juice) {
  let kcal = 0, protein = 0, carbs = 0, fat = 0, sugar = 0;
  const micros: (Micros | null)[] = [];
  for (const [code, share] of j.parts) {
    const f = indianFood(code);
    if (!f) throw new Error(`Juice ${j.id}: unknown food ${code}`);
    kcal += f.kcal * share;
    protein += f.protein * share;
    carbs += f.carbs * share;
    fat += f.fat * share;
    sugar += (f.sugar ?? 0) * share;
    const m = microsOf(f);
    if (!j.liquid && m.fiber != null) m.fiber *= 0.2;
    micros.push(scaleMicros(m, share));
  }
  return { kcal: Math.round(kcal), protein: r1(protein), carbs: r1(carbs), fat: r1(fat), sugar: r1(sugar), micros: addMicros(micros, false) ?? {} };
}

/** White sugar per teaspoon (IFCT addition X005, 5 g). */
export const SUGAR_TSP_G = 5;

/** What a glass holds: the juice in ml plus any sugar stirred in. */
export function juiceEntry(j: Juice, ml: number, sugarTsp: number) {
  const p = juicePer100(j);
  const k = ml / 100;
  const sugar = indianFood("X005")!;
  const s = (sugarTsp * SUGAR_TSP_G) / 100;
  return {
    name: sugarTsp ? `${j.name}, ${sugarTsp} tsp sugar` : j.name,
    unit: `${Math.round(ml)} ml`,
    calories: Math.round(p.kcal * k + sugar.kcal * s),
    protein: r1(p.protein * k),
    carbs: r1(p.carbs * k + sugar.carbs * s),
    fat: r1(p.fat * k),
    micros: scaleMicros(p.micros, k),
    fluidMl: ml,
  };
}
