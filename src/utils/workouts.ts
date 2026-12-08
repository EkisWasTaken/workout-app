import type { Workout } from '@/types'

export type SportType = 'gym' | 'running' | 'bike' | 'rest' | 'other'

export const SPORT_TYPES: SportType[] = ['gym', 'running', 'bike', 'rest', 'other']

export const SPORT_LABELS: Record<SportType, string> = {
	gym: 'Gym',
	running: 'Running',
	bike: 'Bike',
	rest: 'Rest',
	other: 'Other',
}

/** Resolve a workout to one of the known sport types, falling back to name heuristics. */
export function getWorkoutType(workout: Workout): SportType {
	if (workout.type) {
		const t = workout.type.toLowerCase()
		if (t === 'gym' || t === 'strength') return 'gym'
		if (t === 'running' || t === 'run') return 'running'
		if (t === 'bike' || t === 'cycling' || t === 'cycle') return 'bike'
		if (t === 'rest' || t === 'rest day') return 'rest'
		if (t === 'other') return 'other'
	}
	const n = workout.name.toLowerCase()
	if (n.includes('gym') || n.includes('strength') || n.includes('weights')) return 'gym'
	if (n.includes('run') || n.includes('jog')) return 'running'
	if (n.includes('bike') || n.includes('cycle') || n.includes('cycling')) return 'bike'
	if (n.includes('rest')) return 'rest'
	return 'other'
}

/**
 * The workout's `type` as the forms spell it — "Gym", not "gym".
 *
 * `type` is free text in the database and has been written in several casings:
 * the Add-session form writes "Gym", a template writes "gym", an old CSV import
 * wrote whatever the spreadsheet said. `getWorkoutType` has always been
 * case-insensitive so the stats never noticed — but the edit dialog's
 * `<select>` matches its options exactly, so a session stored as "gym" opened
 * with *Running* selected and its Split field hidden, and saving from there
 * quietly turned a gym session into a run.
 */
export function canonicalWorkoutType(workout: Workout): string {
	return SPORT_LABELS[getWorkoutType(workout)]
}

/**
 * Read a live palette colour out of the stylesheet, so charts drawn in JS use
 * the same tokens as the CSS rather than a second, drifting copy of the hexes.
 *
 * getComputedStyle forces a style recalc, and this is called once per workout
 * chip inside render loops — so results are memoised. Call `clearSportColorCache`
 * after writing new colors to the document.
 */
const colorCache = new Map<string, string>()

export function cssColor(name: string, fallback: string): string {
	const hit = colorCache.get(name)
	if (hit !== undefined) return hit

	const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
	colorCache.set(name, v)
	return v
}

export function getSportColor(type: SportType): string {
	return cssColor(`--color-${type}-primary`, '#94a3b8')
}

export function clearSportColorCache(): void {
	colorCache.clear()
}

/**
 * The unfinished session on that day a new recording belongs to: same sport,
 * closest distance. Without this an import sat beside the plan as a second
 * session, and the day was counted twice.
 */
export function plannedMatch(workouts: Workout[], date: string, type: string, km?: number): Workout | null {
	const sport = getWorkoutType({ type, name: '' } as Workout)
	if (sport !== 'running' && sport !== 'bike' && sport !== 'gym') return null
	const off = (w: Workout) => Math.abs((w.distance ?? 0) - (km ?? 0))
	return workouts
		.filter(w => w.date === date && w.isCompleted !== 1 && getWorkoutType(w) === sport)
		.sort((a, b) => off(a) - off(b))[0] ?? null
}

export const isDistanceSport = (type: SportType) => type === 'running' || type === 'bike'

/**
 * Normalise a gym workout's free-text `gymType` into a split label for stats.
 * Push/Pull/Legs are recognised however they're written; anything else keeps
 * its own name (title-cased), and a blank falls back to "Other".
 */
export function gymSplit(gymType?: string | null): string {
	const t = (gymType || '').trim().toLowerCase()
	if (!t) return 'Other'
	if (t.includes('push')) return 'Push'
	if (t.includes('pull')) return 'Pull'
	if (t.includes('leg')) return 'Legs'
	return t.charAt(0).toUpperCase() + t.slice(1)
}

/** Break a workout's notes into readable steps for a "session plan" list. */
export function noteSteps(workout: Workout): string[] {
	const raw = (workout.notes || '').trim()
	if (!raw) return []
	return raw.split(/(?<=[.!?])\s+(?=[A-Z0-9🎯🏁])/).map(s => s.trim()).filter(Boolean)
}

export interface SessionPlan {
	warmup: string | null
	main: { reps: number; work: string; recovery: string | null } | null
	cooldown: string | null
	finish: string | null
	/** Everything that is not a step: effort cues, HR caps, race tactics. */
	cues: string[]
}

/**
 * Pull the structure out of written notes so it can be laid out as a
 * warm-up → main set → cool-down flow instead of a paragraph to read through.
 * Sentences that are not a recognised step stay as cues, word for word.
 */
export function sessionPlan(notes?: string | null): SessionPlan {
	const plan: SessionPlan = { warmup: null, main: null, cooldown: null, finish: null, cues: [] }
	for (const s of noteSteps({ notes } as Workout)) {
		let m: RegExpMatchArray | null
		if (!plan.main && (m = s.match(/^Main set:\s*(\d+)\s*[x×]\s*(.+?)(?:\s+with\s+(.+?))?\.?$/i))) {
			plan.main = { reps: Number(m[1]), work: m[2].trim(), recovery: m[3]?.trim() ?? null }
		} else if (!plan.warmup && (m = s.match(/^Warm up\s+(.+?)(?:,\s*cool down\s+(.+?))?\.?$/i))) {
			plan.warmup = m[1].trim()
			plan.cooldown = m[2]?.trim() ?? null
		} else if (!plan.finish && (m = s.match(/^Finish with\s+(.+?)\.?$/i))) {
			plan.finish = m[1].replace(/(\d)\s*x\s*(?=\d)/gi, '$1 × ')
		} else {
			plan.cues.push(s)
		}
	}
	return plan
}

/** Split text so paces, times and heart-rate caps can be drawn in bold. */
export function emphasise(text: string): { t: string; b: boolean }[] {
	const re = /(\d{1,2}:\d{2}(?:\s*\/\s*km)?|heart rate (?:under|over|passes|below) \d+|\d+\s*-\s*\d+\s*g carbs)/gi
	// A capture group puts the matches at the odd indices of split().
	return text.split(re).map((t, i) => ({ t, b: i % 2 === 1 })).filter(p => p.t)
}
