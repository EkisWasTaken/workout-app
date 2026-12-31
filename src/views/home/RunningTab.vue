<script setup lang="ts">
/**
 * Running progress.
 *
 * Ordered by how much each number tells you about whether you're improving,
 * which is close to the reverse of how the old page was ordered:
 *
 *   1. the metrics that move from ordinary training
 *   2. aerobic pace over time — every steady run, rescaled to one heart rate
 *   3. (fitness & form is cross-sport, so it lives on its own Fitness tab)
 *   4. volume and the ramp guardrail
 *   5. rolling bests — PBs found inside training runs, no race required
 *   6. heart-rate zones, when a monitor is worn
 *   7. race readiness (VDOT, goal tracker, projection) — folded away, because
 *      it only moves when you race and can't answer "did this week count?"
 */
import HowItWorks from '@/components/stats/HowItWorks.vue'
import { computed } from 'vue'
import { NIcon } from 'naive-ui'
import { parseISO } from 'date-fns'
import MetricChips, { type ChipExtra } from '@/components/stats/MetricChips.vue'
import EffortLadder from '@/components/stats/EffortLadder.vue'
import GlassGrid from '@/components/progress/GlassGrid.vue'
import RunCards from '@/components/progress/RunCards.vue'
import GoalClimb from '@/components/home/GoalClimb.vue'
import { effortLadder, pickMainGoal } from '@/utils/home'
import { targets } from '@/settings'
import EmptyState from '@/components/stats/EmptyState.vue'
import SectionHead from '@/components/stats/SectionHead.vue'
import SpreadChart from '@/components/charts/SpreadChart.vue'
import WeekBlocks from '@/components/charts/WeekBlocks.vue'
import EasyHardChart from '@/components/charts/EasyHardChart.vue'
import RouteHeatmap from '@/components/RouteHeatmap.vue'
import { WalkOutline, TrophyOutline, WarningOutline } from '@vicons/ionicons5'
import { PULSE_ZONES, timeInZones } from '@/utils/analysis'
import { bests, hrSettings, ramp, running, runStack, activities, activityIndex, today, workouts } from '@/stats'
import { easyHrCap } from '@/settings'
import { activityAvgHR } from '@/utils/analysis'
import { runHabits } from '@/utils/runHabits'
import { resolveActivity } from '@/utils/workoutSport'
import { format, subDays } from 'date-fns'
import {
	weekWindows, actDate, actSport, aerobicPacePoints, rollingMedianLine,
	referenceHR, REF_HRR, periods, inPeriod, median,
} from '@/utils/progress'
import { fmtTime } from '@/utils/vdot'

// Colours are CSS variables, not resolved values: the SVG reads them live, so
// the charts follow the theme without being rebuilt.
const RUN = 'var(--color-running-primary)'

/** Runs with GPS behind them — the only ones the heatmap can draw. */
const mappedRuns = computed(() =>
	activities.value.filter(a => actSport(a).includes('run') && (a?.map?.polyline || a?.map?.summary_polyline)))

// ─── habits ───────────────────────────────────────────────────────────────────

const habits = computed(() => runHabits(
	workouts.value,
	w => {
		const a = resolveActivity(w, activityIndex.value)
		return a ? activityAvgHR(a) : null
	},
	easyHrCap.value,
	format(subDays(today.value, 28), 'yyyy-MM-dd'),
))

// ─── habits and best efforts, for the compact rows ───────────────────────────────

const habitChips = computed<ChipExtra[]>(() => {
	const h = habits.value, out: ChipExtra[] = []
	if (h.easy.of) out.push({ key: 'easy', label: 'Easy runs kept easy', value: `${h.easy.ok} of ${h.easy.of}`, good: h.easy.ok >= h.easy.of * 0.8, note: `heart rate under ${easyHrCap.value} bpm` })
	if (h.long.of) out.push({ key: 'long', label: 'Long runs in full', value: `${h.long.ok} of ${h.long.of}`, good: h.long.ok >= h.long.of * 0.8, note: 'start slower, finish the distance' })
	return out
})

const ladderGoal = computed(() => pickMainGoal(targets.value, format(today.value, 'yyyy-MM-dd')))
const ladder = computed(() => (ladderGoal.value ? effortLadder(bests.value, ladderGoal.value.neededVdot) : []))

// ─── rolling bests ────────────────────────────────────────────────────────────

// ─── heart-rate zones ─────────────────────────────────────────────────────────

const zoneWeeks = computed(() => {
	const { maxHR, restHR } = hrSettings.value
	if (!maxHR) return []
	return weekWindows(12, today.value).map(wk => {
		const totals = new Array(PULSE_ZONES.length).fill(0)
		for (const a of activities.value) {
			if (actSport(a) !== 'run') continue
			const d = actDate(a)
			if (d < wk.start || d > wk.end) continue
			const z = timeInZones(a, maxHR, restHR)
			if (!z) continue
			z.forEach((secs, i) => { totals[i] += secs })
		}
		return { label: wk.label, start: wk.start, mins: totals.map(v => v / 60) }
	})
})

const zonesHaveData = computed(() => zoneWeeks.value.some(w => w.mins.some(v => v > 0)))

// ─── aerobic pace over time ───────────────────────────────────────────────────

const refBpm = computed(() =>
	hrSettings.value.maxHR ? referenceHR(hrSettings.value.maxHR, hrSettings.value.restHR) : null)

/** Every steady run, rescaled to the reference heart rate. Same numbers as the headline card. */
const pacePoints = computed(() =>
	aerobicPacePoints(activities.value, hrSettings.value.maxHR, hrSettings.value.restHR))

const paceLine = computed(() => rollingMedianLine(pacePoints.value, p => p.paceSec))

/**
 * VO₂max implied by the current aerobic pace. It's the same model rearranged —
 * speed at a known fraction of HR reserve — so it can never disagree with the
 * pace card, unlike the separate per-run average this replaced.
 */
const vo2Current = computed(() => {
	const cur = periods(today.value).current
	const recent = pacePoints.value.filter(p => inPeriod(parseISO(p.date), cur)).map(p => p.paceSec)
	const pace = median(recent)
	if (pace === null || recent.length < 3) return null
	const speedMpm = (1000 / pace) * 60
	return Math.round((3.5 + (0.2 * speedMpm) / REF_HRR) * 10) / 10
})

/**
 * A neutral band label. The old version graded people "Poor" in red against
 * absolute thresholds with no age or sex adjustment, which is a rotten first
 * thing to tell someone who just started training.
 */
function vo2Band(v: number): string {
	if (v >= 60) return 'elite range'
	if (v >= 52) return 'well trained'
	if (v >= 43) return 'trained'
	if (v >= 35) return 'developing'
	return 'building a base'
}

const t = (d: string) => parseISO(d).getTime()
const paceReadings = computed(() => pacePoints.value.map(p => ({ x: t(p.date), y: p.paceSec })))
const paceTrend = computed(() => paceLine.value.map(p => ({ x: t(p.date), y: p.value })))
</script>

<template>
	<div class="stat-tab">
		<EmptyState
			v-if="!running.hasData"
			:icon="WalkOutline"
			title="No runs logged yet"
			body="Complete a run on your schedule, or import a .fit/.gpx file from a watch. After a couple of runs this page starts tracking whether you're getting faster."
			action-label="Go to schedule"
			action-to="/schedule"
		/>

		<template v-else>
			<SectionHead title="Road to your goal" note="estimated race time, and what is still needed" />
			<GoalClimb :today="format(today, 'yyyy-MM-dd')" />

			<SectionHead title="Getting faster" note="pace for the same effort, week by week" />
			<section class="stat-panel stat-card">
				<template v-if="pacePoints.length >= 2">
					<SpreadChart
						:points="paceReadings" :trend="paceTrend" :color="RUN" :fmt="v => fmtTime(Math.round(v))" unit="/km"
						:label="`Your pace at ${refBpm} beats a minute`" noun="steady run" better="down" :words="['faster', 'slower']"
						:fmt-change="d => `${Math.round(d)} s/km`" :flat="2" flip
					/>
					<p v-if="vo2Current" class="stat-note">That pace points to a VO₂max of about <strong>{{ vo2Current }}</strong>, {{ vo2Band(vo2Current) }}. Read it as a trend, not a lab result.</p>
				</template>
				<p v-else class="stat-note">Record runs with heart rate and your pace trend appears here: it shows whether you get faster for the same effort.</p>
				<HowItWorks>
					<p>
						Each dot is a steady run of 15 minutes or more, its pace rescaled to what it would have been at
						{{ refBpm }} bpm, so an easy jog and a steadier long run land on the same scale. A capsule holds
						one week's runs, and the bar in it is the median of the 28 days up to then. Higher is faster.
					</p>
				</HowItWorks>
			</section>

			<SectionHead title="Kilometres" note="every run in its week" />
			<section class="stat-panel stat-card">
				<WeekBlocks :weeks="runStack" :color="RUN" unit="km" noun="run" />
			</section>

			<div v-if="ramp.verdict === 'sharp'" class="stat-banner warn">
				<n-icon :component="WarningOutline" />
				<span>{{ ramp.message }}</span>
			</div>

			<SectionHead title="Latest run and best times" />
			<GlassGrid><RunCards /></GlassGrid>

			<SectionHead title="This month" note="last 28 days against the 28 before" />
			<MetricChips :metrics="running.metrics" :extra="habitChips" />
			<p v-if="hrSettings.maxHR && hrSettings.inferred" class="stat-note">
				Heart-rate figures use a max HR of {{ hrSettings.maxHR }} bpm, taken from your recordings. If you know your
				real max, set it in <router-link to="/profile" class="stat-inline-link">Profile</router-link>.
			</p>

			<SectionHead title="Best efforts" :note="ladderGoal ? `fastest inside any run, against ${ladderGoal.name}` : 'fastest inside any run, last 90 days'" />
			<section v-if="ladder.length" class="stat-panel stat-card">
				<EffortLadder :rows="ladder" :goal-name="ladderGoal!.name" :color="RUN" />
				<HowItWorks>
					<p>
						Each lane is your fastest stretch of that distance inside any run in the last 90 days. The lit part
						is how far you had come when the clock reached the time that {{ ladderGoal!.name }}
						({{ fmtTime(ladderGoal!.goalTimeSecs) }}) calls for at that distance on a flat road. A full lane means
						you already run that pace.
					</p>
				</HowItWorks>
			</section>
			<EmptyState
				v-else
				bare
				:icon="TrophyOutline"
				title="No best efforts yet"
				body="Import runs from a watch: the app finds your fastest 1 km, 5 km and 10 km inside each one, and adds a race goal to compare them with."
			/>

			<template v-if="zonesHaveData">
				<SectionHead title="Easy and hard" note="your running time by heart-rate zone, last 12 weeks" />
				<section class="stat-panel stat-card">
					<EasyHardChart :weeks="zoneWeeks" />
					<HowItWorks>
						<p>
							Easy time stands above the line and hard time hangs below it. Most weeks should be mostly easy: around
							80% is the usual mark. If tempo is your biggest block week after week, you're training in the middle
							ground that's too hard to recover from and too easy to make you faster.
						</p>
					</HowItWorks>
				</section>
			</template>

			<template v-if="mappedRuns.length">
				<SectionHead title="Where you run" note="routes grouped by where they start" />
				<section>
					<RouteHeatmap :activities="mappedRuns" />
					<HowItWorks>
						<p>
							Colour is how many separate runs have covered each stretch of ground, cold to warm,
							so the road you do every week stands out from the one you did once. The map opens on
							wherever you run most; the chips jump between the other towns and countries you've
							recorded in. Only runs imported from a watch carry GPS: hand-logged sessions aren't here.
						</p>
					</HowItWorks>
				</section>
			</template>

		</template>
	</div>
</template>
