/**
 * Supplements in the food list: multivitamins and minerals, protein powders and creatine.
 *
 * Values are per one tablet / capsule / scoop as printed on Indian packs, where the listings agree:
 *  - Shelcal 500 / HD (Torrent): calcium carbonate 1,250 mg = 500 mg calcium; vitamin D3 250 / 500 IU
 *  - Neurobion Forte (P&G): B1 10 mg, B2 10 mg, niacinamide 45 mg, B6 3 mg, B12 15 µg
 *  - Uprise-D3 60K: 60,000 IU vitamin D3 (one a week); Limcee: 500 mg vitamin C
 *  - HK Vitals Multivitamin: the minerals and vitamin C that retail listings agree on (the rest varies by batch)
 *  - Protein powders: per scoop from the brand's label
 * Labels change between batches, so the app opens every supplement with these values filled in and lets
 * the member change them to match their pack; the edited version is saved to My foods. Products whose
 * amounts could not be confirmed (empty micros) open with blank fields to fill in once from the pack.
 */
import type { Micros } from "./micros.js";

/** [name, unit, kcal, protein g, carbs g, fat g, vitamins and minerals per unit] */
export type Supplement = [string, string, number, number, number, number, Micros];

export const SUPPLEMENT_CATEGORY = "Supplements";

const IU_D = 0.025; // vitamin D: 1 IU = 0.025 µg

export const SUPPLEMENTS: Supplement[] = [
  // Multivitamins
  ["HK Vitals Multivitamin", "1 tablet", 0, 0, 0, 0, { calcium: 100, magnesium: 44, zinc: 13.2, vitC: 65 }],
  ["HK Vitals Multivitamin Plus Men", "1 tablet", 0, 0, 0, 0, { calcium: 150, magnesium: 132, zinc: 17, vitC: 80 }],
  ["Revital H Men", "1 capsule", 0, 0, 0, 0, {}],
  ["Supradyn Daily", "1 tablet", 0, 0, 0, 0, {}],
  ["Zincovit", "1 tablet", 0, 0, 0, 0, {}],
  ["Neurobion Forte", "1 tablet", 0, 0, 0, 0, { b1: 10, b2: 10, b3: 45, b6: 3, b12: 15 }],
  // Single vitamins and minerals
  ["Shelcal 500 (calcium + D3)", "1 tablet", 0, 0, 0, 0, { calcium: 500, vitD: 250 * IU_D }],
  ["Shelcal HD (calcium + D3)", "1 tablet", 0, 0, 0, 0, { calcium: 500, vitD: 500 * IU_D }],
  ["Uprise-D3 60K (vitamin D3, weekly)", "1 capsule", 0, 0, 0, 0, { vitD: 60000 * IU_D }],
  ["Vitamin D3 2000 IU", "1 tablet", 0, 0, 0, 0, { vitD: 2000 * IU_D }],
  ["Limcee (vitamin C 500 mg)", "1 tablet", 0, 0, 0, 0, { vitC: 500 }],
  ["Vitamin B12 (methylcobalamin 1500 mcg)", "1 tablet", 0, 0, 0, 0, { b12: 1500 }],
  ["Magnesium (glycinate, 200 mg)", "1 tablet", 0, 0, 0, 0, { magnesium: 200 }],
  ["Iron (ferrous ascorbate, 100 mg)", "1 tablet", 0, 0, 0, 0, { iron: 100 }],
  ["Zinc (50 mg)", "1 tablet", 0, 0, 0, 0, { zinc: 50 }],
  // Protein powders
  ["Optimum Nutrition Gold Standard 100% Whey", "1 scoop (31 g)", 120, 24, 3, 1.5, {}],
  ["MyProtein Impact Whey Protein", "1 scoop (25 g)", 103, 21, 1, 1.9, {}],
  ["MuscleBlaze Raw Whey Protein 80%", "1 scoop (30 g)", 117, 24, 2, 1.5, {}],
  ["Whey protein isolate (unflavoured)", "1 scoop (30 g)", 110, 27, 0.5, 0.3, {}],
  ["Plant protein (pea)", "1 scoop (30 g)", 115, 24, 2, 2, {}],
  // Creatine
  ["Creatine monohydrate (3 g)", "1 scoop (3 g)", 0, 0, 0, 0, {}],
  ["Creatine monohydrate (5 g)", "1 scoop (5 g)", 0, 0, 0, 0, {}],
];

export const supplementByName = (name: string) => SUPPLEMENTS.find((s) => s[0] === name);
