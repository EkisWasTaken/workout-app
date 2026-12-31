import { describe, expect, it, vi } from 'vitest'

const sent: any[] = []
let columnMissing = false
const insert = ([row]: any[]) => ({
	select: () => ({
		single: async () => {
			sent.push(row)
			return columnMissing && 'category' in row
				? { data: null, error: { code: 'PGRST204', message: "Could not find the 'category' column of 'food_items' in the schema cache" } }
				: { data: { id: 1, ...row }, error: null }
		},
	}),
})
vi.mock('./supabase', () => ({ supabase: { from: () => ({ insert }) } }))
vi.mock('./auth', () => ({ currentUserId: () => 'u1' }))

const { db } = await import('./db')
const food = { name: 'Oats', kcal_per_100g: 389, protein_per_100g: 13, carbs_per_100g: 60, fat_per_100g: 7 }

describe('saving a food', () => {
	it('stores the category you chose', async () => {
		expect((await db.saveFood({ ...food, category: 'grains' })).category).toBe('grains')
	})
	it('still saves the food when the category column has not been added', async () => {
		columnMissing = true
		const row = await db.saveFood({ ...food, category: 'grains' })
		expect(row).toMatchObject({ name: 'Oats', kcal_per_100g: 389 })
		expect(row.category).toBeUndefined()
		expect(sent).toHaveLength(3)
	})
})
