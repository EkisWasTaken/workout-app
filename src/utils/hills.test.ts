import { describe, it, expect } from 'vitest'
import { gradeAdjustedPace, gradedEffortSecs } from './analysis'
import { effortVdotSamples } from './fitness'
import { sessionKcal } from './energy'
import { sessionsForTargets, type LoggedSession } from './fuelReview'
import { plannedMatch } from './workouts'
import type { Workout } from '@/types'

/** A steady run; `gradeAt` gives the slope at each second. */
function run(secs: number, speed: number, gradeAt: (t: number) => number, over: object = {}) {
	const time = Array.from({ length: secs + 1 }, (_, i) => i)
	let h = 100
	const altitude = time.map(t => (h += gradeAt(t) * speed))
	return {
		sport_type: 'Run', start_date_local: new Date().toISOString(), name: 'Run',
		distance: secs * speed, moving_time: secs,
		streams: { time, distance: time.map(t => t * speed), altitude },
		...over,
	}
}
const flat = run(1500, 3.5, () => 0)
const climb = run(1500, 3.5, () => 0.03)
const rolling = run(1500, 3.5, t => (Math.floor(t / 150) % 2 ? -0.06 : 0.06))
const drop = run(1500, 3.5, () => -0.08)

describe('hills in running fitness', () => {
	it('credits a climb and discounts a descent', () => {
		const v = (a: object) => effortVdotSamples([a])[0].vdot
		expect(v(climb)).toBeGreaterThan(v(flat) + 2)
		expect(v(drop)).toBeLessThan(v(flat))
		expect(v(rolling)).toBeGreaterThan(v(flat))
	})
	it('does not let a steep descent count for more than 20%', () => {
		expect(gradeAdjustedPace(drop)!.factor).toBeCloseTo(0.8, 2)
		// Energy really does fall further than that going downhill.
		expect(gradeAdjustedPace(drop)!.energyFactor).toBeLessThan(0.7)
	})
	it('barely moves an effort over gentle ups and downs that cancel out', () => {
		// 2% up and down: credit for the climbs must not outrun what the descents give back.
		const gentle = run(1500, 3.5, t => (Math.floor(t / 150) % 2 ? -0.02 : 0.02))
		expect(gradeAdjustedPace(gentle)!.factor).toBeLessThan(1.012)
	})
	it('adjusts the best effort inside a run, not just the whole run', () => {
		expect(gradedEffortSecs(climb, 3000)!).toBeLessThan(gradedEffortSecs(flat, 3000)! - 60)
		expect(gradedEffortSecs(flat, 3000)!).toBeCloseTo(3000 / 3.5, -1)
		expect(gradedEffortSecs(flat, 50000)).toBeNull()
	})
	it('keeps raw times when there is no altitude', () => {
		const a = { ...flat, streams: undefined, best_efforts: [{ name: '5 km', distance: 5000, elapsed_time: 1400 }] }
		expect(effortVdotSamples([a])[0].label).toBe('5 km best effort')
	})
})

describe('hills in calories', () => {
	const base = { date: '2026-12-01', sport: 'running' as const, km: 10 }
	it('costs more for a hilly run', () => {
		expect(sessionKcal({ ...base, hillFactor: 1.1 }, 80)).toBe(Math.round(0.9 * 80 * 11))
		expect(sessionKcal(base, 80)).toBe(720)
		// A broken altitude trace cannot swing a day's target far.
		expect(sessionKcal({ ...base, hillFactor: 3 }, 80)).toBe(Math.round(720 * 1.2))
	})
})

describe('daily targets follow what happened', () => {
	const s = (date: string, done: boolean, extra: Partial<LoggedSession> = {}): LoggedSession =>
		({ date, sport: 'running', km: 10, durationMin: 60, done, ...extra })
	it('drops a skipped past session, keeps today and later, and uses actuals once done', () => {
		const out = sessionsForTargets([
			s('2026-11-30', false), s('2026-12-01', false), s('2026-12-03', false),
			s('2026-11-29', true, { actualKm: 14, actualMin: 80, hillFactor: 1.05 }),
		], '2026-12-01')
		expect(out.map(x => x.date)).toEqual(['2026-12-01', '2026-12-03', '2026-11-29'])
		expect(out[2]).toMatchObject({ km: 14, durationMin: 80, hillFactor: 1.05 })
	})
})

describe('importing a recording', () => {
	const w = (id: number, over: Partial<Workout>) => ({ id, name: 'x', date: '2026-12-01', type: 'running', isCompleted: 0, ...over }) as Workout
	it('finds the planned session it belongs to', () => {
		const list = [w(1, { type: 'gym' }), w(2, { distance: 5 }), w(3, { distance: 15 }), w(4, { isCompleted: 1, distance: 14 })]
		expect(plannedMatch(list, '2026-12-01', 'Running', 14)?.id).toBe(3)
		expect(plannedMatch(list, '2026-12-02', 'Running', 14)).toBeNull()
		expect(plannedMatch(list, '2026-12-01', 'Bike', 30)).toBeNull()
		expect(plannedMatch(list, '2026-12-01', 'Other')).toBeNull()
	})
})
