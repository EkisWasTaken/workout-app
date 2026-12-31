<template>
	<div class="detail-view">
		<div class="detail-inner page page--narrow">

			<!-- Header -->
			<header class="detail-header">
				<button class="page-back" @click="handleBack">
					<n-icon :component="ArrowBackOutline" /> Back
				</button>
			</header>

			<!-- A skeleton in the shape of the page, rather than a spinner in the
			     middle of an empty screen: the card heights are already right, so
			     nothing jumps when the real numbers land. -->
			<div v-if="loading" class="detail-skeleton">
				<Skeleton width="240px" height="30px" />
				<Skeleton width="160px" height="13px" :delay="60" />
				<Skeleton height="300px" radius="var(--radius)" :delay="120" />
				<div class="sk-row">
					<Skeleton height="78px" radius="var(--radius)" :delay="180" />
					<Skeleton height="78px" radius="var(--radius)" :delay="220" />
					<Skeleton height="78px" radius="var(--radius)" :delay="260" />
				</div>
				<div class="sk-row">
					<Skeleton height="62px" radius="var(--radius)" :delay="300" />
					<Skeleton height="62px" radius="var(--radius)" :delay="340" />
				</div>
			</div>

			<template v-else-if="workout">

				<!-- What it was, in its sport's colour. -->
				<header class="hero" :style="{ background: sportCol }">
					<h1>{{ workout.name }}</h1>
					<p>{{ SPORT_LABELS[sport] }}, {{ formatDate(workout.date) }}</p>
					<dl v-if="heroStats.length">
						<div v-for="h in heroStats" :key="h.label"><dt>{{ h.label }}</dt><dd>{{ h.value }}<small>{{ h.unit }}</small></dd></div>
					</dl>
				</header>

				<!-- Plan -->
				<section v-if="workout.notes || !workout.isCompleted" class="card wd">
					<h2>{{ workout.isCompleted ? 'Notes' : 'The plan' }}</h2>
					<SessionPlan :workout="workout" :gym="sport === 'gym'" :style="{ '--tag-color': sportCol }" :pace="planPace?.value" />
				</section>

				<section v-if="splitColumns.length" class="card wd">
					<h2>Every kilometre</h2>
					<SplitColumns :splits="splitColumns" :color="sportCol" :unit="isBike ? 'km/h' : '/km'" :average="averageSpeed" />
				</section>

				<section v-if="hasStreamChart" class="card wd">
					<div class="wd-top">
						<h2>From start to finish</h2>
						<label v-if="stravaActivity?.streams?.cadence"><input v-model="showCadence" type="checkbox" />Cadence</label>
					</div>
					<StreamTracks :time="stravaActivity.streams.time" :tracks="streamTracks" />
					<p v-if="hrCoverageNote" class="wd-note">{{ hrCoverageNote }}</p>
				</section>

				<div class="board wd-board">
					<section v-if="zoneTimes" class="card wd">
						<h2>How hard it was</h2>
						<p class="wd-note">{{ hardLine }}</p>
						<ol class="zones">
							<li v-for="z in zoneSegments" :key="z.name"><span>{{ z.name }}</span><div><i :style="{ width: `${(z.pct / topZone) * 100}%`, background: z.color }" /></div><b>{{ z.mins }}<small>min</small></b></li>
						</ol>
					</section>

					<section v-if="facts.length" class="card wd">
						<h2>The numbers</h2>
						<dl class="facts"><div v-for="f in facts" :key="f.label" :title="f.why"><dt>{{ f.label }}</dt><dd>{{ f.value }}<small>{{ f.unit }}</small></dd></div></dl>
					</section>

					<section v-if="bestEfforts.length" class="card wd">
						<h2>Best efforts</h2>
						<ul class="efforts">
							<li v-for="be in bestEfforts" :key="be.name" :class="{ pr: prNames.has(be.name) }"><span>{{ be.name }}<em v-if="prNames.has(be.name)">Your fastest ever</em></span><small>{{ effortPace(be) }}</small><b>{{ fmtSecs(be.elapsed_time) }}</b></li>
						</ul>
					</section>

					<section v-if="routePolyline" class="card wd wd-map"><RouteMap :polyline="routePolyline" :color="sportCol" /></section>
				</div>

				<section v-if="sport === 'gym'" class="card wd">
					<div class="wd-top">
						<h2>Exercises</h2>
						<router-link class="action-button" :to="{ path: '/schedule', query: { open: 'log', id: workout.id } }">Log sets</router-link>
					</div>
					<GymExerciseList :workout="workout" :history="history" />
				</section>

			</template>

			<div v-else class="empty-state">
				This workout doesn't exist any more. It may have been deleted.
				<router-link to="/schedule" class="empty-link">Back to schedule</router-link>
			</div>

		</div>
	</div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NIcon } from 'naive-ui'
import { ArrowBackOutline } from '@vicons/ionicons5'
import { format, parseISO } from 'date-fns'
import { db } from '@/db'
import { activityApi } from '@/activities'
import { cssColor, getSportColor, RPE_WORDS, SPORT_LABELS } from '@/utils/workouts'
import { buildActivityIndex, effectiveWorkoutType, resolveActivity, toActivityId } from '@/utils/workoutSport'
import RouteMap from '@/components/RouteMap.vue'
import GymExerciseList from '@/components/gym/GymExerciseList.vue'
import SessionPlan from '@/components/SessionPlan.vue'
import { sessionPace } from '@/utils/paceAdvice'
import { currentVdot, hydrateFitness } from '@/fitness'
import Skeleton from '@/components/Skeleton.vue'
import SplitColumns, { type Split } from '@/components/charts/SplitColumns.vue'
import StreamTracks, { type StreamTrack } from '@/components/charts/StreamTracks.vue'
import { settings, targetForDate, easyHrCap } from '@/settings'
import { PULSE_ZONES, getHRSettings, timeInZones, relativeEffort, fmtSecs, gradeAdjustedPace, estimateVO2max, estimateBikePower, repairedHrStream, activityAvgHR, activityMaxHR, splitHeartrates } from '@/utils/analysis'
import { summariseHeartrate } from '@/utils/hrStream'
import type { Workout, BestEffort } from '../types'

const route = useRoute()
const router = useRouter()
const workout = ref<Workout | null>(null)
/** Same pace the schedule shows for this session, so the main set carries it. */
const planPace = computed(() => workout.value && sessionPace(workout.value, {
	currentVdot: currentVdot.value,
	easyHrCap: easyHrCap.value,
	goalFor: (date: string) => {
		const t = targetForDate(date)
		return t ? { vdot: t.neededVdot, distanceM: t.distanceM, name: t.name, terrain: t.terrainFactor } : null
	},
}))
/** Every session, so a planned gym day can show what you lifted last time. */
const history = ref<Workout[]>([])
db.getWorkouts().then(w => { history.value = w }).catch(() => { /* "last time" is optional */ })
const stravaActivity = ref<any>(null)
const loading = ref(true)
const allActivities = ref<any[]>([])
const latestWeightKg = ref<number | null>(null)

/**
 * The sport as recorded, not as typed. Home already believes the recording over
 * the hand-entered type, so this page must too — otherwise a run typed "Bike"
 * showed km/h here and a pace on Home.
 */
const sport = computed(() => {
	if (!workout.value) return 'other'
	return effectiveWorkoutType(workout.value, buildActivityIndex(stravaActivity.value ? [stravaActivity.value] : []))
})
const isBike = computed(() => sport.value === 'bike')
const isRun = computed(() => sport.value === 'running')

const handleBack = () => router.go(-1)
const formatDate = (d: string) => format(parseISO(d), 'EEEE d MMMM yyyy')

const sportCol = computed(() => workout.value ? getSportColor(sport.value) : cssColor('--color-other-primary', '#94a3b8'))

const routePolyline = computed(() => stravaActivity.value?.map?.polyline || null)


/** A speed in m/s the way this sport says it, without the unit. */
const speedText = (v: number) => (isBike.value ? (v * 3.6).toFixed(1) : fmtSecs(Math.round(1000 / v)))
const averageSpeed = computed(() => {
	const a = stravaActivity.value
	return a?.moving_time && a.distance ? speedText(a.distance / a.moving_time) : ''
})

// ─── Premium analysis (imported activities carry raw streams) ────────────────
/**
 * Max HR from *every* recording, not just this one. Reading it from this
 * activity alone meant an easy run's own peak became "max", so its zones,
 * effort score and VO₂ were all computed against the wrong ceiling — and
 * disagreed with the same run's numbers on Home.
 */
const hrSettings = computed(() => {
	const a = stravaActivity.value
	return getHRSettings(allActivities.value.length ? allActivities.value : a ? [a] : [])
})

const effortScore = computed(() => {
	const a = stravaActivity.value
	if (!a || !hrSettings.value.maxHR) return null
	return relativeEffort(a, hrSettings.value.maxHR, hrSettings.value.restHR, settings.sex)
})

/**
 * This run's HR stream with dropouts and spikes removed and sparse sampling
 * bridged. Every HR number on this page reads it, so the chart, the average and
 * the zone bar are all describing the same beats.
 */
const hrStream = computed(() => repairedHrStream(stravaActivity.value))
const hrSummary = computed(() => {
	const s = hrStream.value
	return s ? summariseHeartrate(s.time, s.heartrate) : null
})
const avgHr = computed(() => (stravaActivity.value ? activityAvgHR(stravaActivity.value) : null))
const maxHr = computed(() => (stravaActivity.value ? activityMaxHR(stravaActivity.value) : null))

/** Say so when the monitor genuinely dropped out, rather than quietly drawing over it. */
const hrCoverageNote = computed(() => {
	const s = hrSummary.value
	if (!s || s.coverage >= 0.95) return null
	return `The monitor recorded a heart rate for ${Math.round(s.coverage * 100)}% of this session. The gaps are breaks in the recording, not in the effort.`
})

const zoneTimes = computed(() => {
	const a = stravaActivity.value
	// Only meaningful with real streams; avg-HR-only puts 100% in one zone
	if (!hrStream.value || !hrSettings.value.maxHR) return null
	return timeInZones(a, hrSettings.value.maxHR, hrSettings.value.restHR)
})

const zoneSegments = computed(() => {
	const times = zoneTimes.value
	if (!times) return []
	const total = times.reduce((s, t) => s + t, 0)
	if (!total) return []
	return PULSE_ZONES.map((z, i) => ({
		name: z.name,
		color: z.color,
		pct: Math.round((times[i] / total) * 100),
		mins: Math.round(times[i] / 60),
	}))
})

// Grade Adjusted Pace (runs only — Minetti terrain correction)
const gapResult = computed(() => {
	if (!isRun.value || !stravaActivity.value) return null
	return gradeAdjustedPace(stravaActivity.value)
})
const gapPace = computed(() => {
	const g = gapResult.value
	if (!g) return null
	const secs = 1000 / g.speed
	// Hide when it matches raw pace within a second — flat route, no signal
	const raw = stravaActivity.value.average_speed ? 1000 / stravaActivity.value.average_speed : null
	if (raw !== null && Math.abs(secs - raw) < 1) return null
	return `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`
})

/** Per-split HR from the repaired stream, falling back to what the file stored. */
const splitHrs = computed<(number | null)[]>(() => {
	const splits = stravaActivity.value?.splits_metric ?? []
	if (!splits.length) return []
	const derived = splitHeartrates(stravaActivity.value, splits.length)
	return splits.map((sp: any, i: number) =>
		derived[i] ?? (sp.average_heartrate ? Math.round(sp.average_heartrate) : null))
})
const splitColumns = computed<Split[]>(() => (stravaActivity.value?.splits_metric ?? []).filter((sp: any) => sp.average_speed > 0).map((sp: any) => {
	const i = stravaActivity.value.splits_metric.indexOf(sp), flat = gapResult.value?.perKm[i], up = Math.round(sp.elevation_difference ?? 0)
	return {
		km: sp.split, speed: sp.average_speed, value: speedText(sp.average_speed),
		note: [
			splitHrs.value[i] ? `heart rate ${splitHrs.value[i]}` : '', up ? `${Math.abs(up)} m ${up > 0 ? 'up' : 'down'}` : '',
			flat && speedText(flat) !== speedText(sp.average_speed) ? `worth ${speedText(flat)} on the flat` : '',
		].filter(Boolean).join(', '),
	}
}))

const avgCadence = computed(() => {
	const c = stravaActivity.value?.average_cadence
	return c ? Math.round(c) : null
})

const vo2maxEstimate = computed(() => {
	if (!isRun.value || !stravaActivity.value || !hrSettings.value.maxHR) return null
	return estimateVO2max(stravaActivity.value, hrSettings.value.maxHR, hrSettings.value.restHR)
})

const estPower = computed(() => {
	if (!isBike.value || !stravaActivity.value || !latestWeightKg.value) return null
	return estimateBikePower(stravaActivity.value, latestWeightKg.value)
})

// All-time PRs: which of this activity's best efforts beat every other run
const prNames = computed<Set<string>>(() => {
	const out = new Set<string>()
	const mine: BestEffort[] = stravaActivity.value?.best_efforts || []
	if (!mine.length || !allActivities.value.length) return out
	const myId = stravaActivity.value.id
	for (const be of mine) {
		let isBest = true
		for (const a of allActivities.value) {
			if (a.id === myId) continue
			const other = a.best_efforts?.find((b: any) => b.name === be.name)
			if (other && other.elapsed_time < be.elapsed_time) { isBest = false; break }
		}
		if (isBest) out.add(be.name)
	}
	return out
})

const bestEfforts = computed<BestEffort[]>(() => stravaActivity.value?.best_efforts || [])
const effortPace = (be: BestEffort) => {
	const p = be.elapsed_time / (be.distance / 1000)
	return `${Math.floor(p / 60)}:${String(Math.floor(p % 60)).padStart(2, '0')} /km`
}

const hasStreamChart = computed(() => {
	const st = stravaActivity.value?.streams
	return !!(st?.time?.length && (st.heartrate || st.velocity))
})

/** Mean over a trailing time window, so second-by-second GPS jitter doesn't hide the shape. */
function smoothByTime(time: number[], values: (number | null)[], windowSecs: number): (number | null)[] {
	const out: (number | null)[] = []
	let lo = 0, sum = 0, n = 0
	for (let i = 0; i < values.length; i++) {
		const v = values[i]
		if (v !== null && v !== undefined) { sum += v; n++ }
		while (time[i] - time[lo] > windowSecs) {
			const old = values[lo]
			if (old !== null && old !== undefined) { sum -= old; n-- }
			lo++
		}
		out.push(n && v !== null && v !== undefined ? sum / n : null)
	}
	return out
}

const showCadence = ref(false)

const streamTracks = computed<StreamTrack[]>(() => {
	const st = stravaActivity.value?.streams
	if (!st?.time?.length) return []
	const tracks: StreamTrack[] = []
	const avg = (xs: (number | null)[]) => {
		const v = xs.filter((x): x is number => x !== null && Number.isFinite(x))
		return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null
	}
	if (st.velocity) {
		// Stopped samples are gaps, not a pace of 40 min/km.
		const moving = st.velocity.map((v: number | null) => (v === null || v < 0.5 ? null : v))
		const smooth = smoothByTime(st.time, moving, 30)
		if (isBike.value) {
			const kmh = smooth.map(v => (v === null ? null : v * 3.6))
			const a = avg(kmh)
			tracks.push({ key: 'speed', label: 'Speed', unit: 'km/h', color: sportCol.value, values: kmh, format: v => v.toFixed(1), summary: a ? a.toFixed(1) : '', note: 'on average' })
		} else {
			const pace = smooth.map(v => (v === null ? null : 1000 / v))
			const avgSpeed = stravaActivity.value.average_speed
			tracks.push({
				key: 'pace', label: 'Pace', unit: '/km', color: sportCol.value, values: pace, reverse: true,
				format: v => fmtSecs(Math.round(v)),
				summary: avgSpeed ? fmtSecs(Math.round(1000 / avgSpeed)) : '', note: 'on average',
			})
		}
	}
	const hr = hrStream.value?.heartrate
	if (hr) {
		const s = hrSummary.value
		tracks.push({
			key: 'hr', label: 'Heart rate', unit: 'bpm',
			color: cssColor('--color-heartrate', '#fb7185'),
			values: hr, connectGaps: true,
			format: v => String(Math.round(v)),
			summary: s ? String(Math.round(s.avg)) : '', note: s ? `on average, ${Math.round(s.max)} at most` : undefined,
		})
	}
	// Elevation, but only when there's something to see — a flat loop would add
	// a strip of noise magnified by the trimmed y-domain.
	if (st.altitude) {
		const alt = st.altitude.filter((v: number | null): v is number => v !== null && Number.isFinite(v))
		if (alt.length > 10 && Math.max(...alt) - Math.min(...alt) >= 10) {
			const gain = stravaActivity.value?.total_elevation_gain
			tracks.push({
				key: 'alt', label: 'Elevation', unit: 'm', color: cssColor('--color-elevation', '#8ba1c0'),
				values: st.altitude, format: v => String(Math.round(v)),
				summary: String(Math.round(gain || Math.max(...alt) - Math.min(...alt))), note: gain ? 'climbed' : 'from lowest to highest',
			})
		}
	}
	if (st.cadence && showCadence.value) {
		const cad = st.cadence.map((c: number | null) => (c === null || c <= 0 ? null : c))
		const a = avg(cad)
		tracks.push({ key: 'cad', label: 'Cadence', unit: isBike.value ? 'rpm' : 'spm', color: cssColor('--color-cadence', '#c4b5fd'), values: smoothByTime(st.time, cad, 15), format: v => String(Math.round(v)), summary: a ? String(Math.round(a)) : '', note: 'on average' })
	}
	return tracks
})

// ─── what the page says first ────────────────────────────────────────────────
interface Fact { label: string; value: string; unit: string; why?: string }
const heroStats = computed<Fact[]>(() => {
	const a = stravaActivity.value, w = workout.value
	if (a) {
		return [
			...(a.distance ? [{ label: 'Distance', value: (a.distance / 1000).toFixed(2), unit: 'km' }] : []),
			{ label: 'Time', value: fmtSecs(Math.round(a.moving_time)), unit: '' },
			...(averageSpeed.value ? [{ label: isBike.value ? 'Speed' : 'Pace', value: averageSpeed.value, unit: isBike.value ? 'km/h' : '/km' }] : []),
		]
	}
	if (!w) return []
	const minutes = w.actualDuration || w.duration
	return [
		...(w.distance ? [{ label: 'Distance', value: String(w.distance), unit: 'km' }] : []),
		...(minutes ? [{ label: 'Time', value: String(minutes), unit: 'min' }] : []),
		...(w.totalWeightLifted ? [{ label: 'Lifted', value: (w.totalWeightLifted / 1000).toFixed(1), unit: 't' }] : []),
		...(w.rpe ? [{ label: 'Felt', value: RPE_WORDS[w.rpe], unit: '' }] : []),
	]
})

const facts = computed<Fact[]>(() => {
	const a = stravaActivity.value
	if (!a) return []
	return [
		{ label: 'Training load', value: effortScore.value ? String(effortScore.value) : '', unit: '', why: 'How long times how hard, from your heart rate' },
		{ label: 'Heart rate', value: avgHr.value ? String(avgHr.value) : '', unit: maxHr.value ? `bpm, ${maxHr.value} at most` : 'bpm' },
		{ label: 'Pace on the flat', value: gapPace.value ?? '', unit: '/km', why: 'What this pace would have been without the hills' },
		{ label: 'Climbed', value: a.total_elevation_gain ? String(Math.round(a.total_elevation_gain)) : '', unit: 'm' },
		{ label: 'Cadence', value: avgCadence.value ? String(avgCadence.value) : '', unit: isBike.value ? 'rpm' : 'steps a minute' },
		{ label: 'Power, estimated', value: estPower.value ? String(estPower.value) : '', unit: 'W' },
		{ label: 'Burned', value: a.calories ? String(Math.round(a.calories)) : '', unit: 'kcal' },
		{ label: 'VO₂ max, estimated', value: vo2maxEstimate.value ? String(vo2maxEstimate.value) : '', unit: '', why: 'A single run is a rough read' },
	].filter(f => f.value)
})

const topZone = computed(() => Math.max(1, ...zoneSegments.value.map(z => z.pct)))
const hardLine = computed(() => {
	const z = zoneSegments.value, easy = (z[0]?.pct ?? 0) + (z[1]?.pct ?? 0)
	return `${easy}% easy, ${100 - easy}% harder than that.`
})

onMounted(async () => {
	void hydrateFitness()
	try {
		const id = parseInt(route.params.id as string)
		if (!isNaN(id)) {
			workout.value = await db.getWorkoutById(id)
			const linkedId = toActivityId(workout.value?.stravaActivityId)
			if (linkedId !== null) {
				try {
					stravaActivity.value = await activityApi.getActivityById(linkedId)
				} catch {}
			}
			// Older workouts carry dead ids from before file import; Home matches
			// those to a recording on the same day, so this page does the same.
			if (workout.value && !stravaActivity.value) {
				const acts = await activityApi.getAllActivities().catch(() => [])
				allActivities.value = acts
				stravaActivity.value = resolveActivity(workout.value, buildActivityIndex(acts))
			}
		}
	} finally {
		loading.value = false
	}
	// Background loads: all activities for PR badges, latest weight for power
	if (stravaActivity.value && !allActivities.value.length) {
		activityApi.getAllActivities()
			.then(acts => { allActivities.value = acts })
			.catch(() => {})
	}
	if (stravaActivity.value && isBike.value) {
		db.getDailyWeights()
			.then(ws => {
				const latest = [...ws].sort((a, b) => b.date.localeCompare(a.date))[0]
				if (latest) latestWeightKg.value = latest.weight
			})
			.catch(() => {})
	}
})

</script>

<style scoped>
.detail-view { width: 100%; min-height: 100%; }
.detail-inner { display: flex; flex-direction: column; gap: 18px; }

.hero { padding: 30px 32px; border-radius: 28px; color: var(--background-color); }
.hero h1 { margin: 0; color: inherit; font-size: clamp(2rem, 6vw, 3.4rem); font-weight: 800; font-stretch: 114%; letter-spacing: -0.05em; line-height: 1; overflow-wrap: anywhere; }
.hero p { margin: 10px 0 0; font-weight: 600; }
.hero dl { display: flex; flex-wrap: wrap; gap: 12px 44px; margin: 28px 0 0; }
.hero dt { font-size: 0.92rem; font-weight: 600; }
.hero dd { margin: 0; font-size: clamp(2.2rem, 7vw, 3.6rem); font-weight: 800; font-stretch: 112%; letter-spacing: -0.055em; line-height: 1.05; font-variant-numeric: tabular-nums; }
.hero small { margin-left: 0.15em; font-size: 0.4em; font-weight: 650; font-stretch: 100%; letter-spacing: 0; }

.wd { padding: 26px 28px; min-width: 0; }
@media (max-width: 640px) { .wd { padding: 20px 18px; } .hero { padding: 24px 20px; border-radius: 24px; } .hero dl { gap: 10px 22px; } .hero dd { font-size: 1.85rem; } }
.wd h2 { margin: 0 0 16px; font-size: 1.3rem; font-weight: 800; font-stretch: 108%; letter-spacing: -0.03em; }
.wd-top { display: flex; justify-content: space-between; align-items: baseline; gap: 14px; }
.wd-top label { display: inline-flex; align-items: center; gap: 9px; min-height: 32px; font-weight: 600; cursor: pointer; }
.wd-top input { width: 19px; height: 19px; accent-color: var(--primary-color); }
.wd-note { margin: -10px 0 16px; line-height: 1.5; color: var(--text-secondary); }
.st + .wd-note { margin: 16px 0 0; }
.wd-board { grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); }
.wd-board:empty { display: none; }
.wd-map { padding: 0; overflow: hidden; }

.zones, .efforts { list-style: none; margin: 0; padding: 0; }
.zones { display: grid; gap: 8px; }
.zones li { display: grid; grid-template-columns: 92px minmax(0, 1fr) 66px; align-items: center; gap: 12px; }
.zones span { font-weight: 600; font-size: 0.92rem; }
.zones i { display: block; min-width: 3px; height: 30px; border-radius: 8px; }
.zones b { text-align: right; font-size: 1.2rem; font-weight: 750; letter-spacing: -0.03em; }
.wd small { margin-left: 4px; font-size: 0.86rem; font-weight: 500; letter-spacing: 0; color: var(--text-secondary); }
.facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px 20px; margin: 0; }
.facts dt { font-size: 0.92rem; color: var(--text-secondary); }
.facts dd { margin: 0; font-size: 1.9rem; font-weight: 800; font-stretch: 110%; letter-spacing: -0.045em; line-height: 1.15; font-variant-numeric: tabular-nums; }
.facts small { display: inline-block; }
.efforts li { display: grid; grid-template-columns: minmax(0, 1fr) auto 92px; align-items: baseline; gap: 12px; padding: 9px 0; }
.efforts li + li { border-top: 1px solid var(--border-color); }
.efforts span { font-weight: 650; }
.efforts em { display: block; font-style: normal; font-size: 0.86rem; color: var(--pr-gold); }
.efforts b { text-align: right; font-size: 1.35rem; font-weight: 800; letter-spacing: -0.035em; font-variant-numeric: tabular-nums; }

/* States */
.detail-skeleton { display: flex; flex-direction: column; gap: 12px; }
.detail-skeleton > :first-child { margin-bottom: 2px; }
.sk-row { display: flex; gap: 12px; }
.sk-row > * { flex: 1; }
.empty-state { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 80px 0; text-align: center; color: var(--text-secondary); }
.empty-link { color: var(--primary-color); font-weight: 650; }
</style>
