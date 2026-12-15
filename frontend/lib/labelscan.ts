/**
 * Reads a nutrition panel from a photo of a pack, on the phone: no upload, no key. The photo is cleaned up
 * (grey, contrast, a size the reader likes), read by Tesseract (open-source OCR, runs in the browser), and
 * the text parsed row by row: "Protein (g)  24.0  7.2  14%" → protein 24 g per 100 g.
 *
 * Indian labels (FSSAI) give a "per 100 g / 100 ml" column and often a "per serve" one; per 100 is used
 * when both are there, since it needs no serving size. Units are read from the row or its header
 * ("Calcium (mg)", "120 mcg", "400 IU") and turned into the app's units (lib/micros.ts).
 */
import type { MicroKey, Micros } from "./micros";
import { MICRO_META } from "./micros";

export interface LabelRead {
  /** The values below are for this many g or ml (100, or one serving). */
  per: number | null;
  /** True when only a per-serving column was found. */
  perServing: boolean;
  /** One serving, in g or ml, when the label says. */
  servingSize: number | null;
  basis: "g" | "ml";
  kcal: number | null;
  protein: number | null;
  carbs: number | null;
  fat: number | null;
  sugar: number | null;
  micros: Micros;
  /** How many values were read. */
  found: number;
  text: string;
}

type Field = "kcal" | "protein" | "carbs" | "fat" | "sugar" | "salt" | MicroKey;

/** Most specific first: a row is the first of these it matches. */
const ROWS: [Field, RegExp, RegExp?][] = [
  ["kcal", /energy|calorie/],
  ["protein", /prote?in/],
  ["sugar", /sugar/, /added/],
  ["carbs", /carbo|carbs?\b/],
  ["fiber", /fib(re|er)/],
  ["fat", /\bfat\b|\bfats\b|total fat/, /satur|\bsat\b|trans|mono|poly|unsat|sfa|mufa|pufa/],
  ["sodium", /sodium/],
  ["salt", /\bsalt\b/],
  ["calcium", /calcium/],
  ["magnesium", /magnesium/],
  ["iron", /\biron\b/],
  ["zinc", /\bzinc\b/],
  ["potassium", /potassium/],
  ["phosphorus", /phosph/],
  ["selenium", /selenium/],
  ["b12", /cobalamin|vit\w*\.?\s*b\s*-?\s*[1il]2|\bb[1il]2\b/],
  ["b1", /thiamin|vit\w*\.?\s*b\s*-?\s*1\b|\bb1\b/],
  ["b2", /riboflavin|vit\w*\.?\s*b\s*-?\s*2\b|\bb2\b/],
  ["b3", /niacin|nicotinamide|vit\w*\.?\s*b\s*-?\s*3\b|\bb3\b/],
  ["b6", /pyridoxine|vit\w*\.?\s*b\s*-?\s*6\b|\bb6\b/],
  ["folate", /folic|folate|vit\w*\.?\s*b\s*-?\s*9\b|\bb9\b/],
  ["vitA", /vit\w*\.?\s*a\b|retinol/],
  ["vitC", /vit\w*\.?\s*c\b|ascorbic/],
  ["vitD", /vit\w*\.?\s*d\s*\d?\b|cholecalciferol/],
  ["vitE", /vit\w*\.?\s*e\b|tocopherol/],
  ["vitK", /vit\w*\.?\s*k\s*\d?\b|phylloquinone/],
];

type Unit = "g" | "mg" | "µg" | "iu" | "kcal" | "kj" | null;
const unitOf = (u: string | undefined): Unit => {
  const s = (u ?? "").toLowerCase();
  if (!s) return null;
  if (/^(µg|ug|mcg|meg|pg|μg)$/.test(s)) return "µg";
  if (s === "mg" || s === "ng") return "mg";
  if (/^(g|gm|gms|grams?)$/.test(s)) return "g";
  if (s === "iu") return "iu";
  if (s === "kcal" || s === "cal") return "kcal";
  if (s === "kj") return "kj";
  return null;
};

/** "1,628" → 1628, "2,5" → 2.5, "1O.5" → 10.5 (OCR reads 0 as O). */
function toNum(raw: string) {
  let s = raw.replace(/[oO]/g, "0");
  s = /,\d{3}(?!\d)/.test(s) ? s.replace(/,/g, "") : s.replace(",", ".");
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

const NUM = /(<\s*)?(\d[\d,.oO]*\d|\d)\s*(kcal|kj|mg|mcg|meg|µg|μg|ug|pg|gms?|grams?|g|iu|cal)?\s*(%)?/gi;

/** The numbers on a row, after the nutrient's own name, with their units; % of RDA left out. */
function valuesIn(rest: string) {
  const out: { v: number; unit: Unit }[] = [];
  for (const m of rest.matchAll(NUM)) {
    if (m[4]) continue;
    const v = toNum(m[2]);
    if (v != null) out.push({ v, unit: unitOf(m[3]) });
  }
  return out;
}

/** Into the app's unit for this field. */
function convert(field: Field, v: number, unit: Unit): number | null {
  const target = field === "kcal" ? "kcal" : field === "salt" || ["protein", "carbs", "fat", "sugar", "fiber"].includes(field) ? "g" : MICRO_META[field as MicroKey].unit;
  if (target === "kcal") return unit === "kj" ? v / 4.184 : v;
  if (unit === "iu") return field === "vitD" ? v * 0.025 : field === "vitA" ? v * 0.3 : field === "vitE" ? v * 0.67 : null;
  const from = unit === "kcal" || unit === "kj" ? null : unit;
  if (!from || from === target) return v;
  const scale: Record<string, number> = { g: 1e6, mg: 1e3, "µg": 1 };
  return (v * scale[from]) / scale[target];
}

export function parseLabel(text: string): LabelRead {
  const lines = text
    .split(/\n+/)
    // Table borders read as | [ ] { }, and quotes from the corners
    .map((l) => l.replace(/[|[\]{}"'`“”‘’_]/g, " ").replace(/\s+/g, " ").trim())
    .map((l) => l.replace(/\(\s*[9@q]\s*\)/g, "(g)").replace(/\((\d+)9\)/g, "($1g)").replace(/\(\s*ng\s*\)/gi, "(mg)"))
    .filter(Boolean);
  const all = lines.join("\n").toLowerCase();
  const basis: "g" | "ml" = /100\s*ml/.test(all) ? "ml" : "g";

  // Serving size: "Serving size 30 g", "per serve (30g)", "Per 30 g"
  let servingSize: number | null = null;
  const sv = all.match(/serv\w*\s*(?:size)?[^\d\n]{0,20}(\d+(?:[.,]\d+)?)\s*(g|ml)\b/) ?? all.match(/per\s*(?!100\s*(?:g|ml))(\d+(?:[.,]\d+)?)\s*(g|ml)\b/);
  if (sv) servingSize = toNum(sv[1]);

  // Column order from the header: which comes first, "per 100" or "per serve"
  let cols: ("100" | "serving")[] = [];
  for (const l of lines.map((x) => x.toLowerCase())) {
    const a = l.search(/100\s*(g|ml)/);
    const b = l.search(/serv|per\s*(?!100\s*(?:g|ml))\d+\s*(g|ml)/);
    if (a < 0 && b < 0) continue;
    cols = a >= 0 && b >= 0 ? (a < b ? ["100", "serving"] : ["serving", "100"]) : a >= 0 ? ["100"] : ["serving"];
    if (cols.length === 2) break;
  }
  if (!cols.length) cols = ["100"];
  const i100 = cols.indexOf("100");

  const got: Partial<Record<Field, number>> = {};
  const perServing = i100 < 0;
  for (const line of lines) {
    const low = line.toLowerCase();
    const row = ROWS.find(([, re, not]) => re.test(low) && !not?.test(low));
    if (!row) continue;
    const [field, re] = row;
    if (got[field] != null) continue;
    const at = low.search(re);
    const name = low.slice(at).match(re)![0];
    let rest = low.slice(at + name.length);
    // A unit in the row's own header: "Calcium (mg) 120"
    const head = rest.match(/^\s*\(\s*(kcal|kj|mg|mcg|meg|µg|μg|ug|g|iu)\s*\)/);
    if (head) rest = rest.slice(head[0].length);
    let vals = valuesIn(rest);
    if (field === "kcal") {
      const kcal = vals.filter((x) => x.unit === "kcal");
      const plain = vals.filter((x) => !x.unit);
      vals = kcal.length ? kcal : head?.[1] === "kj" || vals.some((x) => x.unit === "kj") ? vals.filter((x) => x.unit !== "kcal").map((x) => ({ v: x.v, unit: "kj" as Unit })) : plain;
    }
    if (!vals.length || vals.length < cols.length) continue;
    const pick = i100 >= 0 ? vals[i100] : vals[0];
    const v = convert(field, pick.v, pick.unit ?? unitOf(head?.[1]));
    if (v != null && v >= 0) got[field] = v;
  }

  const micros: Micros = {};
  for (const [f] of ROWS) {
    if (got[f] == null || ["kcal", "protein", "carbs", "fat", "sugar", "salt"].includes(f)) continue;
    micros[f as MicroKey] = round(got[f]!);
  }
  if (micros.sodium == null && got.salt != null) micros.sodium = round(got.salt * 400);
  const found = Object.keys(got).length;
  return {
    per: perServing ? servingSize : 100,
    perServing,
    servingSize,
    basis,
    kcal: got.kcal != null ? Math.round(got.kcal) : null,
    protein: got.protein != null ? round(got.protein) : null,
    carbs: got.carbs != null ? round(got.carbs) : null,
    fat: got.fat != null ? round(got.fat) : null,
    sugar: got.sugar != null ? round(got.sugar) : null,
    micros,
    found,
    text,
  };
}

const round = (v: number) => (v >= 100 ? Math.round(v) : Number(v.toPrecision(3)));

/** Grey, stretched contrast, about 1,800 px on the long side: what the reader does best with. */
async function prepare(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(2.5, 1800 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  cleanImage(img.data, w, h);
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/**
 * In place, on RGBA pixels: grey with the contrast stretched, then the table's grid lines erased. The
 * reader takes a border next to a number for a digit or a bracket ("[450", "J120"); text strokes are
 * short, borders are long, so any straight dark run longer than a few lines of text is a border.
 */
export function cleanImage(d: Uint8ClampedArray | Uint8Array, w: number, h: number) {
  const g = new Float32Array(w * h);
  let lo = 255, hi = 0;
  for (let p = 0, i = 0; p < g.length; p++, i += 4) {
    const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    g[p] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = Math.max(1, hi - lo);
  for (let p = 0; p < g.length; p++) g[p] = ((g[p] - lo) / span) * 255;
  const dark = (p: number) => g[p] < 128;
  const erase = new Uint8Array(w * h);
  const minH = Math.max(60, Math.round(w * 0.12));
  for (let y = 0; y < h; y++) {
    let start = -1;
    for (let x = 0; x <= w; x++) {
      const on = x < w && dark(y * w + x);
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        if (x - start >= minH) for (let k = start; k < x; k++) erase[y * w + k] = 1;
        start = -1;
      }
    }
  }
  const minV = Math.max(40, Math.round(h * 0.06));
  for (let x = 0; x < w; x++) {
    let start = -1;
    for (let y = 0; y <= h; y++) {
      // A slightly tilted photo: a border pixel may sit one column over
      const on = y < h && (dark(y * w + x) || (x > 0 && dark(y * w + x - 1)) || (x < w - 1 && dark(y * w + x + 1)));
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        if (y - start >= minV) for (let k = start; k < y; k++) if (dark(k * w + x)) erase[k * w + x] = 1;
        start = -1;
      }
    }
  }
  for (let p = 0, i = 0; p < g.length; p++, i += 4) {
    const v = erase[p] ? 255 : g[p];
    d[i] = d[i + 1] = d[i + 2] = v;
  }
}

/** Reads the photo; `onProgress` gets 0–1. The reader's files (about 4 MB) load once, then are cached. */
export async function readLabel(file: File, onProgress?: (p: number) => void): Promise<LabelRead> {
  const [{ createWorker, PSM }, canvas] = await Promise.all([import("tesseract.js"), prepare(file)]);
  const worker = await createWorker("eng", 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress?.(0.3 + m.progress * 0.7);
      else if (m.status.startsWith("loading")) onProgress?.(m.progress * 0.3);
    },
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, preserve_interword_spaces: "1" });
    const { data } = await worker.recognize(canvas);
    return parseLabel(data.text);
  } finally {
    await worker.terminate();
  }
}
