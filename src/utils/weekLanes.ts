import { addDays, format, parseISO } from 'date-fns'
import type { Workout } from '@/types'
import type { SportType } from './workouts'

export interface LaneDay {
	/** How many sessions are done that day. */
	done: number
	/** The sport that colours the lane: a run before a ride before the gym. */
	sport: SportType | null
	/** One lap of the lane, at the pace of that day's run. */
	lapSecs: number
}

const ORDER: SportType[] = ['running', 'bike', 'gym', 'other']

/** Monday to Sunday, from what has been ticked off. */
export function weekLanes(
	workouts: Workout[], monday: string,
	sportOf: (w: Workout) => SportType, kmOf: (w: Workout) => number | undefined,
): LaneDay[] {
	return Array.from({ length: 7 }, (_, i) => {
		const date = format(addDays(parseISO(monday), i), 'yyyy-MM-dd')
		const done = workouts.filter(w => w.date === date && w.isCompleted === 1 && sportOf(w) !== 'rest')
		const sport = ORDER.find(s => done.some(w => sportOf(w) === s)) ?? null
		const run = done.find(w => sportOf(w) === 'running')
		const km = run && kmOf(run), min = run && (run.actualDuration || run.duration)
		// A 400 m lap at the real pace, forty times faster: 5:00/km goes round in 3 seconds.
		const lapSecs = km && min ? Math.min(6, Math.max(1.8, (min * 60 / km) * 0.4 / 40)) : 2.6
		return { done: done.length, sport, lapSecs }
	})
}
