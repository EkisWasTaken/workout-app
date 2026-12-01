/**
 * Gym sessions as lists of exercises: the built-in program, reading an exercise
 * list out of a session's notes, and the numbers that show whether you're
 * getting stronger.
 */
import { gymSplit } from './workouts'
import type { Exercise, LoggedSet, SessionExercise, Workout, WorkoutTemplate, WorkoutTemplateExercise } from '@/types'

export type Muscle =
	| 'chest' | 'back' | 'shoulders' | 'rear delts' | 'biceps' | 'triceps'
	| 'quads' | 'hamstrings' | 'calves' | 'adductors' | 'core'

export interface ProgramExercise { name: string; muscle: Muscle; sets: number; reps: string }

const ex = (name: string, muscle: Muscle, sets: number, reps: string): ProgramExercise => ({ name, muscle, sets, reps })

/** Push / Legs / Pull plus a second upper-body day: chest, back and arms twice a week. */
export const GYM_PROGRAM: Record<'Push' | 'Legs' | 'Pull' | 'Upper', ProgramExercise[]> = {
	Push: [
		ex('Bench press', 'chest', 3, '6-10'), ex('Incline machine press', 'chest', 3, '8-12'),
		ex('Pec deck', 'chest', 2, '10-15'), ex('Machine shoulder press', 'shoulders', 2, '8-12'),
		ex('Machine lateral raise', 'shoulders', 3, '12-15'), ex('Triceps pushdown', 'triceps', 3, '10-12'),
		ex('Overhead cable triceps extension', 'triceps', 2, '10-15'), ex('Lat pulldown', 'back', 2, '10-12'),
	],
	Legs: [
		ex('Seated leg curl', 'hamstrings', 3, '8-12'), ex('Hack squat', 'quads', 3, '6-10'),
		ex('Romanian deadlift', 'hamstrings', 2, '6-10'), ex('Leg extension', 'quads', 2, '10-15'),
		ex('Standing calf raise', 'calves', 3, '8-12'), ex('Hip adduction machine', 'adductors', 2, '10-15'),
		ex('Hanging knee raise', 'core', 2, '10-15'),
	],
	Pull: [
		ex('Barbell row', 'back', 3, '6-10'), ex('Lat pulldown', 'back', 3, '8-12'),
		ex('Close-grip cable row', 'back', 2, '8-12'), ex('Straight-arm pulldown', 'back', 2, '12-15'),
		ex('Reverse machine fly', 'rear delts', 3, '12-15'), ex('Cable bar curl', 'biceps', 3, '10-12'),
		ex('Lying dumbbell curl', 'biceps', 2, '10-15'), ex('Incline machine press', 'chest', 2, '8-12'),
	],
	Upper: [
		ex('Incline dumbbell press', 'chest', 3, '8-12'), ex('Chest-supported row', 'back', 3, '8-12'),
		ex('Pull-up', 'back', 2, '6-10'), ex('Cable fly', 'chest', 2, '12-15'),
		ex('Machine lateral raise', 'shoulders', 3, '12-20'), ex('Incline dumbbell curl', 'biceps', 2, '10-15'),
		ex('Overhead cable triceps extension', 'triceps', 2, '10-15'),
	],
}

/** Weekly working sets worth aiming for while also training endurance. */
export const WEEKLY_SET_TARGETS: Partial<Record<Muscle, [number, number]>> = {
	chest: [10, 16], back: [12, 18], shoulders: [8, 16], biceps: [6, 12], triceps: [6, 12],
	quads: [4, 10], hamstrings: [4, 10], calves: [3, 8],
}

export const exerciseKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ')

/** Order matters: "leg curl" is hamstrings before "curl" is biceps. */
const MUSCLE_RULES: [RegExp, Muscle][] = [
	[/reverse.*fly|rear delt|face pull/, 'rear delts'],
	[/leg curl|romanian|\brdl\b|deadlift|nordic/, 'hamstrings'],
	[/curl/, 'biceps'],
	[/tricep|pushdown|skull/, 'triceps'],
	[/leg extension|squat|lunge|leg press/, 'quads'],
	[/cal(f|ves)/, 'calves'],
	[/adduct/, 'adductors'],
	[/knee raise|leg raise|plank|crunch|\bcore\b|ab wheel/, 'core'],
	[/shoulder press|overhead press|lateral raise|military/, 'shoulders'],
	[/\brow\b|pull-?down|pull-?up|\bchin/, 'back'],
	[/bench|chest|pec|fly|incline|push-?up|\bdips?\b/, 'chest'],
]

export function muscleOf(name: string): Muscle | null {
	const n = name.toLowerCase()
	return MUSCLE_RULES.find(([re]) => re.test(n))?.[1] ?? null
}

/** "Bench press 3x6-10" → one exercise. A colon means a written-up log, not a plan. */
const LINE = /^([^:]*?[A-Za-z)][^:]*?)\s+([1-9]\d?)\s*[x×]\s*(\d+(?:\s*[-–]\s*\d+)?)$/

export function parseExercises(notes?: string | null): { exercises: SessionExercise[]; notes: string } {
	const exercises: SessionExercise[] = []
	const prose: string[] = []
	for (const raw of (notes || '').split(/(?:;|\s—\s|(?<=\.)\s+)/)) {
		const part = raw.trim()
		if (!part) continue
		const m = part.replace(/\.$/, '').match(LINE)
		if (m) exercises.push({ name: m[1].trim(), sets: Number(m[2]), reps: m[3].replace(/\s|–/g, c => (c === '–' ? '-' : '')) })
		else prose.push(part)
	}
	return { exercises, notes: prose.join(' ') }
}

export type ExerciseSource = 'logged' | 'planned' | 'template' | 'program'

/**
 * What a gym session consists of, most specific first: what was saved on it, a
 * list written in its notes, your template for that split, the built-in program.
 * A finished session never borrows a template — that would claim you did it.
 */
export function sessionExercises(
	w: Workout,
	templates: WorkoutTemplate[] = [],
	rows: Record<number, WorkoutTemplateExercise[]> = {},
): { list: SessionExercise[]; source: ExerciseSource | null; notes: string } {
	const notes = w.notes || ''
	if (w.exercises?.length) return { list: w.exercises, source: 'logged', notes }
	const parsed = parseExercises(notes)
	if (parsed.exercises.length >= 3) return { list: parsed.exercises, source: 'planned', notes: parsed.notes }
	if (w.isCompleted === 1) return { list: [], source: null, notes }

	const split = gymSplit(w.gymType || w.name)
	for (const t of templates) {
		if ((t.kind ?? 'gym') !== 'gym' || gymSplit(t.workout_type || t.name) !== split || !rows[t.id]?.length) continue
		const list = rows[t.id].map(r => ({ name: r.exercise_name, sets: r.sets || 3, reps: r.reps || '' }))
		return { list, source: 'template', notes }
	}
	const program = GYM_PROGRAM[split as keyof typeof GYM_PROGRAM]
	if (!program) return { list: [], source: null, notes }
	return { list: program.map(({ name, sets, reps }) => ({ name, sets, reps })), source: 'program', notes }
}

/** Working sets per muscle across some sessions: logged sets where there are any, planned otherwise. */
export function weeklySets(
	workouts: Workout[],
	templates: WorkoutTemplate[] = [],
	rows: Record<number, WorkoutTemplateExercise[]> = {},
): Partial<Record<Muscle, number>> {
	const out: Partial<Record<Muscle, number>> = {}
	for (const w of workouts) {
		// A session ticked off without logging sets still trained something: count its plan.
		for (const e of sessionExercises({ ...w, isCompleted: 0 }, templates, rows).list) {
			const muscle = muscleOf(e.name)
			if (muscle) out[muscle] = (out[muscle] ?? 0) + (e.log?.length || e.sets)
		}
	}
	return out
}

// ─── logging ──────────────────────────────────────────────────────────────────

/** What the logging form offers: the whole plan, with anything already saved filled in. */
export function loggerList(
	w: Workout,
	templates: WorkoutTemplate[] = [],
	rows: Record<number, WorkoutTemplateExercise[]> = {},
): SessionExercise[] {
	const planned = sessionExercises({ ...w, exercises: null, isCompleted: 0 }, templates, rows).list
	const saved = new Map((w.exercises ?? []).map(e => [exerciseKey(e.name), e]))
	const merged = planned.map(p => {
		const key = exerciseKey(p.name)
		const hit = saved.get(key)
		saved.delete(key)
		return hit ?? p
	})
	return [...merged, ...saved.values()]
}

const validSet = (s: LoggedSet) =>
	Number.isFinite(s.kg) && s.kg >= 0 && s.kg <= 500 && Number.isInteger(s.reps) && s.reps >= 1 && s.reps <= 100

/** Only sets that were really done; exercises with none are left out. */
export function cleanLog(list: SessionExercise[]): SessionExercise[] {
	return list
		// Inputs hand back '' for a blank box; a blank weight means bodyweight.
		.map(e => ({ ...e, log: (e.log ?? []).map(s => ({ kg: Number(s.kg || 0), reps: Number(s.reps) })).filter(validSet) }))
		.filter(e => e.log.length)
}

export const totalLoad = (list: SessionExercise[]) =>
	Math.round(list.reduce((sum, e) => sum + (e.log ?? []).reduce((s, x) => s + x.kg * x.reps, 0), 0))

export const logText = (list: SessionExercise[]) =>
	list.filter(e => e.log?.length)
		.map(e => `${e.name}: ${e.log!.map(s => `${s.kg}×${s.reps}`).join(', ')}`)
		.join('; ')

/** Finished sessions with per-set data, oldest first. */
const history = (workouts: Workout[]) =>
	workouts.filter(w => w.isCompleted === 1 && w.exercises?.length).sort((a, b) => a.date.localeCompare(b.date))

export function lastPerformance(workouts: Workout[], name: string, before: string) {
	const key = exerciseKey(name)
	for (const w of history(workouts).reverse()) {
		if (w.date >= before) continue
		const hit = w.exercises!.find(e => exerciseKey(e.name) === key && e.log?.length)
		if (hit) return { date: w.date, log: hit.log! }
	}
	return null
}

/** Double progression: more weight once every top set reaches the top of the rep range. */
export function suggestLoad(log: LoggedSet[], reps: string): { kg: number; text: string } {
	const kg = Math.max(...log.map(s => s.kg))
	const top = Number(reps.split('-').pop())
	const ready = top > 0 && log.filter(s => s.kg === kg).every(s => s.reps >= top)
	if (kg === 0) return { kg, text: ready ? 'Add a little weight' : 'Beat last time by a rep' }
	if (!ready) return { kg, text: `Stay at ${kg} kg, add a rep` }
	const next = kg + (kg < 20 ? 1 : 2.5)
	return { kg: next, text: `Go up to ${next} kg` }
}

/** Epley estimate; past 15 reps it stops meaning much, so reps are capped there. */
export const e1rm = (s: LoggedSet) => Math.round(s.kg * (1 + Math.min(s.reps, 15) / 30) * 10) / 10

export interface ExerciseProgress {
	name: string
	sessions: number
	/** Estimated one-rep max: first session, best ever, and every session in order. */
	first: number
	best: number
	trend: number[]
	last: { date: string; kg: number; reps: number }
}

export function exerciseProgress(workouts: Workout[]): ExerciseProgress[] {
	const map = new Map<string, ExerciseProgress>()
	for (const w of history(workouts)) {
		for (const e of w.exercises!) {
			if (!e.log?.length) continue
			const top = e.log.reduce((a, b) => (e1rm(b) > e1rm(a) ? b : a))
			const value = e1rm(top)
			const key = exerciseKey(e.name)
			const p = map.get(key) ?? { name: e.name, sessions: 0, first: value, best: 0, trend: [], last: { date: '', kg: 0, reps: 0 } }
			p.sessions++
			p.best = Math.max(p.best, value)
			p.trend.push(value)
			p.last = { date: w.date, kg: top.kg, reps: top.reps }
			map.set(key, p)
		}
	}
	return [...map.values()].sort((a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name))
}

/** The shared library plus any program lift it doesn't have yet (negative ids: not stored). */
export function withLibraryExercises(stored: Exercise[]): Exercise[] {
	const seen = new Set(stored.map(e => exerciseKey(e.name)))
	const extra: Exercise[] = []
	for (const p of Object.values(GYM_PROGRAM).flat()) {
		if (seen.has(exerciseKey(p.name))) continue
		seen.add(exerciseKey(p.name))
		extra.push({ id: -(extra.length + 1), name: p.name, body_part: p.muscle })
	}
	return [...stored, ...extra]
}
