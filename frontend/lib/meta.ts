export const COMPONENT_META = [
  { key: "nutrition", label: "Nutrition", emoji: "🍽️" },
  { key: "hydration", label: "Hydration", emoji: "💧" },
  { key: "activity", label: "Activity", emoji: "🏃" },
  { key: "sleep", label: "Sleep", emoji: "😴" },
  { key: "alcohol", label: "Alcohol", emoji: "🥃" },
  { key: "smoking", label: "Smoking", emoji: "🚬" },
] as const;

/**
 * BMI with the WHO cut-offs for Asian adults (WHO expert consultation, 2004),
 * which flag risk at a lower BMI than the global 25 / 30 cut-offs.
 */
export const BMI_BANDS = [
  { max: 18.5, label: "Underweight", short: "Under", tone: "warn" },
  { max: 23, label: "Healthy", short: "Healthy", tone: "good" },
  { max: 27.5, label: "Overweight", short: "Over", tone: "warn" },
  { max: Infinity, label: "Obese", short: "Obese", tone: "crit" },
] as const;

export function bmiOf(weightKg: number | null | undefined, heightCm: number | null | undefined) {
  if (!weightKg || !heightCm) return null;
  return Math.round((weightKg / (heightCm / 100) ** 2) * 10) / 10;
}

export function bmiBand(bmi: number) {
  return BMI_BANDS.find((b) => bmi < b.max)!;
}

/** Weight range (kg) that gives a healthy BMI (18.5–22.9) at this height. */
export function healthyWeightRange(heightCm: number) {
  const h2 = (heightCm / 100) ** 2;
  // Round inwards so both ends really are a healthy BMI
  return [Math.ceil(18.5 * h2), Math.floor(22.9 * h2)] as const;
}
