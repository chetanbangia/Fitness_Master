/**
 * What a cigarette, a drink or a short night does to the body, in plain words.
 * Numbers are rounded averages from published research, meant as a nudge, not a diagnosis:
 *  - ~20 min of life per cigarette: Jackson et al., Addiction 2025 (UCL; 17 min men, 22 min women)
 *  - 1 cigarette a day carries ~half the heart-disease risk of 20 a day: Hackshaw et al., BMJ 2018
 *  - Carbon monoxide and heart rate: CDC / WHO quit-smoking timelines
 *  - 1 standard drink = 10 g alcohol = 70 kcal; the liver clears about one per hour
 *  - Heavy drinking after training cuts muscle building by ~24–37%: Parr et al., PLoS One 2014
 *  - Alcohol causes at least 7 cancers and has no safe level: WHO 2023
 *  - Short sleep: ~385 kcal more eaten the next day (Al Khatib et al., EJCN 2017); one night without
 *    sleep cuts muscle building ~18% (Lamon et al., Physiol Rep 2021); 17–19 h awake ≈ 0.05% blood
 *    alcohol (Williamson & Feyer 2000); < 6 h sleep → ~4× more likely to catch a cold (Prather 2015)
 */

export const MIN_LIFE_PER_CIGARETTE = 20;
export const KCAL_PER_STD_DRINK = 70;

export interface Harm {
  /** The headline number, e.g. "−40 min of life" */
  headline: string;
  points: string[];
}

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export function minutesText(min: number) {
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h < 24) return m ? `${h} h ${m} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return `${plural(d, "day")} ${h % 24 ? `${h % 24} h` : ""}`.trim();
}

/** Cigarettes and bidis shorten life; vapes and hookah are counted as sessions. */
export function smokingHarm(type: string, count: number): Harm {
  if (count <= 0) return { headline: "", points: [] };
  if (type === "vape") {
    return {
      headline: `${plural(count, "vape session")}`,
      points: [
        "Nicotine raises heart rate and blood pressure within minutes.",
        "Keeps nicotine addiction going, which makes quitting harder.",
        "Vapour irritates the airways and can cause coughing and wheezing.",
      ],
    };
  }
  if (type === "hookah") {
    return {
      headline: `${plural(count, "hookah session")}`,
      points: [
        "An hour of hookah means breathing in 100–200 times the smoke of one cigarette (WHO).",
        "High carbon monoxide: less oxygen reaches your muscles and brain.",
        "Same cancer and heart risks as cigarettes.",
      ],
    };
  }
  const lost = count * MIN_LIFE_PER_CIGARETTE;
  return {
    headline: `−${minutesText(lost)} of life`,
    points: [
      `About ${MIN_LIFE_PER_CIGARETTE} minutes of life lost per ${type === "bidi" ? "bidi" : "cigarette"}.`,
      "Carbon monoxide takes the place of oxygen in your blood: less stamina in workouts.",
      "Heart rate and blood pressure jump within minutes.",
      count >= 1 && count < 5
        ? "Even 1 a day carries about half the heart-attack risk of 20 a day. There is no safe number."
        : "About 70 of the chemicals in the smoke cause cancer.",
      "Slows muscle recovery and healing.",
    ],
  };
}

export function alcoholHarm(standardDrinks: number, goal?: string | null): Harm {
  if (standardDrinks <= 0) return { headline: "", points: [] };
  const kcal = Math.round(standardDrinks * KCAL_PER_STD_DRINK);
  const hours = Math.ceil(standardDrinks);
  return {
    headline: `+${kcal} empty kcal`,
    points: [
      `${kcal} kcal with no protein or nutrients (mixers and snacks are extra).`,
      `Your liver needs about ${plural(hours, "hour")} to clear it. Don't drive until then.`,
      standardDrinks >= 6
        ? "6+ drinks is a heavy session: it cuts muscle building after training by up to a third."
        : goal === "muscle"
          ? "Alcohol slows muscle building and recovery, more so after a workout."
          : "Raises blood pressure and adds belly fat over time.",
      "Disturbs deep sleep, so you wake up less rested.",
      "Causes at least 7 types of cancer. There is no safe amount (WHO).",
    ],
  };
}

/** When sleep is under the goal: the debt and what it costs the next day. */
export function sleepHarm(hours: number, goal: number): (Harm & { debt: number }) | null {
  const debt = Math.round((goal - hours) * 10) / 10;
  if (debt <= 0) return null;
  return {
    debt,
    headline: `${debt} h short`,
    points: [
      "Hunger hormones go up: people eat about 385 kcal more the day after a short night.",
      "Less muscle building and recovery (one night without sleep cuts it by about 18%).",
      hours < 6 ? "Under 6 hours: about 4× more likely to catch a cold." : "Focus and reaction time drop, much like after a drink.",
      "Higher stress hormone and blood sugar.",
    ],
  };
}
