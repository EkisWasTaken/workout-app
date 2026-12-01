import { describe, expect, it } from 'vitest'
import { fillRows, progressVerdict, recentVsPrior, windowProgress, type ChartRow } from './charts'

describe('chart progress helpers', () => {
	it('measures first to last real value inside the window', () => {
		const pts = [{ x: 1, y: 400 }, { x: 2, y: null }, { x: 3, y: 390 }, { x: 4, y: 376 }]
		expect(windowProgress(pts, 2)).toEqual({ startX: 3, start: 390, endX: 4, end: 376, delta: -14 })
		expect(windowProgress([{ x: 1, y: 5 }])).toBeNull()
	})

	it('judges direction by which way is good', () => {
		expect(progressVerdict(-14, 'down')).toBe('better')   // pace: fewer s/km
		expect(progressVerdict(-14, 'up')).toBe('worse')
		expect(progressVerdict(0.2, 'up', 0.5)).toBe('steady')
	})

	describe('fillRows', () => {
		const rows = (...r: ChartRow[]) => r
		const points = [{ x: 10, y: 5 }, { x: 20, y: 7 }]
		it('fills a series between its own ends and closes it right after', () => {
			const out = fillRows(rows({ x: 10, a: 5 }, { x: 20, a: 7 }, { x: 90 }), '__a', 'a', points, 4)
			expect(out.map(r => [r.x, r.__a])).toEqual([[10, 1], [20, 3], [21, 0], [90, 0]])
		})
		// A second row at the same instant has no value for the other lines and breaks them.
		it('never adds a second row where one already sits just after the end', () => {
			const out = fillRows(rows({ x: 10, a: 5 }, { x: 20, a: 7 }, { x: 21, b: 7 }, { x: 90, b: 9 }), '__a', 'a', points, 4)
			expect(out.map(r => r.x)).toEqual([10, 20, 21, 90])
			expect(out[2]).toMatchObject({ b: 7, __a: 0 })
		})
	})

	it('compares recent complete weeks with the ones before, skipping the week in progress', () => {
		expect(recentVsPrior([10, 10, 10, 10, 12, 12, 12, 12, 3], 4)).toEqual({ recent: 12, prior: 10, pct: 20 })
		expect(recentVsPrior([1, 2, 3], 4)).toBeNull()
	})
})
