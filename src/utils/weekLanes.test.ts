import { expect, it } from 'vitest'
import type { Workout } from '@/types'
import { weekLanes } from './weekLanes'
import { getWorkoutType } from './workouts'

it('lights a day by what was done on it, a run before the gym', () => {
	const w = (date: string, type: string, isCompleted = 1, more = {}) => ({ id: 1, date, name: '', type, isCompleted, ...more }) as Workout
	const lanes = weekLanes([
		w('2026-12-28', 'gym'), w('2026-12-28', 'running', 1, { distance: 10, duration: 50 }),
		w('2026-12-29', 'gym'), w('2026-12-30', 'running', 0), w('2026-12-31', 'rest'), w('2027-01-04', 'running'),
	], '2026-12-28', getWorkoutType, x => x.distance)
	expect(lanes.map(l => l.sport)).toEqual(['running', 'gym', null, null, null, null, null])
	expect(lanes[0].done).toBe(2)
	expect(lanes[0].lapSecs).toBeCloseTo(3)
})
