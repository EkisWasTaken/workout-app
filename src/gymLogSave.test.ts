import { describe, expect, it, vi } from 'vitest'

const written: any[] = []
let columnMissing = false
const from = vi.fn(() => ({
	update: (row: any) => ({
		eq: async () => {
			if (columnMissing && row.exercises) return { error: { code: 'PGRST204' } }
			written.push(row)
			return { error: null }
		},
	}),
}))
vi.mock('./supabase', () => ({ supabase: { from } }))
vi.mock('./auth', () => ({ currentUserId: () => 'u1' }))

const { db, LOG_SAVED_AS_NOTES } = await import('./db')

const session = { id: 1, isCompleted: 1, notes: 'Felt good.', exercises: [{ name: 'Bench press', sets: 1, reps: '8', log: [{ kg: 80, reps: 8 }] }] }

describe('saving a gym log', () => {
	it('stores the exercises when the column exists', async () => {
		expect(await db.completeWorkout(session)).toBe(1)
		expect(written[written.length - 1].exercises).toHaveLength(1)
	})
	it('keeps the sets as notes when the migration has not been run', async () => {
		columnMissing = true
		expect(await db.completeWorkout(session)).toBe(LOG_SAVED_AS_NOTES)
		expect(written[written.length - 1]).toEqual({ isCompleted: 1, notes: 'Felt good. Logged: Bench press: 80×8.' })
	})
})
