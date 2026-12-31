import { describe, expect, it } from 'vitest'
import { canonicalWorkoutType, emphasise, getWorkoutType, gymSplit, sessionPlan } from './workouts'
import type { Workout } from '@/types'

const w = (over: Partial<Workout>): Workout =>
	({ id: 1, date: '2026-10-05', name: 'Session', ...over } as Workout)

describe('canonicalWorkoutType', () => {
	// The edit dialog's <select> matches its options exactly, so the casing the
	// database happens to hold has to be normalised before it gets there.
	it('returns the casing the forms use', () => {
		expect(canonicalWorkoutType(w({ type: 'gym' }))).toBe('Gym')
		expect(canonicalWorkoutType(w({ type: 'Gym' }))).toBe('Gym')
		expect(canonicalWorkoutType(w({ type: 'GYM' }))).toBe('Gym')
		expect(canonicalWorkoutType(w({ type: 'running' }))).toBe('Running')
		expect(canonicalWorkoutType(w({ type: 'Bike' }))).toBe('Bike')
	})

	it('maps the aliases the importer accepts onto the same labels', () => {
		expect(canonicalWorkoutType(w({ type: 'strength' }))).toBe('Gym')
		expect(canonicalWorkoutType(w({ type: 'run' }))).toBe('Running')
		expect(canonicalWorkoutType(w({ type: 'cycling' }))).toBe('Bike')
		expect(canonicalWorkoutType(w({ type: 'rest day' }))).toBe('Rest')
	})

	it('falls back to the name when there is no type, like getWorkoutType does', () => {
		expect(canonicalWorkoutType(w({ name: 'Easy run' }))).toBe('Running')
		expect(canonicalWorkoutType(w({ name: 'Push day at the gym' }))).toBe('Gym')
		expect(canonicalWorkoutType(w({ name: 'Something else' }))).toBe('Other')
	})

	it('always returns one of the options the form offers', () => {
		const options = ['Running', 'Gym', 'Bike', 'Rest', 'Other']
		for (const type of ['gym', 'Gym', 'run', 'RUNNING', 'cycle', 'rest', 'other', 'nonsense', '']) {
			expect(options, type).toContain(canonicalWorkoutType(w({ type, name: 'Untitled' })))
		}
	})

	it('agrees with getWorkoutType', () => {
		for (const type of ['gym', 'Running', 'bike', 'rest', 'other']) {
			const one = w({ type })
			expect(canonicalWorkoutType(one).toLowerCase()).toBe(getWorkoutType(one))
		}
	})
})

describe('gymSplit', () => {
	it('collapses however a split is written', () => {
		expect(gymSplit('Push')).toBe('Push')
		expect(gymSplit('push (deload)')).toBe('Push')
		expect(gymSplit('Leg day')).toBe('Legs')
	})

	it('keeps an unrecognised split under its own name', () => {
		expect(gymSplit('upper')).toBe('Upper')
	})

	it('falls back to Other when there is nothing to go on', () => {
		expect(gymSplit('')).toBe('Other')
		expect(gymSplit(null)).toBe('Other')
	})
})

describe('sessionPlan', () => {
	it('lays an interval session out as warm-up, main set, cool-down', () => {
		const p = sessionPlan('Main set: 5x1200 m with 2:30 jog. Even splits, last rep no slower than the first. Warm up 15 min easy + 4 strides, cool down 10 min easy.')
		expect(p.main).toEqual({ reps: 5, work: '1200 m', recovery: '2:30 jog' })
		expect(p.warmup).toBe('15 min easy + 4 strides')
		expect(p.cooldown).toBe('10 min easy')
		expect(p.cues).toEqual(['Even splits, last rep no slower than the first.'])
	})

	it('keeps an easy run as cues plus its strides finish', () => {
		const p = sessionPlan('Easy and conversational. Heart rate under 155 the whole way: slow down or walk hills to hold it. Finish with 6x20 s strides.')
		expect(p.main).toBeNull()
		expect(p.finish).toBe('6 × 20 s strides')
		expect(p.cues).toHaveLength(2)
	})

	it('reads a plan typed by hand, with commas or full stops', () => {
		const want = { warmup: '2 km', main: { reps: 5, work: '1200 m', recovery: '90 s jog' }, cooldown: '2 km', cues: [] }
		expect(sessionPlan('Warm-up 2 km, 5 x 1200 m with 90 s jog, cool-down 2 km')).toMatchObject(want)
		expect(sessionPlan('Warm-up 2 km. 5 x 1200 m with 90 s jog. Cool-down 2 km.')).toMatchObject(want)
	})
	it('reads a race warm-up with no main set', () => {
		const p = sessionPlan('Race. Goal under 45:00: open at 4:30/km, push from 7 km. Warm up 2 km easy with strides, cool down 1 km.')
		expect(p.warmup).toBe('2 km easy with strides')
		expect(p.cooldown).toBe('1 km')
		expect(p.cues).toEqual(['Race.', 'Goal under 45:00: open at 4:30/km, push from 7 km.'])
	})

	it('is empty for no notes', () => {
		expect(sessionPlan(null)).toEqual({ warmup: null, main: null, cooldown: null, finish: null, cues: [] })
	})
})

describe('emphasise', () => {
	it('marks paces and heart-rate caps', () => {
		expect(emphasise('Open at 4:30/km, heart rate under 175 after.').filter(p => p.b).map(p => p.t))
			.toEqual(['4:30/km', 'heart rate under 175'])
	})
})
