/**
 * Muscles, down to the head or part an exercise targets. Stored as "Group · Part", e.g. "Biceps · Long head".
 * The same list is in frontend/lib/muscles.ts.
 */
export const MUSCLES: { group: string; lower?: boolean; parts: string[] }[] = [
  { group: "Chest", parts: ["Upper chest (clavicular head)", "Middle chest (sternal head)", "Lower chest (costal head)"] },
  { group: "Back", parts: ["Lats (latissimus dorsi)", "Upper traps", "Middle traps & rhomboids", "Lower traps", "Teres major", "Lower back (erector spinae)"] },
  { group: "Shoulders", parts: ["Front delt (anterior)", "Side delt (lateral)", "Rear delt (posterior)", "Rotator cuff"] },
  { group: "Biceps", parts: ["Long head", "Short head", "Brachialis"] },
  { group: "Triceps", parts: ["Long head", "Lateral head", "Medial head"] },
  { group: "Forearms", parts: ["Brachioradialis", "Wrist flexors", "Wrist extensors"] },
  { group: "Quads", lower: true, parts: ["Rectus femoris", "Vastus lateralis (outer)", "Vastus medialis (teardrop)", "Vastus intermedius"] },
  { group: "Hamstrings", lower: true, parts: ["Biceps femoris", "Semitendinosus & semimembranosus"] },
  { group: "Glutes", lower: true, parts: ["Gluteus maximus", "Gluteus medius", "Gluteus minimus"] },
  { group: "Hips", lower: true, parts: ["Adductors (inner thigh)", "Abductors (outer hip)", "Hip flexors"] },
  { group: "Calves", lower: true, parts: ["Gastrocnemius", "Soleus", "Tibialis anterior"] },
  { group: "Neck", parts: ["Front of neck", "Back & sides of neck"] },
  { group: "Core", parts: ["Upper abs", "Lower abs", "Obliques", "Transverse abdominis"] },
  { group: "Full body", parts: ["Compound (several muscles)"] },
];

export const MUSCLE_VALUES = MUSCLES.flatMap((m) => m.parts.map((p) => `${m.group} · ${p}`));

/** Lower-body lifts progress in bigger steps (5% vs 2.5%). */
export const isLowerBody = (muscle: string | null | undefined) =>
  !!muscle && MUSCLES.some((m) => m.lower && (muscle === m.group || muscle.startsWith(`${m.group} ·`)));
