<script setup lang="ts">
/**
 * The road to your goal: fitness so far, the climb still ahead, and the races on
 * the way. The axis is read as finish times for that race, so higher is faster.
 *
 * The line moves after every steady run: hard efforts set it, and easy-run
 * pace at the same heart rate carries it between them.
 */
import { computed, ref } from 'vue'
import { differenceInCalendarDays, parseISO, format } from 'date-fns'
import HowItWorks from '@/components/stats/HowItWorks.vue'
import TimeSeriesChart, { type ChartSeries, type GoalLine, type Highlight } from '@/components/charts/TimeSeriesChart.vue'
import { currentVdot, fitnessLine, vdotSamples } from '@/fitness'
import { activities, hrSettings } from '@/stats'
import { aerobicPacePoints } from '@/utils/progress'
import { targets } from '@/settings'
import { fmtTime, raceTimeOnCourse } from '@/utils/vdot'
import { estimatedFitness, goalPath, pickMainGoal } from '@/utils/home'

const props = defineProps<{
	today: string
	/** One line for Today: the verdict and a link to the full chart. */
	compact?: boolean
}>()

const KEY = 'homeGoal'
const read = () => { try { return localStorage.getItem(KEY) } catch { return null } }
const chosen = ref<string | null>(read())
function choose(key: string) {
	chosen.value = key
	try { localStorage.setItem(KEY, key) } catch { /* storage blocked */ }
}

const upcoming = computed(() => targets.value
	.filter(t => t.date !== null && t.date >= props.today)
	.sort((a, b) => a.date!.localeCompare(b.date!)))
const goal = computed(() => pickMainGoal(targets.value, props.today, chosen.value))
const days = computed(() => goal.value ? differenceInCalendarDays(parseISO(goal.value.date), parseISO(props.today)) : 0)

const timeAt = (vdot: number) => raceTimeOnCourse(vdot, goal.value!.distanceM, goal.value!.terrainFactor)

/** Fitness that moves with every steady run, anchored on your hard efforts. */
const pace = computed(() => aerobicPacePoints(activities.value, hrSettings.value.maxHR, hrSettings.value.restHR))
const estimate = computed(() => estimatedFitness(fitnessLine.value, pace.value))
const nowVdot = computed(() => estimate.value[estimate.value.length - 1]?.y ?? currentVdot.value)
const nowSecs = computed(() => goal.value && nowVdot.value !== null ? timeAt(nowVdot.value) : null)
const gapSecs = computed(() => nowSecs.value === null || !goal.value ? null : nowSecs.value - goal.value.goalTimeSecs)

const data = computed(() => goal.value && nowVdot.value !== null
	? goalPath(
		estimate.value.map(e => ({ date: format(e.x, 'yyyy-MM-dd'), vdot: e.y, sourceDate: e.source })),
		nowVdot.value, goal.value, props.today, targets.value.filter(t => t.kind === 'race'))
	: null)

/** The hard efforts the estimate stands on, ringed where they happened. */
const efforts = computed(() => {
	const days = new Set(estimate.value.map(e => e.source))
	return vdotSamples.value
		// Only those inside the drawn line, so no ring floats off its start.
		.filter(s => days.has(s.date) && parseISO(s.date).getTime() >= (estimate.value[0]?.x ?? 0))
		.map(s => ({ x: parseISO(s.date).getTime(), y: s.vdot, note: s.label, emphasis: true }))
})

const series = computed<ChartSeries[]>(() => {
	const d = data.value
	if (!d) return []
	return [
		{ key: 'actual', label: 'Estimated fitness', kind: 'line', color: 'var(--primary-color)', width: 3, area: true, connectGaps: true, points: d.actual },
		{ key: 'efforts', label: 'Hard efforts', kind: 'dots', color: 'var(--primary-color)', size: 8, points: efforts.value },
		{ key: 'path', label: 'Needed from here', kind: 'line', color: 'var(--success-color)', width: 2.5, dash: [6, 6], straight: true, connectGaps: true, points: d.path },
		...(d.milestones.length
			? [{ key: 'races', label: 'Races on the way', kind: 'dots' as const, color: 'var(--text-secondary)', size: 9, points: d.milestones }]
			: []),
	]
})
const goalLines = computed<GoalLine[]>(() => goal.value
	? [{ label: `Goal ${fmtTime(goal.value.goalTimeSecs)}`, value: goal.value.neededVdot, color: 'var(--success-color)' }] : [])

/** The run-up: the last three weeks before race day, the taper the plan builder lays out. */
const taper = computed<Highlight | null>(() => {
	if (!goal.value) return null
	const race = parseISO(goal.value.date).getTime()
	return { from: race - 21 * 86_400_000, to: race, label: 'Taper' }
})

/** Where the last eight weeks of the estimate would land you on race day. */
const trendNote = computed(() => {
	const e = estimate.value
	if (e.length < 3 || !goal.value) return null
	const first = e[Math.max(0, e.length - 9)], last = e[e.length - 1]
	const perDay = (last.y - first.y) / Math.max(1, (last.x - first.x) / 86_400_000)
	if (perDay <= 0) return 'Flat for the last two months: a hard session or more volume will move it.'
	// Straight-line projections stop meaning anything past half a year.
	const landed = Math.min(90, last.y + perDay * Math.min(days.value, 182))
	return `At your last two months' rate: about ${fmtTime(timeAt(landed))} on race day`
})
</script>

<template>
	<router-link v-if="goal && compact" :to="{ query: { tab: 'running' } }" class="climb panel climb-compact">
		<span class="cc-days"><span class="num">{{ days }}</span><span class="lbl">days</span></span>
		<span class="cc-body">
			<span class="cc-name">{{ goal.name }}, goal {{ fmtTime(goal.goalTimeSecs) }}</span>
			<span v-if="nowSecs !== null" class="cc-line">Estimated today {{ fmtTime(nowSecs) }}<template v-if="gapSecs !== null && gapSecs > 0">, {{ fmtTime(gapSecs) }} to find</template></span>
		</span>
		<span class="cc-open">See progress</span>
	</router-link>

	<section v-else-if="goal" class="climb panel" aria-labelledby="climb-title">
		<div class="climb-head">
			<div class="climb-id">
				<h2 id="climb-title">{{ goal.name }}</h2>
				<p>{{ format(parseISO(goal.date), 'd MMMM yyyy') }}, goal {{ fmtTime(goal.goalTimeSecs) }}</p>
			</div>
			<div class="climb-days">
				<span class="num">{{ days }}</span>
				<span class="lbl">day{{ days === 1 ? '' : 's' }} to go</span>
			</div>
		</div>

		<div v-if="upcoming.length > 1" class="climb-goals" role="group" aria-label="Choose a goal">
			<button v-for="t in upcoming" :key="t.key" type="button" :class="{ on: t.key === goal.key }"
				:aria-pressed="t.key === goal.key" @click="choose(t.key)">{{ t.name }}</button>
		</div>

		<template v-if="nowSecs !== null">
			<p class="climb-verdict">
				<span>Estimated today <strong>{{ fmtTime(nowSecs) }}</strong></span>
				<span v-if="gapSecs !== null && gapSecs > 0" class="gap">{{ fmtTime(gapSecs) }} to find</span>
				<span v-else class="gap ahead">Goal pace already in reach</span>
			</p>
			<TimeSeriesChart :series="series" :goals="goalLines" :highlight="taper" :height="260" :y-format="(v: number) => fmtTime(timeAt(v))"
				date-format="d MMM yyyy" :ranges="false" />
			<p v-if="trendNote" class="climb-trend">{{ trendNote }}</p>
			<HowItWorks title="How the estimate works">
				<p>Ringed points are hard efforts: your fastest stretch of 3 km or more, hill-adjusted. Between them the line follows your steady runs. When your pace at the same heart rate improves, the estimate rises (by at most 8%) until the next hard effort confirms or resets it.</p>
			</HowItWorks>
		</template>
		<p v-else class="climb-empty">Log a hard run or a race result and your path to this goal appears here.</p>
	</section>

	<section v-else-if="!compact" class="climb panel climb-empty-card">
		<h2>Set a goal to see the climb</h2>
		<p>Add a race with a goal time and this becomes your fitness plotted against it.</p>
		<router-link to="/goals?focus=races" class="climb-link">Add a race</router-link>
	</section>
</template>

<style scoped>
.climb { padding: 20px 22px; margin-bottom: 16px; background: var(--surface-color); border: 1px solid var(--card-edge); border-radius: var(--radius); }
.climb-compact { margin-bottom: 0; display: flex; align-items: center; gap: 16px; color: inherit; padding: 14px 18px; min-height: 44px; }
.climb-compact:hover { border-color: var(--primary-color); }
.cc-days { display: flex; flex-direction: column; align-items: center; line-height: 1; min-width: 56px; }
.cc-days .num { font-family: var(--font-display); font-size: 1.9rem; font-weight: 700; color: var(--primary-color); }
.cc-days .lbl { font-size: 0.72rem; color: var(--text-muted); margin-top: 3px; }
.cc-body { display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 0; }
.cc-name { font-weight: 600; color: var(--text-color); }
.cc-line { font-size: 0.84rem; color: var(--text-secondary); }
.cc-open { font-size: 0.82rem; font-weight: 600; color: var(--primary-color); white-space: nowrap; }
@media (max-width: 520px) { .cc-open { display: none; } }
.climb-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
.climb-id { min-width: 0; }
.climb h2 { margin: 0; font-family: var(--font-display); font-size: 1.45rem; font-weight: 600; letter-spacing: -0.01em; }
.climb-id p { margin: 2px 0 0; font-size: 0.85rem; color: var(--text-muted); }
.climb-days { display: flex; flex-direction: column; align-items: flex-end; line-height: 1; }
.climb-days .num { font-family: var(--font-display); font-size: 3rem; font-weight: 700; color: var(--primary-color); letter-spacing: -0.03em; }
.climb-days .lbl { font-size: 0.76rem; color: var(--text-muted); margin-top: 4px; }
.climb-goals { display: flex; gap: 6px; overflow-x: auto; margin-top: 12px; padding-bottom: 2px; scrollbar-width: none; }
.climb-goals button { flex-shrink: 0; min-height: 32px; padding: 4px 12px; border-radius: 999px; border: 1px solid var(--border-color); background: none; color: var(--text-secondary); font: inherit; font-size: 0.8rem; cursor: pointer; }
.climb-goals button.on { background: var(--primary-soft); border-color: var(--primary-color); color: var(--primary-color); font-weight: 600; }
.climb-verdict { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin: 14px 0 10px; font-size: 0.95rem; color: var(--text-secondary); }
.climb-verdict strong { font-family: var(--font-display); font-size: 1.2rem; color: var(--text-color); }
.gap { padding: 3px 11px; border-radius: 999px; background: var(--warning-soft); color: var(--warning-color); font-size: 0.82rem; font-weight: 600; }
.gap.ahead { background: var(--success-soft); color: var(--success-color); }
.climb-trend, .climb-empty, .climb-empty-card p { margin: 10px 0 0; font-size: 0.82rem; color: var(--text-muted); }
.climb-link { display: inline-block; margin-top: 10px; font-weight: 600; color: var(--primary-color); }
@media (max-width: 520px) {
	.climb { padding: 16px; }
	.climb h2 { font-size: 1.15rem; }
	.climb-days .num { font-size: 2.2rem; }
}
</style>
