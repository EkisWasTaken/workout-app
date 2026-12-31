import { describe, expect, it } from 'vitest'
import { weekWindows } from './progress'
import { roadSteps, spreadColumns, spreadDomain, stackWeeks, weekColumns } from './weekGraphs'

const at = (d: string) => new Date(`${d}T12:00`).getTime()
const today = new Date('2026-12-31T12:00')

describe('week graphs', () => {
	it('gives one column a week, and several weeks to a column when there are too many', () => {
		expect(weekColumns(at('2026-12-01'), at('2026-12-31'), 20)).toHaveLength(5)
		const few = weekColumns(at('2026-01-01'), at('2026-12-31'), 20)
		expect(few.length).toBeLessThanOrEqual(20)
		// No gaps, and today is inside the last one.
		few.slice(1).forEach((c, i) => expect(c.start).toBe(few[i].end))
		expect(few[few.length - 1].end).toBeGreaterThan(at('2026-12-31'))
		expect(few[0].start).toBeLessThanOrEqual(at('2026-01-01'))
	})

	it('stacks sessions biggest first, with planned ones on top and kept out of the total', () => {
		const [w] = stackWeeks(weekWindows(1, today),
			[{ date: new Date('2026-12-28T08:00'), size: 6, title: 'a' }, { date: new Date('2026-12-30T08:00'), size: 14, title: 'b' }, { date: new Date('2026-12-20T08:00'), size: 9, title: 'last week' }],
			[{ date: new Date('2027-01-02T08:00'), size: 18, title: 'c' }])
		expect(w.blocks.map(b => b.title)).toEqual(['b', 'a', 'c'])
		expect([w.done, w.planned]).toEqual([20, 18])
		expect(w.blocks.map(b => b.longest)).toEqual([true, false, false])
	})

	it('spreads readings over their week and keeps an empty week empty', () => {
		const cols = weekColumns(at('2026-12-15'), at('2026-12-31'), 10)
		const s = spreadColumns([{ x: at('2026-12-15'), y: 380 }, { x: at('2026-12-17'), y: 400 }, { x: at('2026-12-29'), y: 370 }],
			[{ x: at('2026-12-15'), y: 385 }, { x: at('2026-12-17'), y: 390 }, { x: at('2026-12-29'), y: 372 }], cols)
		expect(s.map(c => [c.lo, c.hi, c.mid])).toEqual([[380, 400, 390], [null, null, null], [370, 370, 372]])
		expect(spreadDomain(s, [360])).toEqual([360, 400])
		expect(spreadDomain([])).toEqual([0, 1])
	})

	it('climbs from today to what the race needs, ending on race day', () => {
		const steps = roadSteps([{ x: at('2026-12-02'), y: 48 }, { x: at('2026-12-20'), y: 50 }], { x: at('2026-12-31'), y: 51 }, { x: at('2027-02-07'), y: 55 }, 40)
		expect(steps.filter(s => s.kind === 'now').map(s => s.y)).toEqual([51])
		expect(steps[steps.length - 1]).toMatchObject({ kind: 'race', y: 55 })
		const ahead = steps.filter(s => s.kind === 'ahead').map(s => s.y)
		expect(ahead).toEqual([...ahead].sort((a, b) => a - b))
		expect(ahead.every(y => y > 51 && y < 55)).toBe(true)
		// Race week itself is the third of the three.
		expect(steps.filter(s => s.taper).length).toBe(2)
	})

	it('works with no history at all, and on race week', () => {
		expect(roadSteps([], { x: at('2026-12-31'), y: 51 }, { x: at('2027-01-01'), y: 55 }, 20).map(s => s.kind)).toEqual(['race'])
	})
})
