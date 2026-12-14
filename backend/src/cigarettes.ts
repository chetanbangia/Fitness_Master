/**
 * Cigarette list: each brand maps to a stick format, and each format carries per-stick smoke values.
 *
 * Why formats and not per-brand lab numbers: Indian packs don't print tar, nicotine or carbon monoxide,
 * and no published lab study covers Indian brands one by one. What does differ reliably is the format
 * (size, filter, "light" venting, menthol, bidi), so that's what drives the numbers. Anyone with
 * printed values on a pack (imported brands) can enter them with "From the pack".
 *
 * Numbers per stick, as people actually smoke (not the low "machine" values that ignore blocked vents
 * and deeper puffs):
 *  - nicotineMg: nicotine that reaches the blood. ~1 mg per cigarette on average, almost the same for
 *    lights (Benowitz & Jacob 1984; US NCI Monograph 13, 2001: smokers of "light" cigarettes puff harder).
 *  - tarMg / coMg: smoke delivered under intense (real-world) puffing, scaled by tobacco per stick
 *    (king ~0.7 g, small ~0.55 g, slim ~0.5 g). Bidi: measured 78 mg tar, 2.7 mg nicotine, 39 mg CO per
 *    bidi (lab study of 21 bidi brands smoked the way bidis are smoked; bidi tobacco ~0.22 g).
 *  - Life lost: ~20 min per cigarette (Jackson et al., Addiction 2025). Lights, slims and menthols are
 *    not safer per stick, so this does not change by brand.
 */

export interface CigFormat {
  label: string;
  nicotineMg: number;
  tarMg: number;
  coMg: number;
  /** One line about what's specific to this format. */
  note: string;
}

export const FORMATS = {
  king: { label: "King size · filter", nicotineMg: 1.1, tarMg: 25, coMg: 25, note: "Full-flavour king size: about 0.7 g of tobacco." },
  light: {
    label: "Lights / milds · filter",
    nicotineMg: 1.0,
    tarMg: 21,
    coMg: 22,
    note: "“Light” only means air holes in the filter. Lips and fingers block them, so you take in almost as much as a regular.",
  },
  small: { label: "Regular / small · filter", nicotineMg: 0.9, tarMg: 20, coMg: 20, note: "Shorter stick, a bit less tobacco: smokers often have more of them." },
  slim: { label: "Slim / super slim", nicotineMg: 0.8, tarMg: 16, coMg: 16, note: "Less tobacco per stick, but no less harmful per gram of smoke." },
  menthol: {
    label: "Menthol / capsule",
    nicotineMg: 1.1,
    tarMg: 25,
    coMg: 25,
    note: "Menthol numbs the throat, so smoke is inhaled deeper and quitting is harder.",
  },
  plain: { label: "No filter", nicotineMg: 1.3, tarMg: 33, coMg: 28, note: "No filter: more tar straight into the lungs." },
  bidi: {
    label: "Bidi",
    nicotineMg: 1.0,
    tarMg: 78,
    coMg: 39,
    note: "Tendu leaf burns poorly, so bidis need more puffs: about 3× the tar and carbon monoxide of a cigarette.",
  },
} satisfies Record<string, CigFormat>;

export type FormatKey = keyof typeof FORMATS;

/** Common brands in India and the format each variant is. */
const BRANDS: [name: string, format: FormatKey][] = [
  ["Gold Flake Kings", "king"],
  ["Gold Flake Kings Lights", "light"],
  ["Gold Flake (small)", "small"],
  ["Classic Regular", "king"],
  ["Classic Milds", "light"],
  ["Classic Ultra Milds", "light"],
  ["Classic Ice Burst", "menthol"],
  ["Navy Cut", "small"],
  ["Marlboro Red", "king"],
  ["Marlboro Gold / Advance", "light"],
  ["Marlboro Fuse Beyond / Clove", "menthol"],
  ["Benson & Hedges", "king"],
  ["Davidoff", "king"],
  ["Four Square", "king"],
  ["Red & White", "small"],
  ["Capstan", "small"],
  ["Charminar", "small"],
  ["Bristol", "small"],
  ["Esse (super slim)", "slim"],
];

export interface CigProduct extends CigFormat {
  id: string;
  name: string;
  format: FormatKey;
  /** cigarette or bidi: the smoking log type this product is saved as. */
  type: "cigarette" | "bidi";
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export const CIGARETTES: CigProduct[] = [
  ...BRANDS.map(([name, format]) => ({ id: slug(name), name, format, type: "cigarette" as const, ...FORMATS[format] })),
  // Any other brand: pick the kind of stick
  ...(Object.keys(FORMATS) as FormatKey[])
    .filter((f) => f !== "bidi")
    .map((format) => ({ id: `other-${format}`, name: `Other · ${FORMATS[format].label}`, format, type: "cigarette" as const, ...FORMATS[format] })),
  { id: "bidi", name: "Bidi (any brand)", format: "bidi", type: "bidi", ...FORMATS.bidi },
];

export const cigaretteById = (id: string) => CIGARETTES.find((c) => c.id === id);
