/**
 * Loads the exercise library into the Exercise table: data/exercise-library.json (built from
 * free-exercise-db by scripts/build-exercise-library.mjs) plus the app's own stretches.
 * Runs on every deploy, so it inserts new rows in one go and only updates rows whose data changed.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Prisma, PrismaClient } from "@prisma/client";
import { STRETCHES } from "./stretches.js";

interface LibraryRow {
  name: string;
  category: string;
  met: number;
  muscle: string;
  secondary: string[];
  slug: string;
  equipment: string | null;
  level: string;
  mechanic: string | null;
  instructions: string[];
  images: string[];
  kind: string | null;
  holdSec: number | null;
  reps: number | null;
  perSide: boolean;
}
type Enrich = Pick<LibraryRow, "name" | "slug" | "equipment" | "level" | "mechanic" | "instructions" | "images" | "secondary">;

const FIELDS = ["name", "category", "met", "muscle", "secondary", "equipment", "level", "mechanic", "kind", "holdSec", "reps", "perSide", "instructions", "images", "source"] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export async function seedLibrary(prisma: PrismaClient) {
  const file = JSON.parse(readFileSync(join(__dirname, "../data/exercise-library.json"), "utf8")) as { exercises: LibraryRow[]; enrich: Enrich[] };

  const rows: Prisma.ExerciseCreateManyInput[] = [
    ...file.exercises.map((r) => ({ ...r, source: "free-exercise-db" })),
    ...STRETCHES.map((s) => ({
      slug: s.slug,
      name: s.name,
      category: s.category,
      met: s.met,
      muscle: s.muscle,
      secondary: s.secondary,
      equipment: s.equipment,
      level: s.level,
      mechanic: null,
      kind: s.kind,
      holdSec: s.holdSec ?? null,
      reps: s.reps ?? null,
      perSide: s.perSide,
      instructions: s.instructions,
      images: [],
      source: "vitals",
    })),
  ];

  const existing = await prisma.exercise.findMany({ where: { slug: { not: null } } });
  const bySlug = new Map(existing.map((e) => [e.slug!, e]));
  const fresh = rows.filter((r) => !bySlug.has(r.slug!));
  // skipDuplicates: an admin may already have added an exercise with the same name
  const created = fresh.length ? (await prisma.exercise.createMany({ data: fresh, skipDuplicates: true })).count : 0;

  let updated = 0;
  for (const r of rows) {
    const e = bySlug.get(r.slug!);
    if (!e) continue;
    const changed = Object.fromEntries(FIELDS.filter((f) => !same(e[f], r[f])).map((f) => [f, r[f]]));
    if (Object.keys(changed).length) {
      await prisma.exercise.update({ where: { id: e.id }, data: changed });
      updated++;
    }
  }

  // The app's original exercises take the pictures and steps of the matching library entry (and stay "vitals": listed first)
  const originals = await prisma.exercise.findMany({ where: { name: { in: file.enrich.map((x) => x.name) } } });
  for (const x of file.enrich) {
    const e = originals.find((o) => o.name === x.name);
    if (!e) continue;
    const data = { slug: x.slug, source: "vitals", equipment: x.equipment, level: x.level, mechanic: x.mechanic, instructions: x.instructions, images: x.images, secondary: x.secondary };
    if (Object.entries(data).some(([k, v]) => !same(e[k as keyof typeof e], v))) {
      await prisma.exercise.update({ where: { id: e.id }, data });
      updated++;
    }
  }
  console.log(`Exercise library: ${created} added, ${updated} updated, ${rows.length + file.enrich.length} in total`);
}
