import type { FoodCategory, FoodItem, MealEntry, MealSlot } from '../types'

/** The logic behind the food picker: categories, what you usually eat, and sensible portions. */

export const FOOD_CATEGORIES: { key: FoodCategory; label: string }[] = [
	{ key: 'protein', label: 'Meat, fish & beans' },
	{ key: 'dairy', label: 'Dairy & eggs' },
	{ key: 'grains', label: 'Bread, rice & pasta' },
	{ key: 'plants', label: 'Fruit & veg' },
	{ key: 'fats', label: 'Fats & sauces' },
	{ key: 'snacks', label: 'Snacks & sweets' },
	{ key: 'drinks', label: 'Drinks' },
	{ key: 'sport', label: 'Sports nutrition' },
	{ key: 'other', label: 'Other' },
]

// English and Swedish. `part` matches inside a word, since Swedish joins them
// ("kycklingfilé"); `whole` is for words short enough to hide in others ("ris" in "crisp").
// \b only knows a-z, hence the letter lookarounds.
const match = (part: string, whole = '') =>
	new RegExp(`${part}${whole ? `|(?<!\\p{L})(?:${whole})(?!\\p{L})` : ''}`, 'iu')

/** First match wins, so the specific ("peanut butter", "orange juice") comes before the general. */
const RULES: [FoodCategory, RegExp][] = [
	['sport', match('whey|protein ?(?:powder|bar|shake|pulver)|kasein|casein|maltodextrin|sportdryck|sports drink|energy gel|electrolyte|creatine|kreatin|maurten', 'gels?|pwo')],
	['snacks', match('chocolate|choklad|cookie|biscuit|candy|godis|ice ?cream|glass(?=$| )|crisps|popcorn|cake(?!s? \\(rice)|kaka|kakor|bulle|pastry|donut|munk|snack|granola bar', 'chips|kex|bars?|sweets')],
	['drinks', match('juice|läsk|coffee|kaffe|smoothie|lemonade|saft|kombucha', 'tea|te|cola|coke|soda|beer|öl|wine|vin|water|vatten|latte|cappuccino')],
	['fats', match('peanut ?butter|jordnötssmör|olive ?oil|olivolja|rapsolja|butter|smör(?!gås)|margarin|mayo|ketchup|mustard|senap|dressing|sauce|sås|pesto|hummus|almond|mandel|cashew|walnut|valnöt|peanut|jordnöt|nötter|honey|honung|sylt', 'oil|olja|nuts?|jam|seeds?')],
	['dairy', match('yoghurt|yogurt|kvarg|quark|skyr|milk|mjölk|cheese|cottage|keso|kesella|mozzarella|halloumi|grädde|cream|ägg', 'eggs?|ost|fil|feta')],
	['protein', match('chicken|meatball|kött|kyckling|turkey|kalkon|beef|pork|fläsk|kassler|salmon|lax|tuna|tonfisk|torsk|shrimp|prawn|räk|sausage|korv|bacon|skinka|tofu|tempeh|lentil|linser|beans|bönor|chickpea|kikärt|steak|biff|quorn', 'ham|fish|fisk|cod|meat|mince|färs|sej')],
	['grains', match('oats|oatmeal|havre|rice|bread|bröd|pasta|spaghetti|macaroni|makaron|noodle|nudlar|couscous|bulgur|quinoa|müsli|muesli|granola|cereal|flingor|flour|mjöl|tortilla|bagel|toast|wrap|porridge|gröt|fralla', 'ris|knäcke|buns?')],
	['plants', match('banana|banan|apple|äpple|berr(?:y|ies)|bär(?=$| )|grape|vindruv|mango|avocado|avokado|potato|potatis|carrot|morot|broccoli|spinach|spenat|tomat|cucumber|gurka|pepper|paprika|onion|salad|sallad|vegetable|grönsak|zucchini|mushroom|svamp|cabbage|dates|dadlar|raisin|russin|kiwi|melon|pineapple|ananas|clementin', 'oranges?|apelsin|pears?|päron|corn|majs|peas|ärtor|lök|kål|fruit|frukt')],
]

/** The category you chose, else a guess from the name, else from what it is made of. */
export function categoryOf(f: Pick<FoodItem, 'name' | 'kcal_per_100g' | 'protein_per_100g' | 'fat_per_100g'> & { category?: FoodCategory | null }): FoodCategory {
	if (f.category) return f.category
	const rule = RULES.find(([, re]) => re.test(f.name))
	if (rule) return rule[0]
	if (f.kcal_per_100g > 0) {
		if (((f.fat_per_100g ?? 0) * 9) / f.kcal_per_100g > 0.75) return 'fats'
		if (((f.protein_per_100g ?? 0) * 4) / f.kcal_per_100g > 0.45) return 'protein'
	}
	return 'other'
}

/** What a diary entry was made from: a food, a saved meal, or a typed name logged by kcal. */
export const entryKey = (e: Pick<MealEntry, 'food_id' | 'saved_meal_id' | 'name'>) =>
	e.saved_meal_id ? `m:${e.saved_meal_id}` : e.food_id ? `f:${e.food_id}` : `q:${e.name}`

export interface Usage {
	/** Higher is more usual for this meal. */
	score: number
	/** Weights you logged, newest first, without repeats. */
	grams: number[]
	/** kcal last time: a typed entry has no weight to work from. */
	kcal: number
}

/** How often and how recently each thing was eaten, counting this meal three times. `recent` is newest first. */
export function usageFor(slot: MealSlot, recent: MealEntry[]): Map<string, Usage> {
	const out = new Map<string, Usage>()
	recent.forEach((e, i) => {
		const key = entryKey(e)
		const u = out.get(key) ?? { score: 0, grams: [], kcal: e.kcal }
		u.score += (e.meal === slot ? 3 : 1) * 0.985 ** i
		if (e.grams && !u.grams.includes(e.grams)) u.grams.push(e.grams)
		out.set(key, u)
	})
	return out
}

export interface Portion { amount: number; unit: 'g' | 'serving' }
export interface Serving { g: number; name: string }

/** A weight as servings when it is a tidy number of them, so an egg reads "2", not "120 g". */
export function asPortion(grams: number, serving: Serving | null): Portion {
	const n = serving ? Math.round((grams / serving.g) * 4) / 4 : 0
	return serving && n > 0 && Math.abs(n * serving.g - grams) < 1 ? { amount: n, unit: 'serving' } : { amount: grams, unit: 'g' }
}
export const portionGrams = (p: Portion, serving: Serving | null) =>
	p.unit === 'serving' && serving ? p.amount * serving.g : p.amount

/** Last time's weight, else one serving, else the whole dish (for a meal), else 100 g. */
export const firstPortion = (used: number[], serving: Serving | null, whole: number | null): Portion =>
	used.length ? asPortion(used[0], serving) : serving ? { amount: 1, unit: 'serving' } : { amount: whole ?? 100, unit: 'g' }

/** The portions offered as buttons: yours first, then the common ones, smallest to largest. */
export function portionChoices(used: number[], serving: Serving | null, whole: number | null): Portion[] {
	const common = whole
		? [whole / 4, whole / 2, whole].map(g => Math.round(g))
		: serving ? [0.5, 1, 2, 3].map(n => n * serving.g) : [50, 100, 150, 200]
	const grams = [...new Set([...used.slice(0, 3), ...common])].slice(0, 6)
	return grams.sort((a, b) => a - b).map(g => asPortion(g, serving))
}
