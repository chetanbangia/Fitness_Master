/**
 * Builds src/data/ifct2017.json from the Indian Food Composition Tables 2017 (ICMR-National Institute
 * of Nutrition, Hyderabad), using the CSV published in the MIT-licensed @ifct2017/compositions package.
 *
 *   node scripts/build-ifct.mjs path/to/index.csv
 *
 * Values are per 100 g edible portion. IFCT gives energy in kJ and sodium in g; both are converted.
 * Carbohydrate is IFCT's "available carbohydrate" (fibre listed separately).
 * The oils and ghee have no energy value in the table: it's worked out with IFCT's own factors
 * (17 kJ/g protein and carbohydrate, 37 kJ/g fat, 8 kJ/g fibre), e.g. ghee = 884 kcal per 100 g.
 *
 * Vitamins and minerals (the CSV gives every value in grams per 100 g) are kept as `micros`, in mg or µg
 * per 100 g as src/micros.ts lists them. Vitamin A is retinol activity: retinol + β-carotene ÷ 8 (the
 * conversion ICMR-NIN uses for its 2020 RDA). IFCT 2017 has no vitamin B12.
 */
import fs from "node:fs";

function parseCsv(t) {
  const rows = [];
  let row = [], f = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      row.push(f); rows.push(row); row = []; f = "";
    } else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter((r) => r.length > 5);
}

const [head, ...rows] = parseCsv(fs.readFileSync(process.argv[2], "utf8"));
const col = (k) => head.findIndex((h) => h.split("; ")[1] === k);
const C = { code: col("code"), name: col("name"), lang: col("lang"), grup: col("grup"), kj: col("enerc"), p: col("protcnt"), f: col("fatce"), c: col("choavldf"), fib: col("fibtg"), sug: col("fsugar"), na: col("na") };
// Vitamins and minerals: IFCT column, and the factor from grams to the unit kept (mg = 1e3, µg = 1e6)
const MICRO_COLS = {
  calcium: ["ca", 1e3], magnesium: ["mg", 1e3], iron: ["fe", 1e3], zinc: ["zn", 1e3], potassium: ["k", 1e3],
  phosphorus: ["p", 1e3], selenium: ["se", 1e6], vitC: ["vitc", 1e3], vitE: ["tocpha", 1e3],
  vitK: ["vitk1", 1e6], b1: ["thia", 1e3], b2: ["ribf", 1e3], b3: ["nia", 1e3], b6: ["vitb6c", 1e3], folate: ["folsum", 1e6],
};
const sig = (v) => (v === 0 ? 0 : Number(v.toPrecision(3)));
const n = (v) => (v === "" || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

function micros(r) {
  const m = {};
  for (const [k, [c, f]] of Object.entries(MICRO_COLS)) {
    const v = n(r[col(c)]);
    if (v != null) m[k] = sig(v * f);
  }
  const retol = n(r[col("retol")]), cartb = n(r[col("cartb")]);
  if (retol != null || cartb != null) m.vitA = sig(((retol ?? 0) + (cartb ?? 0) / 8) * 1e6);
  // Vitamin D: D3 from animal foods, D2 only from mushrooms. IFCT also lists D2 in cereals, pulses, fruits
  // and spices (up to 100 µg per 100 g, more than a week's RDA): values not supported elsewhere, left out.
  const d3 = (n(r[col("chocal")]) ?? 0) + (n(r[col("doh25")]) ?? 0);
  const d2 = r[C.grup] === "Mushrooms" ? n(r[col("ergcal")]) ?? 0 : 0;
  m.vitD = sig((d3 + d2) * 1e6);
  const b12 = vitB12(r[C.name], r[C.grup]);
  if (b12 != null) m.b12 = b12;
  return m;
}

/**
 * IFCT 2017 has no vitamin B12, which only animal foods carry. These are USDA SR Legacy values (µg per
 * 100 g) for the same foods: whole milk 171265, ricotta for paneer 170851, egg 171287 / 172183 / 172184,
 * chicken leg meat 173619, goat 175303, lamb liver 172531, carp 171952. Other organs and shellfish: unknown.
 */
const ANIMAL = /Milk|Egg|Poultry|Meat|Fish|Shellfish|Mollusks/;
function vitB12(name, group) {
  if (/^Milk, whole/.test(name)) return 0.45;
  if (/^Paneer/.test(name)) return 0.85;
  if (/^Egg, poultry, white/.test(name)) return 0.09;
  if (/^Egg, poultry, yolk/.test(name)) return 1.95;
  if (/^Egg, (poultry|country hen)/.test(name)) return 0.89;
  const organ = /\b(liver|brain|tongue|lungs?|heart|tripe|spleen|kidneys?|tube|testis|gizzard)\b/i.test(name);
  if (/liver/i.test(name) && group === "Animal Meat") return 90;
  if (organ) return null;
  if (group === "Poultry") return 0.57;
  if (group === "Animal Meat") return 1.13;
  if (group === "Marine Fish" || /^Fresh Water Fish/.test(group)) return /prawn|shrimp|crab|lobster|mussel|clam|oyster/i.test(name) ? null : 1.53;
  // Plants carry no B12; other animal foods (khoa, shellfish, eggs of other birds): unknown
  return ANIMAL.test(group) ? null : 0;
}

const foods = rows.map((r) => {
  // "H. Phul gobi; P. Phul gobi; E. ..." -> { H: "Phul gobi", P: "Phul gobi", ... }
  const local = {};
  for (const part of r[C.lang].split(";")) {
    const m = part.trim().match(/^([A-Za-z]+)\.\s*(.+?)\.?$/);
    if (m) local[m[1]] = m[2].trim();
  }
  return {
    code: r[C.code],
    name: r[C.name],
    group: r[C.grup],
    hindi: local.H ?? null,
    punjabi: local.P ?? null,
    // every regional name, for search only
    names: Object.values(local).join("; "),
    kcal: Math.round((n(r[C.kj]) || 17 * (n(r[C.p]) ?? 0) + 37 * (n(r[C.f]) ?? 0) + 17 * (n(r[C.c]) ?? 0) + 8 * (n(r[C.fib]) ?? 0)) / 4.184),
    protein: r1(n(r[C.p]) ?? 0),
    fat: r1(n(r[C.f]) ?? 0),
    carbs: r1(n(r[C.c]) ?? 0),
    fiber: r1(n(r[C.fib])),
    sugar: r1(n(r[C.sug])),
    sodiumMg: n(r[C.na]) == null ? null : Math.round(n(r[C.na]) * 1000),
    micros: micros(r),
  };
});
fs.writeFileSync(new URL("../src/data/ifct2017.json", import.meta.url), JSON.stringify(foods));
console.log(`${foods.length} foods written`);
