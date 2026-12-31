/** The arithmetic behind the Progress cards, kept pure so it can be tested. */
import { addDays, differenceInCalendarDays, format, startOfWeek } from 'date-fns'
import type { SportType } from './workouts'

/** Where the form bands meet; each band gets an equal quarter of the dial. */
const FORM_STOPS = [-45, -25, -10, 5, 25]

/** Form as a position along the dial, 0 (overreaching) to 1 (fresh). */
export function formPosition(form: number): number {
	const f = Math.min(FORM_STOPS[4], Math.max(FORM_STOPS[0], form))
	const i = Math.max(0, FORM_STOPS.findIndex((s, k) => k > 0 && f <= s) - 1)
	return (i + (f - FORM_STOPS[i]) / (FORM_STOPS[i + 1] - FORM_STOPS[i])) / 4
}

export interface DayMark { date: string; col: number; row: number; sports: SportType[]; load: number; size: number }

/** One mark per day for the last `weeks` weeks, Monday first, sized against your own hard days. */
export function dayMarks(
	sessions: { date: string; sport: SportType }[], loads: { date: Date; effort: number }[], today: Date, weeks = 18,
): DayMark[] {
	const start = addDays(startOfWeek(today, { weekStartsOn: 1 }), -7 * (weeks - 1))
	const sports = new Map<string, Set<SportType>>()
	for (const s of sessions) sports.set(s.date, (sports.get(s.date) ?? new Set()).add(s.sport))
	const load = new Map<string, number>()
	for (const l of loads) {
		const k = format(l.date, 'yyyy-MM-dd')
		load.set(k, (load.get(k) ?? 0) + l.effort)
	}
	const out = Array.from({ length: differenceInCalendarDays(today, start) + 1 }, (_, i) => {
		const date = format(addDays(start, i), 'yyyy-MM-dd')
		return { date, col: Math.floor(i / 7), row: i % 7, sports: [...(sports.get(date) ?? [])], load: load.get(date) ?? 0, size: 0 }
	})
	// The 90th percentile rather than the maximum, so one marathon doesn't shrink every other day.
	const sorted = out.map(d => d.load).filter(l => l > 0).sort((a, b) => a - b)
	const hard = sorted[Math.floor(sorted.length * 0.9)] ?? 1
	for (const d of out) if (d.sports.length) d.size = Math.min(1, Math.max(0.25, d.load / hard))
	return out
}

export interface Ring { sport: 'running' | 'gym' | 'bike'; done: number; target: number; unit: string }

/** Done against planned for each sport this week: distance where the plan has one, sessions otherwise. */
export function weekRings(week: { sport: SportType; done: boolean; plannedKm: number; km: number }[]): Ring[] {
	return (['running', 'gym', 'bike'] as const).flatMap((sport): Ring[] => {
		const list = week.filter(w => w.sport === sport)
		if (!list.length) return []
		const finished = list.filter(w => w.done)
		const plannedKm = list.reduce((s, w) => s + w.plannedKm, 0)
		if (sport !== 'gym' && plannedKm > 0) {
			return [{ sport, done: Math.round(finished.reduce((s, w) => s + w.km, 0)), target: Math.round(plannedKm), unit: 'km' }]
		}
		return [{ sport, done: finished.length, target: list.length, unit: list.length === 1 ? 'session' : 'sessions' }]
	})
}

/** A route scaled into a -1 to 1 square, north up, with few enough points to draw cheaply. */
export function routeShape(points: [number, number][], max = 140): [number, number][] {
	if (points.length < 2) return []
	const step = Math.max(1, (points.length - 1) / (max - 1))
	const kept = Array.from({ length: Math.min(max, points.length) }, (_, i) => points[Math.min(points.length - 1, Math.round(i * step))])
	// A degree of longitude shrinks towards the poles.
	const squash = Math.cos((kept[0][0] * Math.PI) / 180)
	const xs = kept.map(p => p[1] * squash), ys = kept.map(p => -p[0])
	const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
	const half = Math.max(x1 - x0, y1 - y0) / 2
	if (!half) return []
	return kept.map((_, i) => [(xs[i] - (x0 + x1) / 2) / half, (ys[i] - (y0 + y1) / 2) / half])
}

/** Seconds per kilometre for each full kilometre; the stub at the end of a run is left out. */
export function kmSplits(activity: any): number[] {
	return (activity?.splits_metric ?? [])
		.filter((s: any) => s.distance >= 900 && (s.moving_time || s.elapsed_time) > 0)
		.map((s: any) => (s.moving_time || s.elapsed_time) / (s.distance / 1000))
}

const MEDAL_DISTANCES = [
	{ name: 'Marathon', km: '42.2' }, { name: 'Half marathon', km: '21.1' }, { name: '10 km', km: '10' }, { name: '5 km', km: '5' }, { name: '1 km', km: '1' },
]

/** The fastest time ever recorded at up to three distances, the longest three you have, shortest first. */
export function personalBests(activities: any[]): { km: string; secs: number; date: string }[] {
	return MEDAL_DISTANCES.flatMap(({ name, km }) => {
		let best: { km: string; secs: number; date: string } | null = null
		for (const a of activities) {
			const secs = a.best_efforts?.find((b: any) => b.name === name)?.elapsed_time
			if (secs > 0 && (!best || secs < best.secs)) best = { km, secs, date: String(a.start_date_local || a.start_date || '') }
		}
		return best ? [best] : []
	}).slice(0, 3).reverse()
}
