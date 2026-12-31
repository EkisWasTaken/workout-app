/**
 * A planned session as blocks to draw: how wide each part is (time) and how
 * tall (effort). Read from the session's own notes; anything that can't be
 * read is left out rather than guessed.
 */
import type { SessionExercise, Workout } from '@/types'
import { getWorkoutType, isDistanceSport, sessionPlan } from './workouts'
import { matchZone, type ZoneKey } from './vdot'

export interface SessionBlock {
	kind: 'easy' | 'jog' | 'work' | 'stride'
	/** Width relative to the other blocks: minutes for a run, sets for the gym. */
	size: number
	/** Height, 0–100. */
	effort: number
	/** What this one block is, for the tooltip. */
	title: string
}
export interface SessionPart {
	key: string
	/** Under the blocks, in the plan's own words. */
	label: string
	note?: string
	blocks: SessionBlock[]
}

/** Seconds per km. They only set how wide the blocks are, never a number on screen. */
export interface GraphPaces { easy: number; work: number }

const EFFORT: Record<ZoneKey, number> = { recovery: 28, easy: 38, marathon: 72, threshold: 82, interval: 100, rep: 100 }
const STRIDE_MIN = 1 / 3

/** Minutes in "1200 m", "4 km", "1k", "6 min", "2:30 jog", "90 s". Null when there is no amount. */
export function amountMinutes(text: string | null | undefined, secPerKm: number): number | null {
	const t = text || ''
	const clock = t.match(/\b(\d{1,2}):(\d{2})\b(?!\s*\/)/)
	if (clock) return Number(clock[1]) + Number(clock[2]) / 60
	const m = t.match(/(\d+(?:[.,]\d+)?)\s*(km|k|min(?:ute)?s?|m|s(?:ec(?:ond)?s?)?)\b/i)
	const n = m ? Number(m[1].replace(',', '.')) : 0
	if (!m || !n) return null
	const unit = m[2].toLowerCase()
	if (unit === 'km' || unit === 'k') return (n * secPerKm) / 60
	if (unit === 'm') return (n * secPerKm) / 60_000
	return unit.startsWith('min') ? n : n / 60
}

const amountKm = (text: string | null) => Number(text?.match(/(\d+(?:\.\d+)?)\s*km\b/i)?.[1] ?? 0)
const tidy = (km: number) => Math.round(km * 10) / 10

/** An unbroken stretch as one bar per km (per 5 km when that would be too many to see). */
function stretch(km: number, secPerKm: number, effort: number, kind: 'easy' | 'work', from = 0): SessionBlock[] {
	const step = km > 42.2 ? 5 : 1
	return Array.from({ length: Math.ceil(km / step) }, (_, i) => {
		const len = Math.min(step, km - i * step)
		const start = from + i * step
		return { kind, size: (len * secPerKm) / 60, effort, title: step === 1 ? `Km ${Math.floor(start) + 1}` : `Km ${start + 1} to ${tidy(start + len)}` }
	})
}

export function sessionGraph(w: Workout, paces: GraphPaces): SessionPart[] | null {
	const sport = getWorkoutType(w)
	if (!isDistanceSport(sport)) return null
	const plan = sessionPlan(w.notes)
	const { easy, work } = paces
	const end = (key: string, label: string, name: string): SessionPart => ({
		key, label, blocks: [{ kind: 'easy', size: amountMinutes(label, easy) ?? 10, effort: 34, title: `${name}: ${label}` }],
	})
	const before = plan.warmup ? [end('warmup', plan.warmup, 'Warm up')] : []
	const after = plan.cooldown ? [end('cooldown', plan.cooldown, 'Cool down')] : []

	// "Threshold 5×1k": the name carries the set when the notes don't.
	const named = plan.main ? null : w.name.match(/(\d+)\s*[x×]\s*(\d+(?:\.\d+)?\s*(?:km|k|min|m|s)\b)/i)
	const main = plan.main ?? (named ? { reps: Number(named[1]), work: named[2], recovery: null } : null)
	const zone = matchZone((w.targetPace || '').replace(/^HM\b/i, 'race'))
	const finish = strides(plan.finish)

	if (main) {
		const rep = amountMinutes(main.work, work)
		if (!rep || main.reps < 1 || main.reps > 60) return null
		const jog = amountMinutes(main.recovery, easy)
		const effort = zone && zone !== 'easy' && zone !== 'recovery' ? EFFORT[zone] : 90
		const blocks: SessionBlock[] = []
		for (let i = 1; i <= main.reps; i++) {
			blocks.push({ kind: 'work', size: rep, effort, title: `Rep ${i} of ${main.reps}: ${main.work}` })
			if (jog && i < main.reps) blocks.push({ kind: 'jog', size: jog, effort: 22, title: main.recovery! })
		}
		return [...before, {
			key: 'main', label: `${main.reps} × ${main.work}`, note: main.recovery ? `${main.recovery} between` : undefined, blocks,
		}, ...finish, ...after]
	}

	// Something recorded without a plan has its real chart; bars here would say nothing.
	if (w.isCompleted === 1 && !w.notes) return null
	const km = w.distance || 0
	if (!km) {
		if (!w.duration) return null
		const n = Math.max(1, Math.round(w.duration / 10))
		return [...before, {
			key: 'steady', label: `${w.duration} min`,
			blocks: Array.from({ length: n }, () => ({ kind: 'easy' as const, size: w.duration! / n, effort: EFFORT[zone ?? 'easy'], title: `${w.duration} min` })),
		}, ...finish, ...after]
	}

	if (/^race\b/i.test(w.notes || '') || /🏁|time trial|checkpoint/i.test(w.name)) {
		const rest = amountKm(plan.warmup) + amountKm(plan.cooldown)
		if (rest && rest < km) {
			return [...before, { key: 'race', label: `${tidy(km - rest)} km race`, blocks: stretch(km - rest, work, 100, 'work') }, ...after]
		}
		// "5k time trial" of 10 km: what is left over is the warm-up and cool-down, in no stated split.
		const race = Number(w.name.match(/(\d+(?:\.\d+)?)\s*k(?:m)?\b/i)?.[1] ?? km)
		const trial = { key: 'race', label: `${tidy(Math.min(race, km))} km race`, blocks: stretch(Math.min(race, km), work, 100, 'work') }
		if (race >= km) return [trial]
		const half = (key: string, label: string): SessionPart => ({
			key, label, blocks: [{ kind: 'easy', size: ((km - race) / 2 * easy) / 60, effort: 34, title: label }],
		})
		return [half('warmup', 'Warm up'), trial, half('cooldown', 'Cool down')]
	}

	const fast = (w.notes || '').match(/\blast (\d+(?:\.\d+)?) km at (\d:\d\d)/i)
	if (fast && Number(fast[1]) < km) {
		const last = Number(fast[1]), [min, sec] = fast[2].split(':').map(Number)
		return [...before,
			{ key: 'steady', label: `${tidy(km - last)} km easy`, blocks: stretch(km - last, easy, EFFORT.easy, 'easy') },
			{ key: 'fast', label: `${last} km at ${fast[2]}/km`, blocks: stretch(last, min * 60 + sec, EFFORT.marathon, 'work', km - last) },
			...after]
	}

	const hard = zone !== null && zone !== 'easy' && zone !== 'recovery'
	const saysEasy = zone === 'easy' || zone === 'recovery' || /\b(easy|long)\b/i.test(w.name)
	return [...before, {
		key: 'steady', label: `${tidy(km)} km${saysEasy ? ' easy' : ''}`,
		blocks: stretch(km, hard ? work : easy, EFFORT[zone ?? 'easy'], hard ? 'work' : 'easy'),
	}, ...finish, ...after]
}

/** "6 × 20 s strides" as six quick bars with room between them. */
function strides(text: string | null): SessionPart[] {
	const m = text?.match(/^(\d+)\s*[x×]\s*(\d+\s*s\w*)(?:.*?(strides))?/i)
	if (!m || Number(m[1]) > 20) return []
	const n = Number(m[1])
	return [{
		key: 'finish', label: `${n} × ${m[2]} ${m[3] ?? 'fast'}`,
		blocks: Array.from({ length: n * 2 }, (_, i): SessionBlock => i % 2
			? { kind: 'stride', size: STRIDE_MIN, effort: 92, title: `Stride ${(i + 1) / 2} of ${n}` }
			: { kind: 'jog', size: STRIDE_MIN * 2, effort: 22, title: 'Easy between strides' }),
	}]
}

/** One bar per set, a group per exercise. Fewer reps means a heavier set, so a taller bar. */
export function gymGraph(list: SessionExercise[]): SessionPart[] {
	return list.map((e, i) => {
		const reps = e.reps.match(/\d+/g)?.map(Number) ?? []
		const mid = reps.length ? (reps[0] + reps[reps.length - 1]) / 2 : 10
		return {
			key: `${i}-${e.name}`, label: e.name,
			blocks: Array.from({ length: e.log?.length || e.sets }, (_, s): SessionBlock => {
				const did = e.log?.[s]
				return {
					kind: 'work', size: 1, effort: Math.round(Math.min(100, Math.max(24, 128 - (did?.reps ?? mid) * 6))),
					title: `${e.name}, set ${s + 1}: ${did ? `${did.kg} kg × ${did.reps}` : `${e.reps} reps`}`,
				}
			}),
		}
	})
}
