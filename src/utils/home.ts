/** The decisions behind the Home page, kept pure so they can be tested. */
import { parseISO } from 'date-fns'
import type { BestPoint } from './fitness'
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

/** What one tap on a session's check circle writes. */
export function checkOffUpdate(w: Workout, today: string): { id: number; isCompleted: 0 | 1; date?: string } {
	if (w.isCompleted === 1) return { id: w.id, isCompleted: 0 }
	// Done ahead of plan: it happened today, so that's where it belongs.
	return { id: w.id, isCompleted: 1, ...(w.date > today ? { date: today } : {}) }
}
