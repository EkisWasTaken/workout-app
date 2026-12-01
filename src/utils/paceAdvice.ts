/**
 * The pace to show on a planned session.
 *
 * Paces are *derived*, never stored. A session records its zone ("Easy",
 * "Threshold", "Race pace"); the number is computed at render time. Change a
 * goal, or get fitter, and the whole schedule updates — no rewriting the plan.
 *
 * Two sources, and conflating them is the trap:
 *
 *   Easy, recovery, threshold, VO₂, reps  →  your CURRENT fitness.
 *     The paces your body can absorb today. Prescribing them from an ambitious
 *     goal turns easy days into tempos.
 *
 *   Race-pace sessions                    →  the GOAL that session trains for,
 *     capped a little above current fitness. Rehearsing goal pace is the point,
 *     but not at a speed you can't yet hold.
 *
 * When a session's zone can't be recognised — legacy rows carrying a whole
 * prescription in the field, like "E 6:00-6:20/km; strides 6-8x100 m" — the
 * written text is shown verbatim and nothing is derived.
 */
import type { Workout } from '@/types'
import {
	paceTable, matchZone, racePaceSecPerKm, fmtPace, fmtPaceRange, type ZoneKey,
} from './vdot'

export interface PaceParts {
	zone: string
	/** The number written on the session, or null when only a zone was given. */
	value: string | null
}

/**
 * Split a target-pace string into a zone and a value.
 *
 * Three shapes, in descending order of preference:
 *
 *   "Threshold"               a bare zone. The best form, and what generated
 *                             plans write: nothing to go stale, the pace is
 *                             derived from today's fitness every time.
 *   "Threshold 4:45–4:55/km"  zone plus a number. The zone still drives the
 *                             derived pace; the number is only a fallback.
 *   "6:00-6:20 w/ strides"    a whole prescription in the field. Nothing can be
 *                             derived from it, so it is shown verbatim.
 */
export function paceParts(workout: Workout): PaceParts | null {
	const raw = (workout.targetPace || '').trim()
	if (!raw) return null
	const m = raw.match(/^(.+?)\s+([\d:]+(?:[–-][\d:]+)?)\s*\/?\s*km$/)
	if (m) return { zone: m[1].trim(), value: m[2] }
	if (!/\d/.test(raw)) return { zone: raw, value: null }
	return { zone: 'Target', value: raw }
}

/** A race-pace session rehearses the goal; every other zone trains current fitness. */
export function isRacePaceZone(zoneLabel: string, key: ZoneKey): boolean {
	return key === 'marathon' && /race pace|goal/i.test(zoneLabel)
}

/** The goal a session on `date` is training for, resolved by the caller. */
export interface GoalAtDate {
	vdot: number
	distanceM: number
	name: string
	/** 1.0 = flat road. A hilly course is rehearsed at its flat-road-equivalent pace. */
	terrain?: number
}

export interface PaceSources {
	/** VDOT you can race today. Drives every training zone. */
	currentVdot: number | null
	/** The next dated goal on or after a session's date. Drives race-pace sessions. */
	goalFor: (date: string) => GoalAtDate | null
	/** Heart-rate ceiling for easy and recovery running, bpm. */
	easyHrCap?: number | null
}

/** How far above current fitness (in VDOT) a race-pace session may be prescribed. */
const MAX_GOAL_STRETCH = 2

export type PaceBasis = 'fitness' | 'goal' | 'planned'

export interface SessionPace {
	/** Zone name to show ("Easy", "Lidingöloppet pace", or the raw label). */
	zone: string
	/** The pace itself: a range for training zones, a single value for race pace. */
	value: string
	basis: PaceBasis
	/** Human explanation of where the number came from. */
	explain: string
}

/**
 * The pace for this session. Null when the workout carries no pace at all.
 *
 * Falls back to the written text whenever the zone is unrecognised, or the VDOT
 * that zone depends on is unknown — better a stale number than a wrong one.
 */
export function sessionPace(workout: Workout, sources: PaceSources): SessionPace | null {
	const parts = paceParts(workout)
	if (!parts) return null

	// Falling back to what was written only works if something was written. A
	// bare label we can't place — "Fartlek" — has no pace at all, and inventing
	// one would be worse than showing none.
	const planned = (): SessionPace | null => parts.value === null ? null : {
		zone: parts.zone === 'Target' ? 'Planned' : parts.zone,
		value: parts.value,
		basis: 'planned',
		explain: 'Written on the session. No zone recognised, so nothing is derived.',
	}

	const key = matchZone(parts.zone)
	if (!key) return planned()

	if (isRacePaceZone(parts.zone, key)) {
		const goal = sources.goalFor(workout.date)
		if (!goal) return planned()
		// A goal far beyond today's fitness turns the session into an unfinishable race.
		const limit = sources.currentVdot === null ? Infinity
			: Math.round((sources.currentVdot + MAX_GOAL_STRETCH) * 10) / 10
		const capped = goal.vdot > limit
		// Flat-road equivalent: you rehearse race effort on flat ground, and the
		// course's hills are already baked into the VDOT the goal demands.
		const pace = racePaceSecPerKm(capped ? limit : goal.vdot, goal.distanceM)
		const hilly = typeof goal.terrain === 'number' && goal.terrain !== 1
		return {
			zone: `${goal.name} ${capped ? 'build-up pace' : 'pace'}`,
			value: fmtPace(pace),
			basis: 'goal',
			explain: (capped
				? `Your ${goal.name} goal needs VDOT ${goal.vdot} and you are at ${sources.currentVdot}, so this is capped at ${limit}. It speeds up as you get fitter.`
				: `From your ${goal.name} goal (VDOT ${goal.vdot}). Change the goal and this changes with it.`)
				+ (hilly ? ' Flat-road equivalent — the course is hillier, so race day will be slower.' : ''),
		}
	}

	if (sources.currentVdot === null) return planned()
	const zone = paceTable(sources.currentVdot).find(z => z.key === key)!
	const cap = key === 'easy' || key === 'recovery' ? sources.easyHrCap : null
	return {
		zone: cap ? `${zone.label} · under ${cap} bpm` : zone.label,
		value: fmtPaceRange(zone),
		basis: 'fitness',
		explain: `From your current fitness (VDOT ${sources.currentVdot}) — the pace you can absorb today, not a goal pace.`,
	}
}
