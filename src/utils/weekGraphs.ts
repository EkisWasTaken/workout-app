/** The arithmetic behind the week-by-week graphs, kept pure so it can be tested. */
import { addWeeks, differenceInCalendarWeeks, startOfWeek } from 'date-fns'
import type { Week } from './progress'

export interface Column { start: number; end: number }
const MON = { weekStartsOn: 1 } as const

/**
 * Monday-started columns covering `from` to `to`, at most `max` of them. A longer
 * span gets several weeks to a column, counted back so the last week ends one.
 */
export function weekColumns(from: number, to: number, max: number): Column[] {
	const last = startOfWeek(to, MON)
	const n = Math.max(1, differenceInCalendarWeeks(last, from, MON) + 1)
	const step = Math.ceil(n / Math.max(1, max)), cols = Math.ceil(n / step)
	return Array.from({ length: cols }, (_, i) => {
		const end = addWeeks(last, 1 - (cols - 1 - i) * step)
		return { start: addWeeks(end, -step).getTime(), end: end.getTime() }
	})
}

// ─── sessions stacked in their week ───────────────────────────────────────────

export interface Item { date: Date; size: number; title: string }
export interface StackBlock { size: number; title: string; planned: boolean; longest: boolean }
export interface StackWeek { label: string; start: Date; blocks: StackBlock[]; done: number; planned: number }

/** Every session as a block in its week: done ones first, biggest at the bottom, then what is still planned. */
export function stackWeeks(weeks: Week[], done: Item[], planned: Item[] = []): StackWeek[] {
	return weeks.map(wk => {
		const inWeek = (l: Item[]) => l.filter(s => s.size > 0 && s.date >= wk.start && s.date <= wk.end).sort((a, b) => b.size - a.size)
		const d = inWeek(done), p = inWeek(planned)
		const sum = (l: Item[]) => l.reduce((s, x) => s + x.size, 0)
		return {
			label: wk.label, start: wk.start, done: sum(d), planned: sum(p),
			blocks: [
				...d.map((s, i) => ({ size: s.size, title: s.title, planned: false, longest: i === 0 })),
				...p.map(s => ({ size: s.size, title: s.title, planned: true, longest: false })),
			],
		}
	})
}

// ─── readings spread over their week ──────────────────────────────────────────

export interface SpreadColumn extends Column { readings: number[]; lo: number | null; hi: number | null; mid: number | null }

/** Each column's readings, how far apart they were, and where the trend stood at the end of it. */
export function spreadColumns(points: { x: number; y: number }[], trend: { x: number; y: number | null }[], cols: Column[]): SpreadColumn[] {
	return cols.map(c => {
		const inside = (p: { x: number }) => p.x >= c.start && p.x < c.end
		const readings = points.filter(inside).map(p => p.y)
		const mids = trend.filter(p => inside(p) && p.y !== null)
		return {
			...c, readings,
			lo: readings.length ? Math.min(...readings) : null,
			hi: readings.length ? Math.max(...readings) : null,
			mid: mids[mids.length - 1]?.y ?? null,
		}
	})
}

/** The range to draw: every trend value, and the readings without the wildest twentieth at each end. */
export function spreadDomain(cols: SpreadColumn[], extra: number[] = []): [number, number] {
	const r = cols.flatMap(c => c.readings).sort((a, b) => a - b)
	const cut = r.length >= 20 ? Math.floor(r.length * 0.05) : 0
	const v = [...cols.flatMap(c => (c.mid === null ? [] : [c.mid])), ...r.slice(cut, r.length - cut), ...extra]
	if (!v.length) return [0, 1]
	const lo = Math.min(...v), hi = Math.max(...v)
	return hi > lo ? [lo, hi] : [lo - 1, hi + 1]
}

// ─── the road to a race ───────────────────────────────────────────────────────

export interface RoadStep extends Column { y: number; kind: 'past' | 'now' | 'ahead' | 'race'; taper: boolean }
const WEEK = 7 * 86_400_000

/** Fitness week by week up to now, then the even steps that would reach what the race needs. */
export function roadSteps(line: { x: number; y: number }[], now: { x: number; y: number }, race: { x: number; y: number }, max: number): RoadStep[] {
	// As much past as there is road ahead, within reason.
	const back = Math.min(52 * WEEK, Math.max(17 * WEEK, race.x - now.x))
	const from = Math.max(line[0]?.x ?? now.x, now.x - back)
	return weekColumns(from, race.x, max).map(c => {
		const kind = race.x < c.end ? 'race' : c.end <= now.x ? 'past' : c.start <= now.x ? 'now' : 'ahead'
		const known = line.filter(p => p.x < c.end)
		const y = kind === 'race' ? race.y : kind === 'now' ? now.y
			: kind === 'past' ? (known[known.length - 1] ?? line[0]).y
				// Already fast enough: hold it.
				: Math.max(now.y, now.y + (race.y - now.y) * ((c.end - now.x) / Math.max(1, race.x - now.x)))
		return { ...c, y, kind, taper: kind === 'ahead' && race.x - c.start < 3 * WEEK }
	})
}

/** Where a month starts along the columns, skipping any too close to the one before. */
export function monthMarks(cols: Column[], colWidth: number, gap = 34): { i: number; t: number }[] {
	const out: { i: number; t: number }[] = []
	cols.forEach((c, i) => {
		const first = !i || new Date(c.end - 1).getMonth() !== new Date(cols[i - 1].end - 1).getMonth()
		const prev = out[out.length - 1]
		if (first && (!prev || (i - prev.i) * colWidth >= gap)) out.push({ i, t: c.end - 1 })
	})
	return out
}
