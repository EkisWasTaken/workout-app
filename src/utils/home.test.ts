import { describe, it, expect } from 'vitest'
import { pickMainGoal, goalPath, checkOffUpdate, estimatedFitness, effortLadder } from './home'
import type { Target, Workout } from '@/types'

const t = (over: Partial<Target>): Target =>
	({ key: 'r:1', name: 'x', distanceM: 10000, goalTimeSecs: 2400, date: '2027-01-01', neededVdot: 50, terrainFactor: 1, kind: 'race', ...over }) as Target
const day = (d: string) => new Date(`${d}T00:00:00`).getTime()

describe('pickMainGoal', () => {
	const goals = [
		t({ key: 'a', date: '2026-12-24' }),
		t({ key: 'b', date: '2027-05-22', distanceM: 21100 }),
		t({ key: 'c', date: '2027-09-12', distanceM: 21100 }),
		t({ key: 'old', date: '2026-01-01', distanceM: 42195 }),
		t({ key: 'someday', date: null, distanceM: 42195 }),
	]
	it('takes the longest upcoming race, the sooner of two equals', () => {
		expect(pickMainGoal(goals, '2026-12-01')?.key).toBe('b')
	})
	it('keeps a goal you picked while it is still ahead', () => {
		expect(pickMainGoal(goals, '2026-12-01', 'a')?.key).toBe('a')
		expect(pickMainGoal(goals, '2026-12-25', 'a')?.key).toBe('b')
	})
	it('prefers races over standing distance goals, and returns null with nothing ahead', () => {
		const d = t({ key: 'd', kind: 'distance', distanceM: 42195, date: '2027-03-01' })
		expect(pickMainGoal([d, goals[0]], '2026-12-01')?.key).toBe('a')
		expect(pickMainGoal([], '2026-12-01')).toBeNull()
	})
})

describe('goalPath', () => {
	const line = [{ date: '2026-11-01', vdot: 45, sourceDate: '2026-11-01' }, { date: '2026-12-08', vdot: 99, sourceDate: '2026-12-08' }]
	const out = goalPath(line, 46, t({ date: '2027-01-30', neededVdot: 52 }) as Target & { date: string }, '2026-12-01', [
		t({ key: 'mid', name: 'Trial', date: '2026-12-31' }), t({ key: 'late', date: '2027-06-01' }),
	])
	it('ends the real line today and starts the path there', () => {
		expect(out.actual.map(p => p.y)).toEqual([45, 46])
		expect(out.path[0]).toMatchObject({ x: day('2026-12-01'), y: 46 })
		expect(out.path[out.path.length - 1]).toMatchObject({ x: day('2027-01-30'), y: 52 })
	})
	it('puts races on the way onto the path, and no others', () => {
		expect(out.milestones).toHaveLength(1)
		expect(out.milestones[0].y).toBeCloseTo(49, 0)
		expect(out.milestones[0].note).toBe('Trial')
	})
})

describe('estimatedFitness', () => {
	// A 5k test on 1 Oct set 45; since then easy runs got 5% faster at the same heart rate.
	const line = [
		{ date: '2026-10-01', vdot: 45, sourceDate: '2026-10-01' },
		{ date: '2026-11-01', vdot: 45, sourceDate: '2026-10-01' },
		{ date: '2026-12-01', vdot: 47, sourceDate: '2026-12-01' },
	]
	const pace = [
		{ date: '2026-09-20', paceSec: 420 }, { date: '2026-09-28', paceSec: 420 },
		{ date: '2026-10-25', paceSec: 400 }, { date: '2026-10-30', paceSec: 400 },
	]
	const out = estimatedFitness(line, pace)
	it('lifts the last hard effort by how much easy running has improved since', () => {
		expect(out[0].y).toBe(45)
		expect(out[1].y).toBeCloseTo(47.3, 1)
	})
	it('resets to a new hard effort', () => {
		expect(out[2].y).toBe(47)
	})
	it('keeps the effort when there is no heart-rate data to compare', () => {
		expect(estimatedFitness(line, []).map(p => p.y)).toEqual([45, 45, 47])
	})
	it('caps what easy runs alone can claim', () => {
		const fast = [{ date: '2026-09-28', paceSec: 420 }, { date: '2026-09-29', paceSec: 420 }, { date: '2026-10-30', paceSec: 300 }, { date: '2026-10-31', paceSec: 300 }]
		expect(estimatedFitness(line, fast)[1].y).toBeCloseTo(45 * 1.08, 1)
	})
})

describe('effortLadder', () => {
	it('places the goal at 85% and the bar by how close you are', () => {
		const rows = effortLadder([{ name: '5 km', current: 1300 }, { name: '10 km', current: null }], 50)
		expect(rows).toHaveLength(1)
		expect(rows[0].goalSecs).toBeGreaterThan(1150)
		expect(rows[0].fillPct).toBeCloseTo((rows[0].goalSecs / 1300) * 85, 0)
		expect(rows[0].gapSecs).toBe(1300 - rows[0].goalSecs)
	})
})

describe('checkOffUpdate', () => {
	const w = (date: string, isCompleted = 0) => ({ id: 7, date, isCompleted }) as Workout
	it('ticks a past or current session where it is', () => {
		expect(checkOffUpdate(w('2026-11-30'), '2026-12-01')).toEqual({ id: 7, isCompleted: 1 })
		expect(checkOffUpdate(w('2026-12-01'), '2026-12-01')).toEqual({ id: 7, isCompleted: 1 })
	})
	it('moves a session done early to today', () => {
		expect(checkOffUpdate(w('2026-12-03'), '2026-12-01')).toEqual({ id: 7, isCompleted: 1, date: '2026-12-01' })
	})
	it('unticks without moving anything', () => {
		expect(checkOffUpdate(w('2026-11-30', 1), '2026-12-01')).toEqual({ id: 7, isCompleted: 0 })
	})
})
