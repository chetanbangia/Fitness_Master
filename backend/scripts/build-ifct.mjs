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
const n = (v) => (v === "" || v == null || Number.isNaN(Number(v)) ? null : Number(v));
const r1 = (v) => (v == null ? null : Math.round(v * 10) / 10);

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
  };
});
fs.writeFileSync(new URL("../src/data/ifct2017.json", import.meta.url), JSON.stringify(foods));
console.log(`${foods.length} foods written`);
