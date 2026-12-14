/**
 * Indian foods, by Indian standards.
 *
 * 1. IFCT 2017: Indian Food Composition Tables (ICMR-National Institute of Nutrition, Hyderabad), the
 *    official values for 542 foods grown and sold in India, analysed from samples across Indian regions.
 *    Per 100 g edible portion. Built by scripts/build-ifct.mjs.
 * 2. A few everyday foods missing from IFCT 2017 (broccoli, curd, oats, toned milk…). They come from
 *    USDA FoodData Central for the same product as sold in India, or the FSSAI-standard pack label,
 *    and say so in `basis`. Carbs are "available" carbs (total minus fibre), the same as IFCT.
 *
 * Portions follow Indian household measures: katori, glass, tsp, roti's worth of atta, and ICMR-NIN
 * "portion sizes" (Dietary Guidelines for Indians: cereals & pulses 30 g raw, vegetables & fruits 100 g,
 * milk 100 ml, fats 5 g, sugar 5 g). Piece sizes (small / medium / large) are typical Indian market
 * sizes, edible weight, marked ≈.
 */
import ifct from "./data/ifct2017.json";
import usdaExtra from "./data/usda-extra.json";
import type { ExtFood, Portion } from "./foodlookup.js";
import type { Micros } from "./micros.js";

interface IndianFood {
  code: string;
  name: string;
  group: string;
  hindi: string | null;
  punjabi: string | null;
  names: string;
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
  fiber: number | null;
  sugar: number | null;
  sodiumMg: number | null;
  /** Vitamins and minerals per 100 g (mg / µg as micros.ts lists them). */
  micros?: Micros;
  /** Where the values come from, when not IFCT. */
  basis?: string;
  liquid?: boolean;
}

const USDA_SAME = "Not in IFCT 2017: USDA values for the same food as sold in India";

const ADDITIONS: IndianFood[] = [
  {
    code: "X001",
    name: "Broccoli",
    group: "Other Vegetables",
    hindi: "Hari phool gobhi",
    punjabi: "Hari phul gobi",
    names: "Broccoli; Hari gobhi; Hari phool gobhi",
    // USDA SR Legacy 170379, Broccoli, raw: the green broccoli (Brassica oleracea var. italica) grown in Punjab and Himachal
    kcal: 34, protein: 2.8, fat: 0.4, carbs: 4.0, fiber: 2.6, sugar: 1.7, sodiumMg: 33,
    basis: USDA_SAME,
  },
  {
    code: "X002",
    name: "Curd, whole milk",
    group: "Milk and Milk Products",
    hindi: "Dahi",
    punjabi: "Dahi",
    names: "Dahi; Curd; Yogurt; Doi; Thayir; Perugu",
    // USDA 171284, Yogurt, plain, whole milk
    kcal: 61, protein: 3.5, fat: 3.3, carbs: 4.7, fiber: 0, sugar: 4.7, sodiumMg: 46,
    basis: USDA_SAME,
  },
  {
    code: "X003",
    name: "Milk, toned",
    group: "Milk and Milk Products",
    hindi: "Toned doodh",
    punjabi: "Toned doodh",
    names: "Toned milk; Doodh; Dudh; Packet milk",
    // FSSAI toned milk: 3.0% fat, 8.5% SNF; typical Indian pack label (Amul Taaza, Verka toned)
    kcal: 58, protein: 3.0, fat: 3.0, carbs: 4.7, fiber: 0, sugar: 4.7, sodiumMg: 40,
    basis: "Not in IFCT 2017: FSSAI toned milk (3% fat), typical Indian pack label",
    liquid: true,
  },
  {
    code: "X010",
    name: "Milk, double toned",
    group: "Milk and Milk Products",
    hindi: "Double toned doodh",
    punjabi: "Double toned doodh",
    names: "Double toned milk; Doodh; Packet milk",
    // FSSAI double toned milk: 1.5% fat, 9.0% SNF; typical Indian pack label (Amul Slim & Trim is 0.5%)
    kcal: 46, protein: 3.1, fat: 1.5, carbs: 4.9, fiber: 0, sugar: 4.9, sodiumMg: 40,
    basis: "Not in IFCT 2017: FSSAI double toned milk (1.5% fat), typical Indian pack label",
    liquid: true,
  },
  {
    code: "X011",
    name: "Milk, skimmed",
    group: "Milk and Milk Products",
    hindi: "Skimmed doodh",
    punjabi: "Skimmed doodh",
    names: "Skimmed milk; Skim milk; Fat free milk",
    // FSSAI skimmed milk: at most 0.5% fat, 8.7% SNF; typical pack label
    kcal: 35, protein: 3.4, fat: 0.1, carbs: 5.0, fiber: 0, sugar: 5.0, sodiumMg: 42,
    basis: "Not in IFCT 2017: FSSAI skimmed milk, typical Indian pack label",
    liquid: true,
  },
  {
    code: "X004",
    name: "Oats, rolled",
    group: "Cereals and Millets",
    hindi: "Jai",
    punjabi: "Jai",
    names: "Oats; Jai; Daliya oats",
    // USDA SR Legacy 169705, Oats
    kcal: 389, protein: 16.9, fat: 6.9, carbs: 55.7, fiber: 10.6, sugar: null, sodiumMg: 2,
    basis: USDA_SAME,
  },
  {
    code: "X005",
    name: "Sugar, white",
    group: "Sugars",
    hindi: "Cheeni",
    punjabi: "Khand",
    names: "Sugar; Cheeni; Chini; Shakkar; Khand",
    // USDA 169655, Sugars, granulated
    kcal: 387, protein: 0, fat: 0, carbs: 100, fiber: 0, sugar: 99.8, sodiumMg: 1,
    basis: USDA_SAME,
  },
  {
    code: "X006",
    name: "Honey",
    group: "Sugars",
    hindi: "Shahad",
    punjabi: "Shehad",
    names: "Honey; Shahad; Shehad; Madhu",
    // USDA 169640, Honey
    kcal: 304, protein: 0.3, fat: 0, carbs: 82.2, fiber: 0.2, sugar: 82.1, sodiumMg: 4,
    basis: USDA_SAME,
  },
  {
    code: "X007",
    name: "Tofu",
    group: "Grain Legumes",
    hindi: "Soya paneer",
    punjabi: "Soya paneer",
    names: "Tofu; Soya paneer; Bean curd",
    // USDA 172475, Tofu, raw, regular
    kcal: 76, protein: 8.1, fat: 4.8, carbs: 1.6, fiber: 0.3, sugar: null, sodiumMg: 7,
    basis: USDA_SAME,
  },
  {
    code: "X008",
    name: "Kiwi fruit",
    group: "Fruits",
    hindi: "Kiwi",
    punjabi: "Kiwi",
    names: "Kiwi; Kiwifruit",
    // USDA 168153, Kiwifruit, green, raw
    kcal: 61, protein: 1.1, fat: 0.5, carbs: 11.7, fiber: 3.0, sugar: 9.0, sodiumMg: 3,
    basis: USDA_SAME,
  },
  {
    code: "X009",
    name: "Chia seeds",
    group: "Nuts and Oil Seeds",
    hindi: "Chia beej",
    punjabi: "Chia beej",
    names: "Chia; Chia seeds; Sabja",
    // USDA 170554, Seeds, chia seeds, dried
    kcal: 486, protein: 16.5, fat: 30.7, carbs: 7.7, fiber: 34.4, sugar: null, sodiumMg: 16,
    basis: USDA_SAME,
  },
];

/** USDA SR Legacy values for foods missing from IFCT, by key (scripts: src/data/usda-extra.json). */
export const USDA_EXTRA = usdaExtra as Record<string, { fdcId: number; name: string; kcal: number; protein: number; fat: number; carbs: number; micros: Micros }>;

const IFCT = ifct as IndianFood[];
// The additions carry the vitamins and minerals of the USDA food they come from; toned milk is cow's milk
// Toned, double toned and skimmed milk: the minerals and water-soluble vitamins of cow's milk (IFCT L002)
const MILK = new Set(["X003", "X010", "X011"]);
for (const a of ADDITIONS) a.micros = MILK.has(a.code) ? IFCT.find((f) => f.code === "L002")?.micros : USDA_EXTRA[a.code]?.micros;

const FOODS: IndianFood[] = [...IFCT, ...ADDITIONS];
const BY_CODE = new Map(FOODS.map((f) => [f.code, f]));

/** One IFCT food (or addition) by its code, e.g. "A019" for atta. */
export const indianFood = (code: string) => BY_CODE.get(code);

/** Everything known per 100 g, fibre and sodium included. */
export function microsOf(f: IndianFood): Micros {
  return { ...f.micros, ...(f.fiber != null ? { fiber: f.fiber } : {}), ...(f.sodiumMg != null ? { sodium: f.sodiumMg } : {}) };
}

// ---------- Portions ----------

/** Typical Indian market sizes, edible weight in grams. Matched on the food name. */
const PIECES: [RegExp, Portion[]][] = [
  [/^broccoli/i, [
    { label: "1 floret (≈ 10 g)", amount: 10 },
    { label: "1 katori florets (≈ 90 g)", amount: 90 },
    { label: "Small head (≈ 250 g)", amount: 250 },
    { label: "Medium head (≈ 400 g)", amount: 400 },
    { label: "Large head (≈ 600 g)", amount: 600 },
  ]],
  [/^cauliflower$/i, [
    { label: "1 katori florets (≈ 100 g)", amount: 100 },
    { label: "Small head (≈ 400 g)", amount: 400 },
    { label: "Medium head (≈ 600 g)", amount: 600 },
    { label: "Large head (≈ 900 g)", amount: 900 },
  ]],
  [/^apple/i, [{ label: "Small apple (≈ 100 g)", amount: 100 }, { label: "Medium apple (≈ 150 g)", amount: 150 }, { label: "Large apple (≈ 200 g)", amount: 200 }]],
  [/^banana, ripe/i, [{ label: "Small banana (≈ 70 g)", amount: 70 }, { label: "Medium banana (≈ 100 g)", amount: 100 }, { label: "Large banana (≈ 130 g)", amount: 130 }]],
  [/^orange/i, [{ label: "Small orange (≈ 100 g)", amount: 100 }, { label: "Medium orange (≈ 130 g)", amount: 130 }, { label: "Large orange (≈ 180 g)", amount: 180 }]],
  [/^guava/i, [{ label: "Small guava (≈ 80 g)", amount: 80 }, { label: "Medium guava (≈ 130 g)", amount: 130 }, { label: "Large guava (≈ 200 g)", amount: 200 }]],
  [/^mango, ripe/i, [{ label: "Small mango (≈ 150 g)", amount: 150 }, { label: "Medium mango (≈ 200 g)", amount: 200 }, { label: "Large mango (≈ 300 g)", amount: 300 }]],
  [/^kiwi/i, [{ label: "1 kiwi (≈ 70 g)", amount: 70 }]],
  [/^onion, (big|small)/i, [{ label: "Small onion (≈ 50 g)", amount: 50 }, { label: "Medium onion (≈ 100 g)", amount: 100 }, { label: "Large onion (≈ 150 g)", amount: 150 }]],
  [/^tomato, (ripe|green)/i, [{ label: "Small tomato (≈ 60 g)", amount: 60 }, { label: "Medium tomato (≈ 90 g)", amount: 90 }, { label: "Large tomato (≈ 120 g)", amount: 120 }]],
  [/^potato/i, [{ label: "Small potato (≈ 75 g)", amount: 75 }, { label: "Medium potato (≈ 150 g)", amount: 150 }, { label: "Large potato (≈ 250 g)", amount: 250 }]],
  [/^carrot/i, [{ label: "Small carrot (≈ 50 g)", amount: 50 }, { label: "Medium carrot (≈ 75 g)", amount: 75 }, { label: "Large carrot (≈ 120 g)", amount: 120 }]],
  [/^cucumber/i, [{ label: "Small cucumber (≈ 100 g)", amount: 100 }, { label: "Medium cucumber (≈ 150 g)", amount: 150 }, { label: "Large cucumber (≈ 250 g)", amount: 250 }]],
  [/^egg, .*whole/i, [{ label: "1 egg (≈ 50 g)", amount: 50 }, { label: "2 eggs (≈ 100 g)", amount: 100 }]],
  [/^egg, .*white/i, [{ label: "White of 1 egg (≈ 33 g)", amount: 33 }]],
  [/^egg, .*yolk/i, [{ label: "Yolk of 1 egg (≈ 17 g)", amount: 17 }]],
  [/^paneer/i, [{ label: "1 cube (≈ 25 g)", amount: 25 }, { label: "1 katori cubes (≈ 100 g)", amount: 100 }]],
  [/^tofu/i, [{ label: "1 cube (≈ 25 g)", amount: 25 }, { label: "1 katori cubes (≈ 100 g)", amount: 100 }]],
  [/^wheat flour, atta/i, [{ label: "Atta for 1 roti (≈ 30 g)", amount: 30 }, { label: "Atta for 1 paratha (≈ 45 g)", amount: 45 }]],
  [/^rice, .*(milled|brown)/i, [{ label: "1 katori cooked rice (≈ 50 g raw)", amount: 50 }, { label: "1 plate cooked rice (≈ 100 g raw)", amount: 100 }]],
  [/^curd/i, [{ label: "1 katori (≈ 150 g)", amount: 150 }, { label: "1 glass lassi's worth (≈ 200 g)", amount: 200 }]],
  [/^oats/i, [{ label: "1 katori dry (≈ 40 g)", amount: 40 }]],
  [/^(ghee|butter)/i, [{ label: "1 tsp (5 g)", amount: 5 }, { label: "1 tbsp (15 g)", amount: 15 }]],
  [/^chicken, poultry/i, [{ label: "1 serving (≈ 100 g)", amount: 100 }, { label: "1 leg piece (≈ 120 g)", amount: 120 }]],
];

/** Household measures by food group, used when there's no piece size. */
function groupPortions(f: IndianFood): Portion[] {
  const g = f.group;
  if (f.liquid || g === "Milk and Milk Products" && /^milk/i.test(f.name)) {
    return [{ label: "1 cup (150 ml)", amount: 150 }, { label: "1 glass (250 ml)", amount: 250 }, { label: "NIN portion (100 ml)", amount: 100 }];
  }
  switch (g) {
    case "Cereals and Millets":
    case "Grain Legumes":
      return [{ label: "NIN portion, raw (30 g) ≈ 1 katori cooked", amount: 30 }];
    case "Edible Oils and Fats":
      return [{ label: "1 tsp (5 g)", amount: 5 }, { label: "1 tbsp (15 g)", amount: 15 }];
    case "Sugars":
      return [{ label: "1 tsp (5 g)", amount: 5 }, { label: "1 tbsp (15 g)", amount: 15 }];
    case "Condiments and Spices":
      return [{ label: "1 tsp (≈ 3 g)", amount: 3 }, { label: "1 tbsp (≈ 9 g)", amount: 9 }];
    case "Nuts and Oil Seeds":
      return [{ label: "1 tbsp (≈ 10 g)", amount: 10 }, { label: "1 handful (≈ 30 g)", amount: 30 }];
    case "Animal Meat":
    case "Poultry":
    case "Marine Fish":
    case "Fresh Water Fish and Shellfish":
    case "Marine Shellfish":
    case "Marine Mollusks":
      return [{ label: "1 serving (≈ 100 g)", amount: 100 }, { label: "1 piece (≈ 50 g)", amount: 50 }];
    default:
      // Vegetables, leafy greens, fruits, roots, mushrooms
      return [{ label: "NIN portion (100 g)", amount: 100 }];
  }
}

function portionsFor(f: IndianFood): Portion[] {
  const pieces = PIECES.find(([re]) => re.test(f.name))?.[1] ?? [];
  const out = [...pieces];
  for (const p of groupPortions(f)) if (!out.some((x) => x.label === p.label || (x.amount === p.amount && /katori/.test(x.label) && /katori/.test(p.label)))) out.push(p);
  const unit = f.liquid ? "ml" : "g";
  if (!out.some((p) => p.amount === 100)) out.push({ label: `100 ${unit}`, amount: 100 });
  return out;
}

// ---------- Search ----------

/**
 * Indian spellings vary ("gobhi" / "gobi", "phool" / "phul", "doodh" / "dudh"): fold the common
 * variations so either spelling matches.
 */
export function fold(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/([bcdgjkpt])h/g, "$1")
    .replace(/aa/g, "a")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/w/g, "v")
    .replace(/\s+/g, " ")
    .trim();
}

/** English names people type that IFCT spells differently. */
const ALIASES: Record<string, string> = {
  chickpea: "bengal gram",
  chickpeas: "bengal gram",
  chana: "bengal gram",
  chole: "bengal gram",
  moong: "green gram",
  mung: "green gram",
  urad: "black gram",
  masoor: "lentil",
  arhar: "red gram",
  toor: "red gram",
  rajma: "rajmah",
  kidney: "rajmah",
  dahi: "curd",
  yogurt: "curd",
  yoghurt: "curd",
  atta: "wheat flour atta",
  maida: "wheat flour refined",
  suji: "semolina",
  sooji: "semolina",
  rava: "semolina",
  makki: "maize",
  bhindi: "ladies finger",
  okra: "ladies finger",
  baingan: "brinjal",
  eggplant: "brinjal",
  "bell pepper": "capsicum",
  aloo: "potato",
  alu: "potato",
  kela: "banana",
  anda: "egg",
  ande: "egg",
  murga: "chicken",
  murgi: "chicken",
  peanut: "groundnut",
  peanuts: "groundnut",
};

const INDEX = FOODS.map((f) => {
  const name = fold(f.name);
  const local = fold(f.names);
  return { f, name, nameWords: new Set(name.split(" ")), local, localWords: new Set(local.split(" ")), all: `${name} ${local} ${fold(f.group)}` };
});
const FISH = /fish|shellfish|mollusks/i;
/** The everyday version wins a tie: hen's eggs over duck eggs, white rice over brown. */
const EVERYDAY = [/^egg, poultry, whole/i, /^rice, raw, milled/i, /^potato, brown skin, big/i, /^banana, ripe, robusta/i, /^onion, big/i, /^tomato, ripe, local/i];

/** A food by the name the lookup shows ("Spinach (Palak)") or its IFCT name ("Spinach"), any case. */
export function indianByName(name: string) {
  const n = name.trim().toLowerCase();
  return FOODS.find((f) => titleOf(f).toLowerCase() === n || f.name.toLowerCase() === n);
}

const titleOf = (f: IndianFood) => {
  const local = f.hindi && fold(f.hindi) !== fold(f.name) ? f.hindi : f.punjabi && fold(f.punjabi) !== fold(f.name) ? f.punjabi : null;
  return local ? `${f.name} (${local})` : f.name;
};

function toExt(f: IndianFood): ExtFood {
  return {
    source: "ifct",
    id: f.code,
    name: titleOf(f),
    brand: null,
    basis: f.liquid ? "ml" : "g",
    per100: { kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat, fiber: f.fiber, sugar: f.sugar, sodiumMg: f.sodiumMg, micros: microsOf(f) },
    portions: portionsFor(f),
    complete: true,
    note: f.basis ?? "ICMR-NIN Indian Food Composition Tables 2017",
  };
}

export function searchIndian(q: string, limit = 10): ExtFood[] {
  let query = q.toLowerCase().trim();
  for (const [k, v] of Object.entries(ALIASES)) query = query.replace(new RegExp(`\\b${k}\\b`, "g"), v);
  const words = fold(query).split(" ").filter((w) => w.length >= 2);
  if (!words.length) return [];
  const askedFish = /fish|machli|prawn|crab|shell/.test(query);
  const scored = INDEX.flatMap(({ f, name, nameWords, local, localWords, all }) => {
    // Every word must start a word somewhere ("alu" matches "alu", not the middle of "salut")
    if (!words.every((w) => new RegExp(`(^|\\s)${w}`).test(all))) return [];
    // Whole words beat prefixes, the English name beats regional names
    let score = 0;
    for (const w of words) {
      if (nameWords.has(w)) score += name.startsWith(w) ? 10 : 8;
      else if (localWords.has(w)) score += 7;
      else if (new RegExp(`(^|\\s)${w}`).test(name)) score += name.startsWith(w) ? 5 : 4;
      else if (new RegExp(`(^|\\s)${w}`).test(local)) score += 3;
      else score += 1;
    }
    if (f.code.startsWith("X")) score += 0.5; // everyday foods missing from IFCT, e.g. broccoli
    if (EVERYDAY.some((re) => re.test(f.name))) score += 1.5;
    if (!askedFish && FISH.test(f.group)) score -= 3; // "milk" shouldn't lead with milk fish
    return [{ f, score: score - name.length / 100 }];
  });
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => toExt(x.f));
}

// ---------- Generic match for branded and hand-typed foods ----------

/** Anything that is milk only in name, or milk with a lot else in it. */
const NOT_PLAIN_MILK = /coconut|almond|soy|oat|rice|cashew|powder|cake|bread|choc|shake|biscuit|tea|chai|coffee|condensed|peda|barfi|kheer|badam|flavou?r|rose|kesar|haldi|lassi|butter ?milk|chaas|cream ?cheese|ice ?cream|kulfi|rabri|dessert/i;
/** Dishes that only contain paneer or curd. */
const DISH = /tikka|masala|butter|kadai|kadhai|palak|matar|mutter|bhurji|curry|roll|pakora|paratha|sandwich|pizza|wrap|biryani|vada|bhalla|puri|chaat|aloo|raita|rice|kadhi|chilli|fried|frankie|burger|sabzi|sabji/i;

const GENERIC: [RegExp, string, RegExp?][] = [
  [/skim/i, "X011", NOT_PLAIN_MILK],
  [/double[\s-]*toned|\bdtm\b/i, "X010", NOT_PLAIN_MILK],
  [/toned/i, "X003", NOT_PLAIN_MILK],
  [/buffalo|bhains/i, "L001", NOT_PLAIN_MILK],
  [/(full[\s-]*cream|whole|gold|shakti|standardi[sz]ed|\bcow\b|\bfcm\b).*\bmilk\b|\bmilk\b.*(full[\s-]*cream|whole|gold|shakti|standardi[sz]ed|\bcow\b)/i, "L002", NOT_PLAIN_MILK],
  [/\bmilk\b|\bdoodh\b/i, "X003", NOT_PLAIN_MILK],
  [/\bcurd\b|\bdahi\b|\byou?gh?urt\b/i, "X002", /greek|flavou?r|fruit|mango|strawberry|sweet|mishti|lassi|drink/i],
  [/\bpaneer\b|cottage cheese/i, "L003", DISH],
];

/**
 * The everyday food a branded or hand-typed name stands for: "Verka toned homogenized milk" is toned milk,
 * "Amul Masti Dahi" is curd, "Mother Dairy Paneer" is paneer. Only plain dairy, where the brand makes
 * little difference to calcium, B12 and the rest; never a dish that merely contains it.
 */
export function genericFor(name: string): IndianFood | undefined {
  const n = name.trim();
  for (const [re, code, not] of GENERIC) {
    if (!re.test(n)) continue;
    if (not?.test(n)) return undefined;
    return BY_CODE.get(code);
  }
  return undefined;
}

/**
 * A label's values with the gaps filled from the generic food (same basis: per 100 g/ml, or both for the
 * same amount). Pack labels in India list only what FSSAI requires (energy, macros, sodium), so calcium,
 * B12 and the rest come from the food tables. Dairy has no fibre: a label "fibre" there is a data error.
 * The label otherwise wins wherever it gives a value.
 */
export function fillFromGeneric(label: Micros | null | undefined, generic: Micros): Micros {
  const out: Micros = { ...generic, ...(label ?? {}) };
  // A zero where the food has plenty (milk with "0 mg sodium") is a blank on the community label, not a value
  for (const [k, v] of Object.entries(generic) as [keyof Micros, number][]) if (out[k] === 0 && v > 0) out[k] = v;
  out.fiber = 0;
  return out;
}
