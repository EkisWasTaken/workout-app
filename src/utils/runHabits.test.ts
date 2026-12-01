import { describe, it, expect } from 'vitest'
import { runCheck, runHabits, plannedLongKm } from './runHabits'
import type { Workout } from '@/types'

const run = (over: Partial<Workout>): Workout =>
	({ id: 1, name: 'Easy 7k', date: '2026-11-20', type: 'running', isCompleted: 1, ...over }) as Workout

describe('runCheck', () => {
	it('flags an easy run above the heart-rate ceiling', () => {
		expect(runCheck(run({ targetPace: 'Easy 5:45–6:15/km' }), 167, 155).overHr).toEqual({ hr: 167, cap: 155 })
		expect(runCheck(run({}), 150, 155).overHr).toBeNull()
	})
	it('leaves hard sessions alone, even when the name says easy', () => {
		expect(runCheck(run({ name: 'Easy intervals 8x1 min', targetPace: 'Intervals' }), 180, 155).easy).toBe(false)
		expect(runCheck(run({ name: 'Long run 18k (4k strong finish)' }), 175, 155).easy).toBe(false)
	})
	it('flags a long run cut short', () => {
		expect(runCheck(run({ name: 'Long run 17k', distance: 14.1 }), null, 155).short).toEqual({ done: 14.1, planned: 17 })
		expect(runCheck(run({ name: 'Long run 16k', distance: 16.02 }), null, 155).short).toBeNull()
	})
	it('says nothing about a run that has not happened', () => {
		const c = runCheck(run({ name: 'Long run 17k', distance: 17, isCompleted: 0 }), null, 155)
		expect(c.short).toBeNull()
		expect(c.overHr).toBeNull()
	})
	it('reads the planned length from the name', () => {
		expect(plannedLongKm('Long run 22k (last 8k at HM pace)')).toBe(22)
		expect(plannedLongKm('Easy 7k')).toBeNull()
	})
})

describe('runHabits', () => {
	it('counts over a window, skipping easy runs without heart rate', () => {
		const list = [
			run({ id: 1 }), run({ id: 2 }), run({ id: 3 }),
			run({ id: 4, name: 'Long run 16k', distance: 12 }), run({ id: 5, name: 'Long run 15k', distance: 15.3 }),
			run({ id: 6, date: '2026-09-01' }),
		]
		const hr: Record<number, number> = { 1: 150, 2: 168, 6: 150, 5: 150 }
		expect(runHabits(list, w => hr[w.id] ?? null, 155, '2026-11-01')).toEqual({
			easy: { ok: 2, of: 3 }, long: { ok: 1, of: 2 },
		})
	})
})
