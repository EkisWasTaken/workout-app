/**
 * A workout's *real* sport, taken from the recording behind it when there is one.
 *
 * The `workouts.type` column is hand-entered and demonstrably unreliable: running
 * sessions typed `Bike`, a 20-minute threshold workout carrying 31 km at 31 km/h.
 * A FIT file records what the watch saw, so when a workout has a recording we
 * believe the recording.
 *
 * Two ways to find that recording:
 *   1. `stravaActivityId` matches an imported activity's id.
 *   2. Failing that, an imported activity on the same calendar date.
 *
 * (2) matters because most older workouts carry dead Strava ids from before the
 * file-import migration, so id matching alone would resolve almost nothing.
 */
import { activitySport } from './activityStats'
import { gradeAdjustedPace } from './analysis'
import { getWorkoutType, type SportType } from './workouts'
import type { Workout } from '@/types'

export interface ActivityIndex {
	byId: Map<number, any>
	byDate: Map<string, any[]>
}

/**
 * An activity id as a number, whatever shape it arrives in.
 *
 * `imported_activities.id` is a bigserial and comes back as a number, but
 * `workouts.stravaActivityId` has been written by several generations of code
 * and holds values like `42`, `"42"` and `"17045921530.0"` — the last of those
 * a pre-migration Strava id stored through a decimal column. Comparing those as
 * strings meant `"42.0"` and `42` were different activities, so a correctly
 * linked workout could silently fail to find its own recording.
 *
 * Returns null for anything that isn't a usable id, including 0 — which is what
 * `addImportedActivity` returns for a duplicate and must never be linked to.
 */
export function toActivityId(value: unknown): number | null {
	if (value === null || value === undefined || value === '') return null
	const n = Number(value)
	return Number.isFinite(n) && n > 0 ? Math.round(n) : null
}

const activityDate = (a: any): string => String(a.start_date_local || a.start_date || '').slice(0, 10)

export function buildActivityIndex(activities: any[]): ActivityIndex {
	const byId = new Map<number, any>()
	const byDate = new Map<string, any[]>()
	for (const a of activities) {
		const id = toActivityId(a.id)
		if (id !== null) byId.set(id, a)
		const d = activityDate(a)
		if (!d) continue
		const list = byDate.get(d)
		if (list) list.push(a)
		else byDate.set(d, [a])
	}
	return { byId, byDate }
}

/** Only distance sessions get re-sported — a gym workout must never absorb a run. */
const isResolvable = (type: SportType) => type === 'running' || type === 'bike'

/**
 * The activity that recorded this workout, or null. When several were recorded
 * on the day, prefer the one closest to the workout's own distance — but that
 * distance may itself be wrong, so it only breaks ties, never rejects a match.
 */
export function resolveActivity(workout: Workout, index: ActivityIndex): any | null {
	if (!isResolvable(getWorkoutType(workout))) return null

	const linked = toActivityId(workout.stravaActivityId)
	if (linked !== null) {
		const hit = index.byId.get(linked)
		if (hit) return hit
	}

	const sameDay = index.byDate.get(workout.date)
	if (!sameDay?.length) return null
	if (sameDay.length === 1) return sameDay[0]

	const km = workout.distance
	if (!km) return sameDay[0]
	return sameDay.reduce((best, a) => {
		const d = Math.abs((a.distance ?? 0) / 1000 - km)
		const bd = Math.abs((best.distance ?? 0) / 1000 - km)
		return d < bd ? a : best
	})
}

/** Map the recorded sport onto a workout sport, or null when it doesn't correspond. */
function sportFromActivity(activity: any): SportType | null {
	switch (activitySport(activity)) {
		case 'run': return 'running'
		case 'ride': return 'bike'
		default: return null
	}
}

/**
 * The sport to display and count this workout as. Falls back to the `type`
 * column (via getWorkoutType) whenever there's no recording to trust.
 */
export function effectiveWorkoutType(workout: Workout, index: ActivityIndex): SportType {
	const declared = getWorkoutType(workout)
	if (!isResolvable(declared)) return declared

	const activity = resolveActivity(workout, index)
	if (!activity) return declared

	return sportFromActivity(activity) ?? declared
}

/** The distance the watch recorded, in km, preferred over the typed-in one. */
export function effectiveDistanceKm(workout: Workout, index: ActivityIndex): number | undefined {
	const activity = resolveActivity(workout, index)
	const metres = Number(activity?.distance)
	if (Number.isFinite(metres) && metres > 0) return Math.round((metres / 1000) * 100) / 100
	return workout.distance
}

/** How much a recorded run's hills added to its energy cost; undefined without altitude. */
export function recordedHills(workout: Workout, index: ActivityIndex): number | undefined {
	if (getWorkoutType(workout) !== 'running') return undefined
	return gradeAdjustedPace(resolveActivity(workout, index))?.energyFactor
}

/**
 * The calories the watch reported for a workout, with the minutes they cover.
 * The linked recording wins over the copy made at import time.
 */
export function recordedEnergy(workout: Workout, index: ActivityIndex): { kcal: number; minutes: number } | undefined {
	const activity = resolveActivity(workout, index)
	const kcal = Number(activity?.calories ?? workout.caloriesBurned)
	const seconds = Number(activity?.moving_time)
	const minutes = Number.isFinite(seconds) && seconds > 0 ? seconds / 60 : Number(workout.actualDuration)
	if (!(kcal > 0) || !(minutes > 0)) return undefined
	return { kcal, minutes }
}
