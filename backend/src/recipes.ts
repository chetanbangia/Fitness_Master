/**
 * Vitamins and minerals of the built-in dishes (seed.ts), worked out from a typical home recipe of raw
 * ingredients. Calories and macros stay as seeded; only the micronutrients come from here.
 *
 * An ingredient is:
 *  - an IFCT 2017 code ("A019" = wheat atta) or an addition ("X003" = toned milk), in grams raw;
 *  - "u:<key>": a USDA SR Legacy food from data/usda-extra.json (bread, cheese, whey…), in grams;
 *  - "d:<dish>": another dish, in portions of it (combos and thalis are built from their parts);
 *  - "j:<juice>": a fresh juice from juices.ts, in ml.
 * Salt added in cooking is in SALT_G (sodium is 39.3% of salt); packaged foods already include theirs.
 * Cooking losses of heat-sensitive vitamins (C, folate, B1) are not modelled, so cooked dishes read a little high.
 */
import { indianFood, microsOf, USDA_EXTRA } from "./indianfoods.js";
import { juiceById, juicePer100 } from "./juices.js";
import { addMicros, scaleMicros, type Micros } from "./micros.js";

type Part = [string, number];

export const RECIPES: Record<string, Part[]> = {
  // Breads & grains
  "Roti / Chapati": [["A019", 30]],
  "Paratha (plain)": [["A019", 45], ["T013", 8]],
  "Aloo Paratha": [["A019", 50], ["F006", 60], ["T013", 8]],
  Naan: [["A018", 75], ["X002", 10], ["u:butter", 5]],
  Puri: [["A019", 15], ["T005", 5]],
  "White Rice (cooked)": [["A015", 50]],
  "Brown Rice (cooked)": [["A013", 50]],
  "Jeera Rice": [["A015", 50], ["T013", 5]],
  "Biryani (chicken)": [["A015", 75], ["N001", 80], ["G017", 30], ["X002", 20], ["T005", 10]],
  "Veg Pulao": [["A015", 60], ["D061", 20], ["F002", 20], ["T005", 7]],
  Poha: [["A011", 60], ["G017", 25], ["F006", 20], ["H012", 8], ["T005", 7]],
  Upma: [["A022", 60], ["G017", 20], ["D061", 10], ["T005", 8]],
  "Oats (cooked with milk)": [["X004", 40], ["X003", 200], ["X005", 5]],
  "Bread (white)": [["u:breadWhite", 27]],
  "Bread (brown)": [["u:breadBrown", 28]],
  "Cornflakes with milk": [["u:cornflakes", 30], ["X003", 150], ["X005", 5]],
  // South Indian
  Idli: [["A015", 20], ["B003", 7]],
  "Plain Dosa": [["A015", 35], ["B003", 10], ["T005", 5]],
  "Masala Dosa": [["A015", 40], ["B003", 12], ["F006", 80], ["G017", 20], ["T005", 10]],
  "Vada (medu)": [["B003", 30], ["T005", 8]],
  Sambar: [["B021", 20], ["D076", 25], ["G017", 15], ["D007", 30], ["T005", 3]],
  "Coconut Chutney": [["H007", 20], ["B001", 3]],
  Uttapam: [["A015", 45], ["B003", 12], ["G017", 20], ["D076", 15], ["T005", 7]],
  // Dals & curries
  "Dal (toor/moong)": [["B021", 30], ["D076", 15], ["T013", 3]],
  "Dal Makhani": [["B004", 30], ["B020", 8], ["D076", 20], ["u:butter", 8], ["u:cream", 10]],
  Rajma: [["B020", 45], ["G017", 25], ["D076", 30], ["T005", 5]],
  Chole: [["B002", 45], ["G017", 25], ["D076", 30], ["T005", 7]],
  "Paneer Butter Masala": [["L003", 70], ["D076", 50], ["G017", 15], ["u:butter", 8], ["u:cream", 15]],
  "Palak Paneer": [["C033", 120], ["L003", 50], ["G017", 15], ["T005", 7], ["u:cream", 5]],
  "Mixed Veg Sabzi": [["D036", 40], ["F002", 30], ["D061", 25], ["F006", 30], ["G017", 15], ["D076", 15], ["T005", 7]],
  "Aloo Sabzi": [["F006", 120], ["D076", 20], ["T005", 7]],
  "Bhindi Fry": [["D056", 110], ["G017", 20], ["T005", 8]],
  Kadhi: [["X002", 100], ["u:besan", 12], ["T005", 4]],
  "Chicken Curry": [["N001", 100], ["G017", 30], ["D076", 30], ["X002", 10], ["T005", 8]],
  "Butter Chicken": [["N001", 90], ["D076", 50], ["u:butter", 10], ["u:cream", 20]],
  "Mutton Curry": [["O001", 100], ["G017", 30], ["D076", 30], ["T005", 10]],
  "Fish Curry": [["S006", 100], ["G017", 25], ["D076", 30], ["T005", 8]],
  "Egg Curry": [["M004", 100], ["G017", 30], ["D076", 40], ["T005", 8]],
  // Combos & thali (rice bowl = 150 g, curry bowl = 150 g / 150 ml)
  "Rajma Chawal – Full Plate": [["d:Rajma", 200 / 150], ["d:White Rice (cooked)", 250 / 150]],
  "Rajma Chawal – Half Plate": [["d:Rajma", 100 / 150], ["d:White Rice (cooked)", 125 / 150]],
  "Kadhi Chawal – Full Plate": [["d:Kadhi", 250 / 150], ["d:White Rice (cooked)", 250 / 150]],
  "Kadhi Chawal – Half Plate": [["d:Kadhi", 125 / 150], ["d:White Rice (cooked)", 125 / 150]],
  "Chole Chawal – Full Plate": [["d:Chole", 200 / 150], ["d:White Rice (cooked)", 250 / 150]],
  "Chole Chawal – Half Plate": [["d:Chole", 100 / 150], ["d:White Rice (cooked)", 125 / 150]],
  "Dal Chawal – Full Plate": [["d:Dal (toor/moong)", 250 / 150], ["d:White Rice (cooked)", 250 / 150]],
  "Dal Chawal – Half Plate": [["d:Dal (toor/moong)", 125 / 150], ["d:White Rice (cooked)", 125 / 150]],
  "Chole Bhature – Full Plate": [["A018", 120], ["T005", 24], ["d:Chole", 200 / 150]],
  "Chole Bhature – Half Plate": [["A018", 60], ["T005", 12], ["d:Chole", 100 / 150]],
  "Chole Kulche – Full Plate": [["A018", 140], ["u:butter", 10], ["d:Chole", 200 / 150]],
  "Chole Kulche – Half Plate": [["A018", 70], ["u:butter", 5], ["d:Chole", 100 / 150]],
  "Puri Sabzi – Full Plate": [["d:Puri", 4], ["d:Aloo Sabzi", 1]],
  "Puri Sabzi – Half Plate": [["d:Puri", 2], ["d:Aloo Sabzi", 0.6]],
  "Chicken Curry Chawal – Full Plate": [["d:Chicken Curry", 200 / 150], ["d:White Rice (cooked)", 250 / 150]],
  "Chicken Curry Chawal – Half Plate": [["d:Chicken Curry", 100 / 150], ["d:White Rice (cooked)", 125 / 150]],
  "Veg Thali – Full Plate": [["d:Roti / Chapati", 2], ["d:White Rice (cooked)", 1], ["d:Dal (toor/moong)", 1], ["d:Mixed Veg Sabzi", 1], ["d:Raita", 1]],
  "Veg Thali – Half Plate": [["d:Roti / Chapati", 1], ["d:White Rice (cooked)", 0.5], ["d:Dal (toor/moong)", 0.7], ["d:Mixed Veg Sabzi", 0.7]],
  // Protein
  "Boiled Egg": [["M004", 50]],
  "Omelette (2 eggs)": [["M001", 100], ["T005", 5]],
  "Chicken Breast (grilled)": [["N003", 130]],
  "Tandoori Chicken": [["N001", 250], ["X002", 20]],
  "Paneer (raw)": [["L003", 100]],
  "Soya Chunks (cooked)": [["B025", 50]],
  "Sprouts Salad": [["B011", 50], ["G017", 15], ["D076", 20], ["E033", 5]],
  // Dairy
  "Curd / Dahi": [["X002", 150]],
  Raita: [["X002", 130], ["D043", 30]],
  "Milk (toned)": [["X003", 250]],
  "Lassi (sweet)": [["X002", 150], ["X003", 50], ["X005", 20]],
  "Buttermilk / Chaas": [["X002", 80]],
  // Snacks & street food
  Samosa: [["A018", 30], ["F006", 50], ["D061", 10], ["T005", 15]],
  Pakora: [["u:besan", 30], ["G017", 30], ["T005", 10]],
  "Pav Bhaji": [["u:breadWhite", 80], ["F006", 80], ["D036", 30], ["D061", 20], ["D076", 40], ["u:butter", 15]],
  "Vada Pav": [["u:breadWhite", 45], ["F006", 70], ["u:besan", 15], ["T005", 10]],
  "Pani Puri": [["A022", 15], ["F006", 30], ["B002", 10], ["T005", 8]],
  "Bhel Puri": [["A015", 35], ["G017", 15], ["D076", 15], ["H012", 10]],
  Dhokla: [["u:besan", 30], ["T005", 3]],
  "Maggi / Instant Noodles": [["u:noodles", 70]],
  Chips: [["u:chips", 50]],
  "Namkeen / Bhujia": [["u:besan", 15], ["H012", 6], ["T005", 9]],
  "Biscuits (Marie)": [["A018", 10], ["X005", 3], ["T005", 2]],
  "Peanuts (roasted)": [["H012", 30]],
  Almonds: [["H001", 12]],
  // Fast food
  Pizza: [["A018", 35], ["u:mozzarella", 25], ["D076", 15]],
  "Burger (veg)": [["u:breadWhite", 50], ["F006", 50], ["D061", 10], ["D076", 10], ["T005", 8]],
  "Burger (chicken)": [["u:breadWhite", 50], ["N003", 70], ["T005", 8]],
  "French Fries": [["u:fries", 117]],
  "Momos (steamed)": [["A018", 60], ["C015", 50], ["G017", 10], ["T005", 3]],
  "Chicken Roll / Kathi Roll": [["A018", 60], ["N001", 70], ["G017", 20], ["T005", 8]],
  "Sandwich (veg grilled)": [["u:breadWhite", 55], ["F006", 30], ["D043", 20], ["D076", 20], ["u:butter", 8]],
  // Fruit & salad
  Banana: [["E012", 100]],
  Apple: [["E001", 150]],
  Orange: [["E047", 130]],
  Mango: [["E036", 165]],
  Papaya: [["E049", 145]],
  Watermelon: [["E065", 150]],
  "Green Salad": [["D043", 60], ["D076", 50], ["G017", 30], ["F002", 20]],
  // Sweets
  "Gulab Jamun": [["L004", 15], ["A018", 3], ["X005", 15], ["T013", 5]],
  Rasgulla: [["L003", 20], ["X005", 15]],
  Jalebi: [["A018", 20], ["X005", 25], ["T013", 8]],
  Kheer: [["X003", 120], ["A015", 10], ["X005", 15]],
  "Halwa (suji/gajar)": [["A022", 25], ["X003", 30], ["T013", 12], ["X005", 20]],
  "Ice Cream": [["u:iceCream", 70]],
  "Chocolate (milk)": [["u:milkChoc", 25]],
  // Drinks
  "Tea with milk & sugar": [["u:tea", 100], ["X003", 50], ["X005", 8]],
  "Coffee with milk & sugar": [["u:coffee", 50], ["X003", 100], ["X005", 8]],
  // Instant coffee powder dissolved in water: a Nescafé / Bru Rs 2 sachet holds about 1.5 g
  "Black coffee (Nescafé Rs 2 sachet)": [["u:coffeeInstant", 1.5]],
  "Black coffee (instant, 1 tsp)": [["u:coffeeInstant", 2]],
  "Black coffee + 1 tsp sugar": [["u:coffeeInstant", 1.5], ["X005", 5]],
  "Black coffee (filter / brewed)": [["u:coffee", 240]],
  "Soft Drink (cola)": [["u:cola", 340]],
  "Fresh Juice": [["j:mosambi", 250]],
  "Beer (calories)": [["u:beer", 500]],
  "Whisky (calories)": [["u:whisky", 28]],
};

/** Grams of salt in one portion, as typically added at home or by a vendor (about 1% of a savoury dish). */
export const SALT_G: Record<string, number> = {
  "Roti / Chapati": 0.2, "Paratha (plain)": 0.5, "Aloo Paratha": 1, Naan: 0.8, Puri: 0.2, "White Rice (cooked)": 0.3,
  "Brown Rice (cooked)": 0.3, "Jeera Rice": 0.8, "Biryani (chicken)": 2.5, "Veg Pulao": 1.5, Poha: 1.5, Upma: 1.5,
  Idli: 0.4, "Plain Dosa": 0.6, "Masala Dosa": 1.2, "Vada (medu)": 0.5, Sambar: 1.2, "Coconut Chutney": 0.4, Uttapam: 0.8,
  "Dal (toor/moong)": 1.2, "Dal Makhani": 1.3, Rajma: 1.3, Chole: 1.3, "Paneer Butter Masala": 1.3, "Palak Paneer": 1.2,
  "Mixed Veg Sabzi": 1.2, "Aloo Sabzi": 1.2, "Bhindi Fry": 0.8, Kadhi: 1.2, "Chicken Curry": 1.5, "Butter Chicken": 1.5,
  "Mutton Curry": 1.5, "Fish Curry": 1.5, "Egg Curry": 1.5, "Chole Bhature – Full Plate": 1, "Chole Bhature – Half Plate": 0.5,
  "Chole Kulche – Full Plate": 1, "Chole Kulche – Half Plate": 0.5, "Omelette (2 eggs)": 0.5, "Chicken Breast (grilled)": 0.8,
  "Tandoori Chicken": 2.5, "Soya Chunks (cooked)": 1, "Sprouts Salad": 0.5, Raita: 0.6, "Buttermilk / Chaas": 0.8,
  Samosa: 0.8, Pakora: 1, "Pav Bhaji": 2, "Vada Pav": 1, "Pani Puri": 1.5, "Bhel Puri": 1, Dhokla: 0.8,
  "Namkeen / Bhujia": 0.6, Pizza: 0.5, "Burger (veg)": 1, "Burger (chicken)": 1, "Momos (steamed)": 1,
  "Chicken Roll / Kathi Roll": 1.5, "Sandwich (veg grilled)": 0.5, "Green Salad": 0.3,
};
const SODIUM_PER_G_SALT = 393;

/** Per 100 g of one ingredient (any of the kinds above except dishes). */
function ingredientPer100(ref: string): Micros | null {
  if (ref.startsWith("u:")) return USDA_EXTRA[ref.slice(2)]?.micros ?? null;
  if (ref.startsWith("j:")) {
    const j = juiceById(ref.slice(2));
    return j ? juicePer100(j).micros : null;
  }
  const f = indianFood(ref);
  return f ? microsOf(f) : null;
}

/** Vitamins and minerals in one portion of a built-in dish; null when there is no recipe for it. */
export function dishMicros(name: string, seen = new Set<string>()): Micros | null {
  const parts = RECIPES[name];
  if (!parts || seen.has(name)) return null;
  seen.add(name);
  const list = parts.map(([ref, amt]) => {
    if (ref.startsWith("d:")) return scaleMicros(dishMicros(ref.slice(2), seen), amt);
    const per100 = ingredientPer100(ref);
    if (!per100) throw new Error(`Recipe "${name}": unknown ingredient ${ref}`);
    return scaleMicros(per100, amt / 100);
  });
  seen.delete(name);
  // A nutrient counts only if every ingredient knows it, so a partial value never looks complete
  const total = addMicros(list, false);
  if (total && SALT_G[name]) total.sodium = Math.round((total.sodium ?? 0) + SALT_G[name] * SODIUM_PER_G_SALT);
  return total;
}
