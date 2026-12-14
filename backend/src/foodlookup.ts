/**
 * Nutrition lookup from two free databases:
 *  - Open Food Facts (no key): packaged products by name or barcode, with label values per 100 g / 100 ml,
 *    pack size and serving size. Good coverage of Indian brands (Verka, Amul, Mother Dairy, Haldiram's…).
 *  - USDA FoodData Central (free key in USDA_API_KEY; falls back to the shared DEMO_KEY, ~10 searches/hour):
 *    generic foods (broccoli, apple, egg, chicken…) with lab-measured nutrients and real portion weights
 *    such as "1 medium", "1 cup chopped" or "1 stalk, large".
 * Results are cached in memory for a day so repeat searches don't spend the rate limit.
 */
import { HttpError } from "./lib.js";
import { fillFromGeneric, genericFor, microsOf, searchIndian } from "./indianfoods.js";
import type { Micros } from "./micros.js";

export interface Per100 {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number | null;
  sugar: number | null;
  sodiumMg: number | null;
  /** Vitamins and minerals (plus fibre and sodium) the source knows, per 100 g / ml. */
  micros: Micros;
}

export interface Portion {
  label: string;
  /** Grams, or ml when basis is "ml". */
  amount: number;
}

export interface ExtFood {
  source: "ifct" | "off" | "usda";
  id: string;
  name: string;
  brand: string | null;
  /** Values are per 100 g, or per 100 ml for drinks sold by volume. */
  basis: "g" | "ml";
  per100: Per100;
  portions: Portion[];
  /** False for USDA search hits: GET /catalog/lookup/usda/:id has the portion sizes. */
  complete: boolean;
  /** Where the numbers come from, in a few words. */
  note?: string;
  /** Open Food Facts only: the product is sold in India. */
  india?: boolean;
}

const USDA_KEY = () => (process.env.USDA_API_KEY ?? "").trim() || "DEMO_KEY";
const UA = "Vitals/1.0 (personal health tracker)";
const DAY = 24 * 60 * 60 * 1000;

const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < DAY) return hit.value as T;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 2000) cache.delete(cache.keys().next().value!);
  return value;
}

/** Open Food Facts asks apps to name themselves in the User-Agent; USDA's gateway rejects custom ones. */
async function getJson(url: string, opts: { ua?: boolean } = {}) {
  const headers: Record<string, string> = opts.ua ? { "User-Agent": UA, Accept: "application/json" } : {};
  // USDA's gateway now and then answers a good request with an empty 400 page: retry twice
  let r = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
  for (let i = 0; i < 2 && r.status === 400 && (r.headers.get("content-type") ?? "").includes("html"); i++) {
    await r.body?.cancel();
    r = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
  }
  if (r.status === 429) throw new HttpError(503, "Food database is busy, try again in a minute");
  if (!r.ok) throw new HttpError(502, `Food database error (${r.status})`);
  return r.json() as Promise<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const rn = (n: number | null) => (n == null ? null : r1(n));
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

// ---------- Open Food Facts ----------

/** "500 ml", "1 L", "200g", "1 kg", "2 x 200 ml" -> amount in g or ml. */
function parseQty(s: unknown): { amount: number; unit: "g" | "ml" } | null {
  if (typeof s !== "string") return null;
  const m = s.toLowerCase().replace(",", ".").match(/(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)\s*(kg|g|gm|gms|grams?|l|ltr|litres?|liters?|ml)\b/);
  if (!m) return null;
  const times = m[1] ? Number(m[1]) : 1;
  const v = Number(m[2]) * times;
  const u = m[3];
  if (u === "kg") return { amount: v * 1000, unit: "g" };
  if (u.startsWith("l")) return { amount: v * 1000, unit: "ml" };
  if (u === "ml") return { amount: v, unit: "ml" };
  return { amount: v, unit: "g" };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fromOff(p: any): ExtFood | null {
  const n = p.nutriments ?? {};
  let kcal = num(n["energy-kcal_100g"]);
  if (kcal == null && num(n.energy_100g) != null) kcal = num(n.energy_100g)! / 4.184;
  const protein = num(n.proteins_100g);
  const carbs = num(n.carbohydrates_100g);
  const fat = num(n.fat_100g);
  if (kcal == null || (protein == null && carbs == null && fat == null)) return null;
  const name = String(p.product_name ?? "").trim();
  if (!name) return null;
  const brands = Array.isArray(p.brands) ? p.brands : String(p.brands ?? "").split(",");
  const brand = brands.map((b: string) => String(b).replace(/^xx:/, "").trim()).filter(Boolean)[0] ?? null;

  const pack = parseQty(p.quantity);
  const serving = parseQty(p.serving_size);
  const basis: "g" | "ml" = pack?.unit ?? serving?.unit ?? "g";
  const portions: Portion[] = [];
  if (serving && serving.unit === basis) portions.push({ label: `1 serving (${serving.amount} ${basis})`, amount: serving.amount });
  if (pack && pack.unit === basis && pack.amount !== serving?.amount) portions.push({ label: `Whole pack (${String(p.quantity).trim()})`, amount: pack.amount });
  portions.push({ label: `100 ${basis}`, amount: 100 });
  const sodium = num(n.sodium_100g) ?? (num(n.salt_100g) != null ? num(n.salt_100g)! / 2.5 : null);
  // Label vitamins and minerals, given in grams per 100 g
  const micros: Micros = {};
  for (const [k, field, f] of OFF_MICROS) {
    const v = num(n[`${field}_100g`]);
    if (v != null && v >= 0) micros[k] = r3(v * f);
  }
  if (num(n.fiber_100g) != null) micros.fiber = r1(num(n.fiber_100g)!);
  if (sodium != null) micros.sodium = Math.round(sodium * 1000);
  // Indian packs list only what FSSAI requires: plain milk, curd and paneer take the rest from the food tables
  const shown = brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name;
  const generic = genericFor(shown);
  const filled = generic ? fillFromGeneric(micros, microsOf(generic)) : micros;
  const added = Object.keys(filled).length > Object.keys(micros).length;

  return {
    source: "off",
    id: String(p.code),
    name: shown,
    brand,
    basis,
    per100: {
      kcal: r1(kcal),
      protein: r1(protein ?? 0),
      carbs: r1(carbs ?? 0),
      fat: r1(fat ?? 0),
      fiber: rn(num(n.fiber_100g)),
      sugar: rn(num(n.sugars_100g)),
      sodiumMg: sodium == null ? null : Math.round(sodium * 1000),
      micros: filled,
    },
    portions,
    complete: true,
    ...(added && generic ? { note: `Pack label values; vitamins and minerals not on the label are typical for ${generic.name.toLowerCase()} (ICMR-NIN food tables).` } : {}),
    india: (p.countries_tags ?? []).includes("en:india"),
  };
}

/** Open Food Facts nutriment, and grams to the unit kept (mg = 1e3, µg = 1e6). */
const OFF_MICROS: [keyof Micros, string, number][] = [
  ["calcium", "calcium", 1e3], ["magnesium", "magnesium", 1e3], ["iron", "iron", 1e3], ["zinc", "zinc", 1e3],
  ["potassium", "potassium", 1e3], ["phosphorus", "phosphorus", 1e3], ["selenium", "selenium", 1e6],
  ["vitA", "vitamin-a", 1e6], ["vitC", "vitamin-c", 1e3], ["vitD", "vitamin-d", 1e6], ["vitE", "vitamin-e", 1e3],
  ["vitK", "vitamin-k", 1e6], ["b1", "vitamin-b1", 1e3], ["b2", "vitamin-b2", 1e3], ["b3", "vitamin-pp", 1e3],
  ["b6", "vitamin-b6", 1e3], ["folate", "vitamin-b9", 1e6], ["b12", "vitamin-b12", 1e6],
];
const r3 = (v: number) => (v === 0 ? 0 : Number(v.toPrecision(3)));

const OFF_FIELDS = "code,product_name,brands,quantity,serving_size,nutriments,countries_tags";

export function searchProducts(q: string) {
  return cached(`off:${q}`, async () => {
    const j = await getJson(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=20&fields=${OFF_FIELDS}`, { ua: true });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hits: any[] = j.hits ?? [];
    // Products sold in India first
    hits.sort((a, b) => Number((b.countries_tags ?? []).includes("en:india")) - Number((a.countries_tags ?? []).includes("en:india")));
    return hits.map(fromOff).filter((x): x is ExtFood => !!x).slice(0, 8);
  });
}

export function productByBarcode(code: string) {
  return cached(`offcode:${code}`, async () => {
    const j = await getJson(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=${OFF_FIELDS}`, { ua: true });
    return j.status === 1 && j.product ? fromOff({ ...j.product, code }) : null;
  });
}

// ---------- USDA FoodData Central ----------

const NUTR = { kcal: [1008, 2047, 2048], protein: [1003], fat: [1004], carbs: [1005], fiber: [1079], sugar: [2000, 1063], sodium: [1093] };
/** USDA nutrient ids for the vitamins and minerals, already in mg / µg. */
const USDA_MICROS: [keyof Micros, number[]][] = [
  ["calcium", [1087]], ["magnesium", [1090]], ["iron", [1089]], ["zinc", [1095]], ["potassium", [1092]], ["phosphorus", [1091]],
  ["selenium", [1103]], ["vitA", [1106]], ["vitC", [1162]], ["vitD", [1114]], ["vitE", [1109]], ["vitK", [1185]], ["b1", [1165]],
  ["b2", [1166]], ["b3", [1167]], ["b6", [1175]], ["folate", [1190, 1177]], ["b12", [1178]],
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function usdaNutrients(list: any[]): Per100 | null {
  const val = (ids: number[]) => {
    for (const id of ids) {
      const n = list.find((x) => (x.nutrientId ?? x.nutrient?.id) === id);
      const v = num(n?.value ?? n?.amount);
      if (v != null) return v;
    }
    return null;
  };
  const kcal = val(NUTR.kcal);
  if (kcal == null) return null;
  const micros: Micros = {};
  for (const [k, ids] of USDA_MICROS) {
    const v = val(ids);
    if (v != null) micros[k] = r3(v);
  }
  if (val(NUTR.fiber) != null) micros.fiber = r1(val(NUTR.fiber)!);
  if (val(NUTR.sodium) != null) micros.sodium = Math.round(val(NUTR.sodium)!);
  return {
    micros,
    kcal: r1(kcal),
    protein: r1(val(NUTR.protein) ?? 0),
    carbs: r1(val(NUTR.carbs) ?? 0),
    fat: r1(val(NUTR.fat) ?? 0),
    fiber: rn(val(NUTR.fiber)),
    sugar: rn(val(NUTR.sugar)),
    sodiumMg: val(NUTR.sodium) == null ? null : Math.round(val(NUTR.sodium)!),
  };
}

/** USDA names are "Broccoli, raw": keep them, just tidy capitals. */
const usdaName = (d: string) => d.charAt(0) + d.slice(1).toLowerCase();

export function searchUsda(q: string) {
  return cached(`usda:${q}`, async () => {
    const url =
      `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${USDA_KEY()}&query=${encodeURIComponent(q)}` +
      `&dataType=Survey%20(FNDDS),SR%20Legacy,Foundation&pageSize=12`;
    const j = await getJson(url);
    const byName = new Map<string, ExtFood>();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const f of j.foods ?? []) {
      const per100 = usdaNutrients(f.foodNutrients ?? []);
      const name = usdaName(String(f.description ?? ""));
      if (!per100 || !name) continue;
      const same = byName.get(name.toLowerCase());
      // The same food in another USDA dataset often has other portion sizes (small / medium / large):
      // keep its id too, so the detail call can merge them
      if (same) {
        if (!same.id.includes("+")) same.id += `+${f.fdcId}`;
        continue;
      }
      byName.set(name.toLowerCase(), { source: "usda", id: String(f.fdcId), name, brand: null, basis: "g", per100, portions: [{ label: "100 g", amount: 100 }], complete: false });
    }
    return [...byName.values()].slice(0, 8);
  });
}

/** One USDA food with every portion size it has (small / medium / large, cup, piece…). */
export function usdaFood(id: string) {
  if (!/^\d{1,10}(\+\d{1,10})?$/.test(id)) throw new HttpError(400, "Bad food id");
  return cached(`usdafood:${id}`, async () => {
    const [mainId, altId] = id.split("+");
    const [f, alt] = await Promise.all([
      getJson(`https://api.nal.usda.gov/fdc/v1/food/${mainId}?api_key=${USDA_KEY()}`),
      altId ? getJson(`https://api.nal.usda.gov/fdc/v1/food/${altId}?api_key=${USDA_KEY()}`).catch(() => null) : null,
    ]);
    const per100 = usdaNutrients(f.foodNutrients ?? []);
    if (!per100) throw new HttpError(404, "No nutrition data for this food");
    const portions: Portion[] = [];
    const seen = new Set<string>();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const p of [...(f.foodPortions ?? []), ...(alt?.foodPortions ?? [])]) {
      const grams = num(p.gramWeight);
      if (!grams) continue;
      let label: string;
      if (p.portionDescription) {
        // Survey foods: "1 medium", "1 cup, chopped"
        label = p.portionDescription;
      } else {
        // Reference foods: amount + unit + modifier, e.g. "1 stalk, large (11\" long)"
        const unit = p.measureUnit?.name && p.measureUnit.name !== "undetermined" ? p.measureUnit.name : "";
        const modifier = typeof p.modifier === "string" && !/^\d+$/.test(p.modifier) ? p.modifier : "";
        label = [num(p.amount) ?? 1, unit, modifier].filter(Boolean).join(" ").trim();
      }
      if (!label || /not specified/i.test(label) || /^\d+(\.\d+)?$/.test(label)) continue;
      label = label.replace(/\s+/g, " ");
      if (seen.has(label)) continue;
      seen.add(label);
      portions.push({ label: `${label} (${Math.round(grams)} g)`, amount: grams });
    }
    portions.sort((a, b) => a.amount - b.amount);
    portions.push({ label: "100 g", amount: 100 });
    return {
      source: "usda",
      id,
      name: usdaName(String(f.description ?? "")),
      brand: null,
      basis: "g",
      per100,
      portions,
      complete: true,
    } satisfies ExtFood;
  });
}

/**
 * Indian standards first: IFCT 2017 (official Indian values), then packaged products sold in India.
 * USDA is only asked when nothing Indian matches, or when the member taps "international results".
 */
export async function lookup(q: string, intl = false) {
  const query = q.trim().slice(0, 100);
  if (query.length < 2) throw new HttpError(400, "Type at least 2 letters");
  if (/^\d{8,14}$/.test(query)) {
    const p = await productByBarcode(query).catch(() => null);
    return { indian: [] as ExtFood[], products: p ? [p] : [], foods: [] as ExtFood[], errors: [] as string[], productsFirst: true, hasIntl: false };
  }
  const indian = searchIndian(query);
  const askUsda = intl || indian.length === 0;
  const [products, foods] = await Promise.allSettled([
    searchProducts(query),
    askUsda ? searchUsda(query) : Promise.resolve([] as ExtFood[]),
  ]);
  const errors: string[] = [];
  if (products.status === "rejected") errors.push(`Open Food Facts: ${(products.reason as Error).message}`);
  if (foods.status === "rejected") errors.push(`USDA: ${(foods.reason as Error).message}`);
  const all = products.status === "fulfilled" ? products.value : [];
  // Products sold in India only, unless there are none (then foreign ones, marked as such)
  const inIndia = all.filter((p) => p.india);
  const prods = inIndia.length ? inIndia : all;
  // A brand search ("verka shakti milk") lists products first; a plain food ("broccoli") lists USDA first
  const words = query.toLowerCase().split(/\s+/);
  const named = (f: ExtFood) => words.every((w) => f.name.toLowerCase().includes(w));
  const productsFirst = prods.length > 0 && words.length >= 2 && named(prods[0]);
  return {
    indian,
    products: prods,
    foods: foods.status === "fulfilled" ? foods.value : [],
    errors,
    productsFirst,
    /** USDA wasn't asked: the app can offer "show international results". */
    hasIntl: !askUsda,
  };
}
