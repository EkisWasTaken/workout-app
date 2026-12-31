import { describe, expect, it } from 'vitest'
import type { Workout } from '@/types'
import { amountMinutes, intervalShape, sessionGraph } from './sessionGraph'

const paces = { easy: 360, work: 240 }
const run = (w: Partial<Workout>) => sessionGraph({ id: 1, date: '2026-12-31', name: 'Run', type: 'running', ...w }, paces)
const kinds = (p: ReturnType<typeof run>) => p!.map(x => `${x.key}:${x.blocks.length}`)

describe('amountMinutes', () => {
	it.each([
		['1200 m', 4.8], ['4 km', 16], ['1k', 4], ['6 min', 6], ['2:30 jog', 2.5], ['90 s jog', 1.5],
		['3 minutes hard', 3], ['90 seconds easy jog', 1.5], ['15 min easy + 4 strides', 15],
	])('%s', (text, min) => expect(amountMinutes(text, 240)).toBeCloseTo(min))
	it('is null without an amount, and never reads a pace as a time', () => {
		expect(amountMinutes('until loose', 240)).toBeNull()
		expect(amountMinutes('4:16/km', 240)).toBeNull()
	})
})

describe('sessionGraph', () => {
	it('draws the 5x1200 m session', () => {
		const g = run({ targetPace: 'Intervals', notes: 'Main set: 5x1200 m with 2:30 jog. Even splits. Warm up 15 min easy + 4 strides, cool down 10 min easy.' })!
		expect(kinds(g)).toEqual(['warmup:1', 'main:9', 'cooldown:1'])
		expect(g[1].label).toBe('5 × 1200 m')
		expect(g[1].note).toBe('2:30 jog between')
		expect(g[1].blocks[0]).toMatchObject({ kind: 'work', size: 4.8, effort: 100 })
		expect(g[1].blocks[1]).toMatchObject({ kind: 'jog', size: 2.5 })
	})

	it('draws what the plan builder writes', () => {
		const g = run({ targetPace: 'Threshold', notes: '2 km easy warm-up. 5 × 1 km at threshold with 90 seconds easy jog. 2 km easy cool-down. Threshold is comfortably hard.' })
		expect(kinds(g)).toEqual(['warmup:1', 'main:9', 'cooldown:1'])
		expect(g![0].blocks[0].size).toBeCloseTo(12)
	})

	it('draws the one-line template format, and a set written only in the name', () => {
		expect(kinds(run({ notes: '2 km warm-up, 5×1k, 2 km cool-down' }))).toEqual(['warmup:1', 'main:5', 'cooldown:1'])
		expect(kinds(run({ name: 'Threshold 5×1k' }))).toEqual(['main:5'])
	})

	it('draws an easy run per km with its strides', () => {
		expect(kinds(run({ distance: 6, targetPace: 'Easy', notes: 'Easy. Finish with 6x20 s strides.' }))).toEqual(['steady:6', 'finish:12'])
	})

	it('draws the fast end of a long run taller', () => {
		const g = run({ distance: 22, targetPace: 'Easy', notes: 'Easy first. Last 8 km at 4:25/km.' })!
		expect(kinds(g)).toEqual(['steady:14', 'fast:8'])
		expect(g[1].blocks[0].effort).toBeGreaterThan(g[0].blocks[0].effort)
		expect(g[1].blocks[0].title).toBe('Km 15')
	})

	it('takes the warm-up off a race day\'s distance', () => {
		const g = run({ name: '🏁 10k', distance: 13, notes: 'Race. Goal under 45:00. Warm up 2 km easy with strides, cool down 1 km.' })!
		expect(kinds(g)).toEqual(['warmup:1', 'race:10', 'cooldown:1'])
	})

	it('draws a time trial as the hard part it is', () => {
		const g = run({ name: 'CHECKPOINT 5k time trial', distance: 10, notes: 'Flat and ice-free. Include warm-up and cool-down.' })!
		expect(kinds(g)).toEqual(['warmup:1', 'race:5', 'cooldown:1'])
	})

	it('only says easy when the plan does', () => {
		expect(run({ distance: 8 })![0].label).toBe('8 km')
		expect(run({ distance: 8, targetPace: 'Easy' })![0].label).toBe('8 km easy')
	})

	it('draws nothing it cannot read', () => {
		expect(run({})).toBeNull()
		expect(run({ distance: 8, isCompleted: 1 })).toBeNull()
		expect(run({ type: 'gym', distance: 5 })).toBeNull()
	})
})

describe('intervalShape', () => {
	const w = (x: Partial<Workout>) => intervalShape({ id: 1, date: '2026-12-31', name: 'Run', type: 'running', ...x })
	it('keeps the reps and drops the recoveries', () => {
		const g = w({ targetPace: 'Intervals', notes: 'Main set: 5x1200 m with 2:30 jog. Warm up 15 min easy + 4 strides, cool down 10 min easy.' })!
		expect(g.flatMap(p => p.blocks).map(b => b.kind)).toEqual(['easy', 'work', 'work', 'work', 'work', 'work', 'easy'])
	})
	it('draws nothing for a steady run or a gym session', () => {
		expect(w({ distance: 17, targetPace: 'Easy' })).toBeNull()
		expect(w({ type: 'Gym', name: 'Push', notes: 'Bench press 3x8' })).toBeNull()
	})
})
