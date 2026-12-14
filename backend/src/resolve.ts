/**
 * Vitamins and minerals for a food known only by its name and calories: an entry logged before these
 * values were kept, a food typed in by hand, an admin's new dish. Tried in order:
 *  1. a built-in dish or supplement with the same name (its values, scaled by calories, else by quantity);
 *  2. an Indian food (IFCT 2017) by the name the lookup shows, e.g. "Spinach (Palak)";
 *  2b. plain dairy by brand name: "Verka toned milk" is toned milk, "Amul dahi" is curd (genericFor);
 *  3. online, only when asked (the seed's backfill): the USDA or Open Food Facts food of that exact name.
 * Scaling by calories (logged kcal ÷ kcal per 100 g) gives the amount eaten without reading the portion
 * label; foods without calories (tablets, water-like drinks) use the grams in the portion label instead.
 */
import { prisma } from "./lib.js";
import { fillFromGeneric, genericFor, indianByName, microsOf } from "./indianfoods.js";
import { searchProducts, searchUsda, usdaFood } from "./foodlookup.js";
import { asMicros, scaleMicros, type Micros } from "./micros.js";

export interface Named {
  name: string;
  calories: number;
  quantity?: number;
  unit?: string | null;
}

/** "1 katori (≈ 150 g)", "Whole pack (500 ml)", "150 g" → 150 / 500 / 150. */
export function gramsIn(unit: string | null | undefined) {
  const all = [...(unit ?? "").matchAll(/(\d+(?:\.\d+)?)\s*(kg|g|ml|l)\b/gi)];
  const m = all[all.length - 1];
  if (!m) return null;
  const v = Number(m[1]);
  return /^(kg|l)$/i.test(m[2]) ? v * 1000 : v;
}

/** By calories when both sides have them, else by the grams in the portion. */
function amountOf(f: Named, kcalPer100: number) {
  if (f.calories > 0 && kcalPer100 > 0) return (f.calories / kcalPer100) * 100;
  const g = gramsIn(f.unit);
  return g != null ? g * (f.quantity ?? 1) : null;
}

/** Built-in dish or supplement (other than exceptItemId, when working out that item itself), then the Indian food tables. No network. */
export async function resolveLocal(f: Named, exceptItemId?: number): Promise<Micros | null> {
  const item = await prisma.foodItem.findFirst({ where: { name: { equals: f.name.trim(), mode: "insensitive" }, ...(exceptItemId ? { id: { not: exceptItemId } } : {}) } });
  const im = asMicros(item?.micros);
  if (item && im) {
    const factor = f.calories > 0 && item.calories > 0 ? f.calories / item.calories : (f.quantity ?? 1);
    return scaleMicros(im, factor);
  }
  const ind = indianByName(f.name) ?? genericFor(f.name);
  if (ind) {
    const g = amountOf(f, ind.kcal);
    return g != null ? scaleMicros(microsOf(ind), g / 100) : null;
  }
  return null;
}

/** The USDA or Open Food Facts food with exactly this name (as the online lookup named it). */
export async function resolveOnline(f: Named): Promise<Micros | null> {
  const n = f.name.trim().toLowerCase();
  const usda = (await searchUsda(f.name).catch(() => [])).find((x) => x.name.toLowerCase() === n);
  if (usda) {
    const full = usda.per100.micros && Object.keys(usda.per100.micros).length ? usda : await usdaFood(usda.id).catch(() => null);
    const g = full ? amountOf(f, full.per100.kcal) : null;
    if (full && g != null) return scaleMicros(full.per100.micros, g / 100);
  }
  const off = (await searchProducts(f.name).catch(() => [])).find((x) => x.name.toLowerCase() === n);
  if (off && Object.keys(off.per100.micros).length) {
    const g = amountOf(f, off.per100.kcal);
    if (g != null) return scaleMicros(off.per100.micros, g / 100);
  }
  return null;
}

/**
 * Values typed from a pack label, or else worked out from the name, with the gaps filled: an Indian pack
 * label lists sodium and macros, not calcium or B12, so a branded milk, curd or paneer takes the rest from
 * the food tables for the amount eaten. The label wins wherever it gives a value.
 */
export async function microsFor(typed: Micros | null | undefined, f: Named): Promise<Micros | null> {
  return completeMicros(scaleMicros(typed, 1) ?? (await resolveLocal(f)), f);
}

/** Fills what a stored value is missing, for plain dairy (see microsFor). Unchanged when nothing matches. */
export function completeMicros(m: Micros | null, f: Named): Micros | null {
  const g = genericFor(f.name);
  if (!g) return m;
  const amount = amountOf(f, g.kcal);
  const generic = amount != null ? scaleMicros(microsOf(g), amount / 100) : null;
  return generic ? fillFromGeneric(m, generic) : m;
}
