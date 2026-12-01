import { describe, it, expect } from 'vitest'
import {
	GYM_PROGRAM, parseExercises, sessionExercises, muscleOf, weeklySets, suggestLoad,
	lastPerformance, exerciseProgress, totalLoad, cleanLog, logText, withLibraryExercises, loggerList,
} from './gym'
import type { Workout, WorkoutTemplate } from '@/types'

const w = (over: Partial<Workout> = {}): Workout =>
	({ id: 1, name: 'Push', date: '2026-12-07', type: 'gym', gymType: 'Push', ...over }) as Workout

describe('parseExercises', () => {
	it('reads a generated plan and keeps the prose', () => {
		const p = parseExercises('Bench press 3x6-10; Pec deck 2x10-15. 1-2 reps in reserve. Log total kg.')
		expect(p.exercises).toEqual([
			{ name: 'Bench press', sets: 3, reps: '6-10' },
			{ name: 'Pec deck', sets: 2, reps: '10-15' },
		])
		expect(p.notes).toBe('1-2 reps in reserve. Log total kg.')
	})
	it('reads the notes a template writes', () => {
		expect(parseExercises('Heavy day — Barbell row 3×8; Lat pulldown 3×8-12').exercises.map(e => e.name))
			.toEqual(['Barbell row', 'Lat pulldown'])
	})
	it('finds nothing in ordinary prose', () => {
		expect(parseExercises('Push — bench/incline press, overhead press. 8–12 hard sets, 1–2 reps in reserve.').exercises).toEqual([])
		expect(parseExercises(undefined).exercises).toEqual([])
	})
})

describe('sessionExercises', () => {
	it('prefers what was logged', () => {
		const logged = [{ name: 'Bench press', sets: 1, reps: '8', log: [{ kg: 80, reps: 8 }] }]
		expect(sessionExercises(w({ exercises: logged, notes: 'Pec deck 3x10; A 1x1; B 1x1' })).source).toBe('logged')
	})
	it('uses the notes when they list at least three exercises', () => {
		const r = sessionExercises(w({ notes: 'A 3x8; B 3x8; C 3x8' }))
		expect(r.source).toBe('planned')
		expect(r.list).toHaveLength(3)
	})
	it('falls back to your own template for the split, then the built-in program', () => {
		const t = [{ id: 7, name: 'Mine', kind: 'gym', workout_type: 'Push' }] as WorkoutTemplate[]
		const rows = { 7: [{ id: 1, template_id: 7, exercise_name: 'Dips', sets: 3, reps: '8' }] }
		expect(sessionExercises(w({ notes: 'Push — easy.' }), t, rows).list[0].name).toBe('Dips')
		const r = sessionExercises(w({ notes: 'Push — easy.' }))
		expect(r.source).toBe('program')
		expect(r.list[0].name).toBe('Bench press')
	})
	it('invents nothing for a finished session or an unknown split', () => {
		expect(sessionExercises(w({ isCompleted: 1 })).list).toEqual([])
		expect(sessionExercises(w({ gymType: 'Mobility', name: 'Mobility' })).list).toEqual([])
	})
})

describe('muscle groups', () => {
	it('places the lifts that share words', () => {
		expect(muscleOf('Seated leg curl')).toBe('hamstrings')
		expect(muscleOf('Cable bar curl')).toBe('biceps')
		expect(muscleOf('Leg extension')).toBe('quads')
		expect(muscleOf('Overhead cable triceps extension')).toBe('triceps')
		expect(muscleOf('Reverse machine fly')).toBe('rear delts')
		expect(muscleOf('Cable fly')).toBe('chest')
		expect(muscleOf('Incline press')).toBe('chest')
		expect(muscleOf('Machine shoulder press')).toBe('shoulders')
		expect(muscleOf('Underwater basket weaving')).toBeNull()
	})
	it('gets every program exercise right', () => {
		for (const list of Object.values(GYM_PROGRAM))
			for (const e of list) expect(muscleOf(e.name), e.name).toBe(e.muscle)
	})
	it('counts a session ticked off without logged sets', () => {
		expect(weeklySets([w({ isCompleted: 1 })]).chest).toBe(8)
	})
	it('gives the four-day program enough weekly sets to grow', () => {
		const week = ['Push', 'Legs', 'Pull', 'Upper'].map((s, i) => w({ id: i, gymType: s, name: s }))
		const sets = weeklySets(week)
		expect(sets.chest).toBeGreaterThanOrEqual(10)
		expect(sets.back).toBeGreaterThanOrEqual(12)
		expect(sets.biceps).toBeGreaterThanOrEqual(6)
		expect(sets.triceps).toBeGreaterThanOrEqual(6)
	})
})

describe('logging and progression', () => {
	const past = w({
		id: 2, date: '2026-11-30', isCompleted: 1,
		exercises: [{ name: 'Bench press', sets: 2, reps: '6-10', log: [{ kg: 80, reps: 10 }, { kg: 80, reps: 10 }] }],
	})
	it('finds the last time before a date, ignoring name case', () => {
		expect(lastPerformance([past], 'bench Press', '2026-12-07')?.log[0].kg).toBe(80)
		expect(lastPerformance([past], 'Bench press', '2026-11-30')).toBeNull()
	})
	it('adds weight when every set hit the top of the range, otherwise adds a rep', () => {
		expect(suggestLoad([{ kg: 80, reps: 10 }, { kg: 80, reps: 10 }], '6-10')).toEqual({ kg: 82.5, text: 'Go up to 82.5 kg' })
		expect(suggestLoad([{ kg: 80, reps: 10 }, { kg: 80, reps: 8 }], '6-10').kg).toBe(80)
		expect(suggestLoad([{ kg: 12, reps: 15 }], '10-15').kg).toBe(13)
	})
	it('keeps the whole plan editable after logging only part of it', () => {
		const saved = [{ name: 'pec deck', sets: 2, reps: '10', log: [{ kg: 30, reps: 10 }] }, { name: 'Dips', sets: 1, reps: '8', log: [{ kg: 0, reps: 8 }] }]
		const out = loggerList(w({ isCompleted: 1, exercises: saved }))
		expect(out[0].name).toBe('Bench press')
		expect(out.find(e => e.name === 'pec deck')?.log).toHaveLength(1)
		expect(out[out.length - 1].name).toBe('Dips')
		expect(out).toHaveLength(GYM_PROGRAM.Push.length + 1)
	})
	it('drops empty and impossible sets', () => {
		const out = cleanLog([{ name: 'A', sets: 3, reps: '8', log: [{ kg: 50, reps: 8 }, { kg: 50, reps: 0 }, { kg: -1, reps: 5 }, { kg: 0, reps: 6 }] }])
		expect(out[0].log).toEqual([{ kg: 50, reps: 8 }, { kg: 0, reps: 6 }])
		expect(totalLoad(out)).toBe(400)
		expect(logText(out)).toBe('A: 50×8, 0×6')
	})
	it('tracks estimated one-rep max over time', () => {
		const later = w({ id: 3, date: '2026-12-07', isCompleted: 1, exercises: [{ name: 'Bench press', sets: 1, reps: '6-10', log: [{ kg: 85, reps: 9 }] }] })
		const [p] = exerciseProgress([later, past])
		expect(p.sessions).toBe(2)
		expect(p.first).toBeCloseTo(106.7, 1)
		expect(p.best).toBeCloseTo(110.5, 1)
		expect(p.last).toEqual({ date: '2026-12-07', kg: 85, reps: 9 })
	})
})

describe('withLibraryExercises', () => {
	it('adds program lifts the library lacks, without duplicating', () => {
		const out = withLibraryExercises([{ id: 1, name: 'bench press', body_part: 'chest' }])
		expect(out.filter(e => e.name.toLowerCase() === 'bench press')).toHaveLength(1)
		expect(out.some(e => e.name === 'Hack squat' && e.body_part === 'quads')).toBe(true)
		expect(new Set(out.map(e => e.id)).size).toBe(out.length)
	})
})
