/** The decisions behind the Home page, kept pure so they can be tested. */
import { parseISO } from 'date-fns'
import type { BestPoint } from './fitness'
import { raceTimeFromVdot } from './vdot'
import type { Target, Workout } from '@/types'

type Dated = Target & { date: string }

/**
 * The goal the climb chart is about: the one you picked, else the longest race
 * still ahead (the season's goal rather than the tune-up before it).
 */
export function pickMainGoal(targets: Target[], today: string, chosen?: string | null): Dated | null {
	const ahead = targets.filter((t): t is Dated => !!t.date && t.date >= today)
	const picked = ahead.find(t => t.key === chosen)
	if (picked) return picked
	const races = ahead.filter(t => t.kind === 'race')
	return (races.length ? races : ahead)
		.sort((a, b) => b.distanceM - a.distanceM || a.date.localeCompare(b.date))[0] ?? null
}

const at = (date: string) => parseISO(date).getTime()

/**
 * Where fitness has been, the straight line from today to what the goal needs,
 * and the races that fall along the way.
 */
export function goalPath(line: BestPoint[], current: number, goal: Dated, today: string, others: Target[] = []) {
	const now = at(today), end = at(goal.date)
	const actual = [
		...line.filter(p => at(p.date) < now).map(p => ({ x: at(p.date), y: p.vdot })),
		{ x: now, y: current },
	]
	const onPath = (x: number) => current + (goal.neededVdot - current) * ((x - now) / Math.max(1, end - now))
	const milestones = others
		.filter((t): t is Dated => !!t.date && t.key !== goal.key && t.date > today && t.date < goal.date)
		.map(t => ({ x: at(t.date), y: Math.round(onPath(at(t.date)) * 10) / 10, note: t.name, emphasis: true }))
	// A value on every row the chart will have (the fill ends 1 ms after today), so the
	// dashed line is never broken and redrawn as a solid "gap".
	const path = [
		{ x: now, y: current },
		{ x: now + 1, y: current },
		...milestones.map(m => ({ x: m.x, y: m.y })),
		{ x: end, y: goal.neededVdot },
	].sort((a, b) => a.x - b.x)
	return { actual, path, milestones }
}

const DAY = 86_400_000
const median = (v: number[]) => {
	const s = [...v].sort((a, b) => a - b)
	return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null
}
/** Median aerobic pace in the 28 days up to a date; null with fewer than two runs. */
function paceAround(pace: { date: string; paceSec: number }[], date: string) {
	const end = at(date), from = end - 28 * DAY
	const v = pace.filter(p => at(p.date) <= end && at(p.date) > from).map(p => p.paceSec)
	return v.length >= 2 ? median(v) : null
}

/** How far easy-run improvement alone may move the estimate, either way. */
const EASY_RUN_RANGE: [number, number] = [0.95, 1.08]

/**
 * Fitness that moves with ordinary training. Each point starts from the best
 * hard effort of the last 90 days and scales it by how much faster your steady
 * runs have become at the same heart rate since that effort. A new hard effort
 * resets it; without heart-rate data it is the hard effort alone.
 */
export function estimatedFitness(line: BestPoint[], pace: { date: string; paceSec: number }[]) {
	return line.map(p => {
		const then = paceAround(pace, p.sourceDate), now = paceAround(pace, p.date)
		const ratio = then && now ? Math.min(EASY_RUN_RANGE[1], Math.max(EASY_RUN_RANGE[0], then / now)) : 1
		return { x: at(p.date), y: Math.round(p.vdot * ratio * 10) / 10, source: p.sourceDate }
	})
}

const LADDER: Record<string, number> = { '1 km': 1000, '5 km': 5000, '10 km': 10000, 'Half marathon': 21097.5, Marathon: 42195 }
/** Goal sits at this share of the track, so beating it still has room to show. */
const GOAL_AT = 85

/** Your best times at each distance against what the goal's fitness would run there. */
export function effortLadder(bests: { name: string; current: number | null }[], neededVdot: number) {
	return bests
		.filter((b): b is { name: string; current: number } => b.current !== null && b.name in LADDER)
		.map(b => {
			const goalSecs = raceTimeFromVdot(neededVdot, LADDER[b.name])
			return { name: b.name, secs: b.current, goalSecs, gapSecs: b.current - goalSecs, fillPct: Math.min(100, (goalSecs / b.current) * GOAL_AT) }
		})
}

/** What one tap on a session's check circle writes. */
export function checkOffUpdate(w: Workout, today: string): { id: number; isCompleted: 0 | 1; date?: string } {
	if (w.isCompleted === 1) return { id: w.id, isCompleted: 0 }
	// Done ahead of plan: it happened today, so that's where it belongs.
	return { id: w.id, isCompleted: 1, ...(w.date > today ? { date: today } : {}) }
}
