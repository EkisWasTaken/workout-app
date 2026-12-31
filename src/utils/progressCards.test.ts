import { describe, expect, it } from 'vitest'
import { dayMarks, formPosition, kmSplits, personalBests, routeShape, weekRings } from './progressCards'

describe('formPosition', () => {
	it('gives each band a quarter of the dial and stays on it', () => {
		expect([-25, -10, 5].map(formPosition)).toEqual([0.25, 0.5, 0.75])
		expect(formPosition(-200)).toBe(0)
		expect(formPosition(200)).toBe(1)
	})
})

describe('dayMarks', () => {
	const today = new Date(2026, 11, 30) // a Wednesday
	it('starts on a Monday and stops today', () => {
		const m = dayMarks([], [], today, 2)
		expect(m).toHaveLength(10)
		expect(m[0]).toMatchObject({ date: '2026-12-21', col: 0, row: 0 })
		expect(m[9]).toMatchObject({ date: '2026-12-30', col: 1, row: 2 })
	})
	it('adds up a day with two sessions and keeps an unmeasured one visible', () => {
		const m = dayMarks(
			[{ date: '2026-12-29', sport: 'running' }, { date: '2026-12-29', sport: 'gym' }, { date: '2026-12-28', sport: 'bike' }],
			[{ date: new Date(2026, 11, 29, 7), effort: 40 }, { date: new Date(2026, 11, 29, 18), effort: 20 }], today, 1)
		expect(m[1]).toMatchObject({ sports: ['running', 'gym'], load: 60, size: 1 })
		expect(m[0].size).toBe(0.25)
		expect(m[2].size).toBe(0)
	})
})

describe('weekRings', () => {
	it('counts kilometres when the plan has them and sessions when it does not', () => {
		expect(weekRings([
			{ sport: 'running', done: true, plannedKm: 10, km: 10.4 }, { sport: 'running', done: false, plannedKm: 18, km: 18 },
			{ sport: 'gym', done: true, plannedKm: 0, km: 0 }, { sport: 'bike', done: false, plannedKm: 0, km: 0 },
		])).toEqual([
			{ sport: 'running', done: 10, target: 28, unit: 'km' },
			{ sport: 'gym', done: 1, target: 1, unit: 'session' },
			{ sport: 'bike', done: 0, target: 1, unit: 'session' },
		])
	})
})

describe('routeShape', () => {
	it('fits the square, north up, and caps the points', () => {
		const line = Array.from({ length: 1000 }, (_, i): [number, number] => [59 + i / 1000, 18])
		const s = routeShape(line, 50)
		expect(s).toHaveLength(50)
		expect(s[0][1]).toBeCloseTo(1)
		expect(s[49][1]).toBeCloseTo(-1)
	})
	it('draws nothing for a run that never moved', () => {
		expect(routeShape([[59, 18], [59, 18]])).toEqual([])
	})
})

it('kmSplits drops the unfinished last kilometre', () => {
	expect(kmSplits({ splits_metric: [{ distance: 1000, moving_time: 300 }, { distance: 1000, elapsed_time: 310 }, { distance: 400, moving_time: 100 }] })).toEqual([300, 310])
	expect(kmSplits({})).toEqual([])
})

it('personalBests takes the fastest ever, not the latest', () => {
	const a = (date: string, secs: number) => ({ start_date_local: date, best_efforts: [{ name: '5 km', elapsed_time: secs }] })
	expect(personalBests([a('2026-01-01', 1200), a('2026-02-01', 1300)])).toEqual([{ km: '5', secs: 1200, date: '2026-01-01' }])
})
