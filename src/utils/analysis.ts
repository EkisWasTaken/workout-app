import { addDays, format, parseISO, startOfDay } from 'date-fns'
import type { ActivityStreams } from '@/types'
import type { Sex } from './energy'
import { cleanHeartrate, summariseHeartrate, HR_MAX, HR_MIN } from './hrStream'

/**
 * Heart-rate analytics shared by the overview and workout detail pages.
 * When an activity has raw HR streams (file imports), time-in-zone and
 * Relative Effort are computed sample-by-sample — the same way Strava's
 * premium analysis works. Activities with only an average HR fall back
 * to a whole-activity approximation.
 */

export const PULSE_ZONES = [
	{ name: 'Easy',      min: 0,    max: 0.60, color: 'color-mix(in srgb, var(--color-running-primary) 50%, var(--graph-soft))' },
	{ name: 'Aerobic',   min: 0.60, max: 0.70, color: 'var(--color-running-primary)' },
	{ name: 'Tempo',     min: 0.70, max: 0.80, color: 'color-mix(in srgb, var(--warning-color) 68%, var(--graph-soft))' },
	{ name: 'Threshold', min: 0.80, max: 0.90, color: 'var(--warning-color)' },
	{ name: 'VO₂max',   min: 0.90, max: 1.01, color: 'var(--color-heartrate)' },
]

export interface HRSettings { maxHR: number; restHR: number }

/**
 * The highest max HR you've genuinely reached, across every recording.
 *
 * Taking the plain maximum lets one sensor glitch rule everything: an optical
 * strap reading 228 bpm for two seconds would shift every zone, every training
 * load and every aerobic-pace number in the app. So a peak standing more than
 * 15 bpm clear of the next-highest recording is treated as an artefact. A single
 * hard race a few beats above your training still counts. With fewer than three
 * recordings there's nothing to judge against, so the maximum is taken as is.
 */
export const MAX_HR_OUTLIER_GAP = 15

export function observedMaxHR(activities: any[]): number {
	const peaks = activities
		.map((a: any) => activityMaxHR(a))
		.filter((v): v is number => v !== null && v > 100 && v <= HR_MAX)
		.sort((a, b) => b - a)
	if (!peaks.length) return 0
	let i = 0
	while (peaks.length - i >= 3 && peaks[i] - peaks[i + 1] > MAX_HR_OUTLIER_GAP) i++
	return peaks[i]
}

/** Max HR: profile override if set, else the confirmed observed peak. Rest HR from profile. */
export function getHRSettings(activities: any[]): HRSettings {
	const override = parseInt(localStorage.getItem('maxHR') || '0', 10)
	const observed = observedMaxHR(activities)
	return {
		maxHR: override > 100 ? override : observed,
		restHR: parseInt(localStorage.getItem('restingHR') || '60', 10),
	}
}

/** Karvonen zone bounds in absolute bpm. */
export function zoneAbsBpm(z: typeof PULSE_ZONES[number], maxHR: number, restHR: number) {
	const hrr = maxHR - restHR
	return { lo: restHR + hrr * z.min, hi: restHR + hrr * z.max }
}

const hrReserveFrac = (hr: number, maxHR: number, restHR: number) =>
	Math.max(0, Math.min(1, (hr - restHR) / Math.max(1, maxHR - restHR)))

/**
 * One activity's HR stream, dropouts and spikes removed and short sampling gaps
 * bridged — see `hrStream.ts` for why raw streams can't be read directly.
 *
 * Every zone bar and Relative Effort number in the app goes through here, so a
 * sparsely-logged run no longer loses the time between its HR samples: the zone
 * bar used to add up to a fraction of the run and the training load came out
 * proportionally low, purely because the watch wrote HR every five seconds.
 *
 * Repair is memoised per activity object. The stats pages recompute zones for
 * every run on every reactive tick, and re-walking a few hundred streams each
 * time was the slowest thing on the page.
 */
const hrCache = new WeakMap<object, { time: number[]; heartrate: (number | null)[] } | null>()

export function repairedHrStream(activity: any): { time: number[]; heartrate: (number | null)[] } | null {
	if (!activity || typeof activity !== 'object') return null
	if (hrCache.has(activity)) return hrCache.get(activity)!

	const streams: ActivityStreams | undefined = activity.streams
	let result: { time: number[]; heartrate: (number | null)[] } | null = null
	if (streams?.heartrate && streams.time?.length > 1) {
		const heartrate = cleanHeartrate(streams.time, streams.heartrate)
		if (heartrate.some(v => v !== null)) result = { time: streams.time, heartrate }
	}
	hrCache.set(activity, result)
	return result
}

/**
 * Average HR for one activity, from the repaired stream when there is one.
 *
 * The file's own `average_heartrate` is whatever the watch computed, dropouts
 * included — a run where the optical sensor read 0 for two minutes came out
 * several beats low, which then fed the pace-at-reference-HR trend and made a
 * sensor fault look like a fitness gain.
 */
export function activityAvgHR(activity: any): number | null {
	const s = repairedHrStream(activity)
	const summary = s ? summariseHeartrate(s.time, s.heartrate) : null
	if (summary) return Math.round(summary.avg)
	const declared = Number(activity?.average_heartrate)
	return Number.isFinite(declared) && declared >= HR_MIN && declared <= HR_MAX ? Math.round(declared) : null
}

/** Highest repaired beat in one activity — ignores the session's own spike. */
export function activityMaxHR(activity: any): number | null {
	const s = repairedHrStream(activity)
	if (s) {
		let max = 0
		for (const v of s.heartrate) if (v !== null && v > max) max = v
		if (max >= HR_MIN) return Math.round(max)
	}
	const declared = Number(activity?.max_heartrate)
	return Number.isFinite(declared) && declared >= HR_MIN && declared <= HR_MAX ? declared : null
}

/**
 * Seconds spent in each zone. Uses the HR stream when available,
 * otherwise attributes all moving time to the zone of the average HR.
 */
export function timeInZones(activity: any, maxHR: number, restHR: number): number[] | null {
	const zones = new Array(PULSE_ZONES.length).fill(0)
	const hrStream = repairedHrStream(activity)

	if (hrStream) {
		const { time, heartrate } = hrStream
		for (let i = 1; i < time.length; i++) {
			const hr = heartrate[i]
			if (hr === null) continue
			const dt = time[i] - time[i - 1]
			if (dt <= 0 || dt > 60) continue
			const frac = hrReserveFrac(hr, maxHR, restHR)
			const zi = PULSE_ZONES.findIndex(z => frac >= z.min && frac < z.max)
			if (zi >= 0) zones[zi] += dt
		}
		return zones.some(v => v > 0) ? zones : null
	}

	const avgHR = activityAvgHR(activity)
	if (avgHR && activity.moving_time) {
		const frac = hrReserveFrac(avgHR, maxHR, restHR)
		const zi = PULSE_ZONES.findIndex(z => frac >= z.min && frac < z.max)
		if (zi >= 0) zones[zi] = activity.moving_time
		return zones
	}
	return null
}

/**
 * Banister's weighting constants. Blood lactate climbs differently with heart
 * rate in men and women, so the published model has a pair for each; with no
 * sex on the profile we use the male pair, which is what the model defaults to.
 */
const TRIMP_COEFF: Record<Sex, { a: number; b: number }> = {
	male: { a: 0.64, b: 1.92 },
	female: { a: 0.86, b: 1.67 },
}

/**
 * Relative Effort — Banister TRIMP. Stream-based when possible so hard
 * intervals count more than the same time at the session's average HR.
 */
export function relativeEffort(activity: any, maxHR: number, restHR: number, sex: Sex | null = null): number | null {
	const { a, b } = TRIMP_COEFF[sex ?? 'male']
	const trimp = (minutes: number, hr: number) => {
		const r = hrReserveFrac(hr, maxHR, restHR)
		return minutes * r * a * Math.exp(b * r)
	}

	const hrStream = repairedHrStream(activity)
	if (hrStream) {
		let sum = 0
		const { time, heartrate } = hrStream
		for (let i = 1; i < time.length; i++) {
			const hr = heartrate[i]
			if (hr === null) continue
			const dt = time[i] - time[i - 1]
			if (dt <= 0 || dt > 60) continue
			sum += trimp(dt / 60, hr)
		}
		return sum > 0 ? Math.round(sum) : null
	}

	const avgHR = activityAvgHR(activity)
	if (avgHR && activity.moving_time) {
		return Math.round(trimp(activity.moving_time / 60, avgHR))
	}
	return null
}

/**
 * Average HR for each kilometre split, recomputed from the repaired stream.
 *
 * The stored `splits_metric[].average_heartrate` was averaged over raw samples
 * at import time, so a dropout inside one kilometre showed up as a split 20 bpm
 * below its neighbours — the "heart rate jumps around mid-run" effect, in the
 * splits table rather than the chart. Index i is split i+1; `null` where that
 * kilometre has no usable beat.
 */
export function splitHeartrates(activity: any, splitCount: number): (number | null)[] {
	const out: (number | null)[] = new Array(splitCount).fill(null)
	const s = repairedHrStream(activity)
	const dist: (number | null)[] | undefined = activity?.streams?.distance
	if (!s || !dist) return out

	const sums = new Array(splitCount).fill(0)
	const secs = new Array(splitCount).fill(0)
	for (let i = 1; i < s.time.length; i++) {
		const hr = s.heartrate[i]
		const d = dist[i]
		if (hr === null || d === null || d === undefined) continue
		const dt = s.time[i] - s.time[i - 1]
		if (dt <= 0 || dt > 60) continue
		const k = Math.min(Math.floor(d / 1000), splitCount - 1)
		if (k < 0) continue
		sums[k] += hr * dt
		secs[k] += dt
	}
	for (let k = 0; k < splitCount; k++) {
		if (secs[k] > 10) out[k] = Math.round(sums[k] / secs[k])
	}
	return out
}

export interface FitnessPoint {
	date: string      // yyyy-MM-dd
	fitness: number   // CTL — 42-day exponentially weighted load
	fatigue: number   // ATL — 7-day exponentially weighted load
	form: number      // TSB — fitness minus fatigue
}

/**
 * Fitness & Freshness (CTL/ATL/TSB, the model behind Strava's premium
 * chart). `efforts` maps yyyy-MM-dd to total Relative Effort that day.
 *
 * `today` is injectable so callers can be tested against a fixed clock.
 */
export function fitnessSeries(
	efforts: Record<string, number>,
	days: number,
	today = new Date(),
): FitnessPoint[] {
	const dates = Object.keys(efforts).sort()
	if (!dates.length) return []

	// Walk local calendar days. The old loop mixed local `setDate` with UTC
	// `toISOString` keys, which only lined up by accident of the time zone.
	const out: FitnessPoint[] = []
	let ctl = 0, atl = 0
	const last = startOfDay(today)
	const cutoff = addDays(last, -days)

	for (let d = parseISO(dates[0]); d <= last; d = addDays(d, 1)) {
		const key = format(d, 'yyyy-MM-dd')
		const load = efforts[key] || 0
		ctl += (load - ctl) / 42
		atl += (load - atl) / 7
		if (d >= cutoff) {
			out.push({
				date: key,
				fitness: Math.round(ctl * 10) / 10,
				fatigue: Math.round(atl * 10) / 10,
				form: Math.round((ctl - atl) * 10) / 10,
			})
		}
	}
	return out
}

// ─── Grade Adjusted Pace ──────────────────────────────────────────────────────

/**
 * Minetti et al. (2002) energy cost of running at gradient i (J/kg/m), relative
 * to flat ground. Right for calories, up and down.
 */
function minettiFactor(i: number): number {
	const g = Math.max(-0.30, Math.min(0.30, i))
	const cost = 155.4 * g ** 5 - 30.4 * g ** 4 - 43.3 * g ** 3 + 46.3 * g ** 2 + 19.5 * g + 3.6
	return Math.max(0.5, cost / 3.6)
}

/**
 * The same, for how fast you can go: the lab curve, except that a steep descent
 * never counts for more than 20% (real runners cannot turn all of it into speed).
 * Chosen against real recordings: letting climbs count fully and descents only
 * half read rolling loops, even net-downhill ones, as extra fitness.
 */
const MAX_DOWNHILL_BENEFIT = 0.2
const paceFactor = (i: number) => Math.max(1 - MAX_DOWNHILL_BENEFIT, minettiFactor(i))

/** Altitude noise must not swing a whole run's distance further than this. */
const MAX_HILL_CREDIT = 1.25

export interface GapResult {
	speed: number          // overall grade-adjusted speed, m/s
	perKm: (number | null)[] // grade-adjusted speed per km split, m/s
	/** Flat-equivalent distance ÷ distance run: above 1 means the hills slowed you. */
	factor: number
	/** The same ratio for energy spent, which falls further downhill. */
	energyFactor: number
}

interface GradeSegment { t0: number; t1: number; d1: number; dd: number; pace: number; energy: number }

/** Each moving stretch between two samples, with its gradient costs. Null without altitude. */
function gradeSegments(activity: any): GradeSegment[] | null {
	const s: ActivityStreams | undefined = activity?.streams
	if (!s?.altitude || !s.distance || !s.time || s.time.length < 10) return null

	const n = s.time.length
	// Smooth altitude with a ±2-sample window to tame barometric noise
	const alt: (number | null)[] = s.altitude.map((_, i) => {
		let sum = 0, cnt = 0
		for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) {
			const a = s.altitude![j]
			if (a !== null && a !== undefined) { sum += a; cnt++ }
		}
		return cnt ? sum / cnt : null
	})

	const out: GradeSegment[] = []
	for (let i = 1; i < n; i++) {
		const t0 = s.time[i - 1], t1 = s.time[i]
		const d0 = s.distance[i - 1], d1 = s.distance[i]
		if (t1 <= t0 || t1 - t0 > 60 || d0 === null || d1 === null || d0 === undefined || d1 === undefined) continue
		const dd = d1 - d0
		if (dd < 0.5) continue // paused
		const a0 = alt[i - 1], a1 = alt[i]
		const grade = a0 !== null && a1 !== null && dd > 1 ? (a1 - a0) / dd : 0
		out.push({ t0, t1, d1, dd, pace: paceFactor(grade), energy: minettiFactor(grade) })
	}
	return out
}

/**
 * Grade Adjusted Pace from the altitude + distance streams: each moving
 * sample's distance is scaled by the cost of its smoothed gradient.
 * Returns null when there is no altitude data.
 */
export function gradeAdjustedPace(activity: any): GapResult | null {
	const segments = gradeSegments(activity)
	if (!segments) return null

	let rawDist = 0, adjDist = 0, energyDist = 0, movTime = 0
	const kmAdj: number[] = [], kmTime: number[] = []
	for (const g of segments) {
		const dt = g.t1 - g.t0
		const adj = g.dd * g.pace
		rawDist += g.dd
		adjDist += adj
		energyDist += g.dd * g.energy
		movTime += dt
		const km = Math.min(Math.floor(g.d1 / 1000), 199)
		kmAdj[km] = (kmAdj[km] || 0) + adj
		kmTime[km] = (kmTime[km] || 0) + dt
	}
	if (movTime < 60 || adjDist <= 0) return null

	const splits = activity.splits_metric?.length || 0
	const perKm: (number | null)[] = []
	for (let k = 0; k < splits; k++) {
		perKm.push(kmTime[k] > 30 ? kmAdj[k] / kmTime[k] : null)
	}
	return {
		speed: adjDist / movTime,
		perKm,
		factor: Math.min(MAX_HILL_CREDIT, adjDist / rawDist),
		energyFactor: energyDist / rawDist,
	}
}

/**
 * Fastest time, in seconds, over any stretch worth `metres` of flat running:
 * the best effort inside a run with its hills taken into account. Null when the
 * run has no altitude or isn't that long.
 */
export function gradedEffortSecs(activity: any, metres: number): number | null {
	const segments = gradeSegments(activity)
	if (!segments?.length) return null
	let best = Infinity
	let adj = 0, raw = 0, from = 0
	for (let to = 0; to < segments.length; to++) {
		adj += segments[to].dd * segments[to].pace
		raw += segments[to].dd
		while (adj - segments[from].dd * segments[from].pace >= metres) {
			adj -= segments[from].dd * segments[from].pace
			raw -= segments[from].dd
			from++
		}
		// A window stretched further than that by gradient is altitude noise, not a hill.
		if (adj >= metres && raw * MAX_HILL_CREDIT >= metres) {
			best = Math.min(best, (segments[to].t1 - segments[from].t0) * (metres / adj))
		}
	}
	return Number.isFinite(best) ? Math.round(best) : null
}

// ─── VO₂ max estimate (per activity) ─────────────────────────────────────────

/**
 * Device-free VO₂ max estimate for one run.
 *
 * ACSM gives the oxygen cost of running above rest as 0.2 ml/kg per metre per
 * minute, and %VO₂ reserve tracks %HR reserve almost one-to-one (Swain &
 * Leutholtz, the basis of ACSM's Karvonen guidance). So:
 *
 *   VO₂max = 3.5 + 0.2 · speed(m/min) / %HRR
 *
 * This replaced a %HRmax version that divided the *whole* oxygen cost, resting
 * component included, by an intensity fraction — which inflated easy runs and
 * disagreed with the aerobic-pace number built on HR reserve. Both now use the
 * same model, so they can't tell different stories about the same run.
 */
export function estimateVO2max(activity: any, maxHR: number, restHR = 60): number | null {
	if (!maxHR || maxHR < 140) return null
	const avgHR = activityAvgHR(activity)
	if (!avgHR || !activity.moving_time || activity.moving_time < 600) return null
	const speed = gradeAdjustedPace(activity)?.speed ?? activity.average_speed
	if (!speed || speed < 1.4) return null

	const frac = (avgHR - restHR) / Math.max(1, maxHR - restHR)
	if (frac < 0.5 || frac > 0.95) return null // outside the range the model holds
	const val = Math.round((3.5 + (speed * 60 * 0.2) / frac) * 10) / 10
	return val >= 22 && val <= 85 ? val : null
}

// ─── Estimated cycling power ──────────────────────────────────────────────────

/**
 * Average estimated power for a ride, watts — Strava-style physics model:
 * rolling resistance + air drag + gravity, from the speed/altitude streams.
 * Downhill/coasting samples clamp to zero (you can't push negative watts).
 */
export function estimateBikePower(activity: any, riderKg: number): number | null {
	const s: ActivityStreams | undefined = activity.streams
	if (!s?.velocity || !s.time || s.time.length < 10 || !riderKg) return null

	const mass = riderKg + 9        // rider + road bike
	const g = 9.81, rho = 1.226
	const crr = 0.005, cda = 0.32   // road tyres, hoods position
	const n = s.time.length

	let joules = 0, movTime = 0
	for (let i = 1; i < n; i++) {
		const dt = s.time[i] - s.time[i - 1]
		const v = s.velocity[i]
		if (dt <= 0 || dt > 60 || v === null || v === undefined || v < 1) continue
		let grade = 0
		const a0 = s.altitude?.[i - 1], a1 = s.altitude?.[i]
		const d0 = s.distance?.[i - 1], d1 = s.distance?.[i]
		if (a0 != null && a1 != null && d0 != null && d1 != null && d1 - d0 > 1) {
			grade = Math.max(-0.25, Math.min(0.25, (a1 - a0) / (d1 - d0)))
		}
		const p = crr * mass * g * v + 0.5 * rho * cda * v ** 3 + mass * g * grade * v
		joules += Math.max(0, p) * dt
		movTime += dt
	}
	if (movTime < 120) return null
	return Math.round(joules / movTime)
}

export function fmtSecs(secs: number): string {
	// Round to whole seconds first; rounding the remainder alone yields ":60".
	const total = Math.round(secs)
	const h = Math.floor(total / 3600)
	const m = Math.floor((total % 3600) / 60)
	const s = total % 60
	return h > 0
		? `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
		: `${m}:${s.toString().padStart(2, '0')}`
}

