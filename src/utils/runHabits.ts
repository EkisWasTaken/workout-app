/**
 * Two habits that decide whether a running plan works: easy runs staying easy,
 * and long runs being run to their full length.
 */
import { matchZone } from './vdot'
import { getWorkoutType } from './workouts'
import type { Workout } from '@/types'

/** "Long run 18k" → 18. Completing a run overwrites `distance`, so the name keeps the plan. */
export const plannedLongKm = (name: string): number | null => {
	const m = name.match(/long run\s+(\d+(?:\.\d+)?)\s*k/i)
	return m ? Number(m[1]) : null
}

/** An easy run by its zone, or by its name when it has none. Fast finishes don't count. */
function isEasy(w: Workout): boolean {
	if (/finish|pace|race|trial|interval/i.test(w.name)) return false
	const zone = matchZone((w.targetPace || '').split(/\s+\d/)[0])
	if (zone) return zone === 'easy' || zone === 'recovery'
	return /easy|recovery|long run|shake/i.test(w.name)
}

export interface RunCheck {
	easy: boolean
	overHr: { hr: number; cap: number } | null
	short: { done: number; planned: number } | null
}

/** What a finished run says about those habits. `avgHr` is null without a recording. */
export function runCheck(w: Workout, avgHr: number | null, cap: number | null): RunCheck {
	const done = w.isCompleted === 1
	const easy = isEasy(w)
	const planned = plannedLongKm(w.name)
	return {
		easy,
		overHr: done && easy && avgHr && cap && avgHr > cap ? { hr: Math.round(avgHr), cap } : null,
		// A 3% margin absorbs GPS wobble.
		short: done && planned && w.distance && w.distance < planned * 0.97 ? { done: w.distance, planned } : null,
	}
}

export function runHabits(
	workouts: Workout[],
	avgHrOf: (w: Workout) => number | null,
	cap: number | null,
	since: string,
) {
	const easy = { ok: 0, of: 0 }, long = { ok: 0, of: 0 }
	for (const w of workouts) {
		if (w.isCompleted !== 1 || w.date < since || getWorkoutType(w) !== 'running') continue
		const hr = avgHrOf(w)
		const check = runCheck(w, hr, cap)
		if (check.easy && hr && cap) { easy.of++; if (!check.overHr) easy.ok++ }
		if (plannedLongKm(w.name) && w.distance) { long.of++; if (!check.short) long.ok++ }
	}
	return { easy, long }
}
