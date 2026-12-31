import { describe, expect, it } from 'vitest'
import { asPortion, categoryOf, firstPortion, portionChoices, portionGrams, usageFor } from './foodPicker'
import type { MealEntry, MealSlot } from '../types'

const cat = (name: string, kcal = 100, protein: number | null = null, fat: number | null = null) =>
	categoryOf({ name, kcal_per_100g: kcal, protein_per_100g: protein, fat_per_100g: fat })
const entry = (over: Partial<MealEntry>): MealEntry =>
	({ id: 1, date: '2026-12-30', meal: 'lunch' as MealSlot, name: 'x', kcal: 100, protein_g: null, carbs_g: null, fat_g: null, ...over })

describe('categoryOf', () => {
	it.each([
		['Chicken breast', 'protein'], ['Kycklingfilé', 'protein'], ['Basmati rice, cooked', 'grains'], ['Ris', 'grains'],
		['Milk 1.5%', 'dairy'], ['Ägg', 'dairy'], ['Kvarg vanilj', 'dairy'], ['Banana', 'plants'], ['Potatis', 'plants'],
		['Orange juice', 'drinks'], ['Orange', 'plants'], ['Peanut butter', 'fats'], ['Potato crisps', 'snacks'],
		['Milk chocolate', 'snacks'], ['Whey protein powder', 'sport'], ['Eggplant', 'other'], ['Havregryn', 'grains'], ['Köttbullar', 'protein'], ['Öl', 'drinks'],
	])('%s is %s', (name, want) => expect(cat(name)).toBe(want))

	it('falls back on macros, and your own choice always wins', () => {
		expect(cat('Mystery', 110, 25, 1)).toBe('protein')
		expect(cat('Mystery', 700, 2, 78)).toBe('fats')
		expect(cat('Mystery')).toBe('other')
		expect(categoryOf({ name: 'Banana', kcal_per_100g: 89, protein_per_100g: 1, fat_per_100g: 0, category: 'sport' })).toBe('sport')
	})
})

describe('usageFor', () => {
	it('ranks what belongs to this meal first and remembers weights newest first', () => {
		const u = usageFor('breakfast', [
			entry({ food_id: 2, grams: 200, meal: 'dinner' }), entry({ food_id: 2, grams: 150, meal: 'dinner' }),
			entry({ food_id: 1, grams: 80, meal: 'breakfast' }), entry({ food_id: 1, grams: 80, meal: 'breakfast' }), entry({ food_id: 1, grams: 60, meal: 'breakfast' }),
			entry({ name: 'Pizza', kcal: 900 }),
		])
		expect(u.get('f:1')!.score).toBeGreaterThan(u.get('f:2')!.score)
		expect(u.get('f:1')!.grams).toEqual([80, 60])
		expect(u.get('q:Pizza')!.kcal).toBe(900)
	})
})

describe('portions', () => {
	const egg = { g: 60, name: 'egg' }
	it('reads a weight as servings only when it is a tidy number of them', () => {
		expect(asPortion(120, egg)).toEqual({ amount: 2, unit: 'serving' })
		expect(asPortion(100, egg)).toEqual({ amount: 100, unit: 'g' })
		expect(portionGrams({ amount: 2, unit: 'serving' }, egg)).toBe(120)
	})
	it('starts from last time, then one serving, the whole dish, or 100 g', () => {
		expect(firstPortion([180], egg, null)).toEqual({ amount: 3, unit: 'serving' })
		expect(firstPortion([], egg, null)).toEqual({ amount: 1, unit: 'serving' })
		expect(firstPortion([], null, 450)).toEqual({ amount: 450, unit: 'g' })
		expect(firstPortion([], null, null)).toEqual({ amount: 100, unit: 'g' })
	})
	it('offers your own weights among the common ones, once each', () => {
		expect(portionChoices([100, 85], null, null).map(p => p.amount)).toEqual([50, 85, 100, 150, 200])
		expect(portionChoices([120], egg, null)).toEqual([0.5, 1, 2, 3].map(amount => ({ amount, unit: 'serving' })))
	})
})
