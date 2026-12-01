<script setup lang="ts">
/**
 * The road to your goal: fitness so far, the climb still ahead, and the races on
 * the way. The axis is read as finish times for that race, so higher is faster.
 */
import { computed, ref } from 'vue'
import { differenceInCalendarDays, parseISO, format } from 'date-fns'
import TimeSeriesChart, { type ChartSeries, type GoalLine } from '@/components/charts/TimeSeriesChart.vue'
import { currentVdot, fitnessLine, vdotTrend } from '@/fitness'
import { targets } from '@/settings'
import { fmtTime, raceTimeOnCourse } from '@/utils/vdot'
import { goalPath, pickMainGoal } from '@/utils/home'

const props = defineProps<{ today: string }>()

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
const nowSecs = computed(() => goal.value && currentVdot.value !== null ? timeAt(currentVdot.value) : null)
const gapSecs = computed(() => nowSecs.value === null || !goal.value ? null : nowSecs.value - goal.value.goalTimeSecs)

const data = computed(() => goal.value && currentVdot.value !== null
	? goalPath(fitnessLine.value, currentVdot.value, goal.value, props.today, targets.value.filter(t => t.kind === 'race'))
	: null)

const series = computed<ChartSeries[]>(() => {
	const d = data.value
	if (!d) return []
	return [
		{ key: 'actual', label: 'Your fitness', kind: 'line', color: 'var(--primary-color)', width: 3, area: true, points: d.actual },
		{ key: 'path', label: 'Needed from here', kind: 'line', color: 'var(--success-color)', width: 2.5, dash: [6, 6], points: d.path },
		...(d.milestones.length
			? [{ key: 'races', label: 'Races on the way', kind: 'dots' as const, color: 'var(--text-secondary)', size: 9, points: d.milestones }]
			: []),
	]
})
const goalLines = computed<GoalLine[]>(() => goal.value
	? [{ label: `Goal ${fmtTime(goal.value.goalTimeSecs)}`, value: goal.value.neededVdot, color: 'var(--success-color)' }] : [])

/** Where the recent trend would land you on race day. */
const trendNote = computed(() => {
	const t = vdotTrend.value, v = currentVdot.value
	if (t === null || v === null || t <= 0 || !goal.value) return null
	// Straight-line projections stop meaning anything past half a year.
	const landed = v + t * (Math.min(days.value, 182) / 30)
	return `On your recent trend: about ${fmtTime(timeAt(Math.min(landed, 90)))}`
})
</script>

<template>
	<section v-if="goal" class="climb panel" aria-labelledby="climb-title">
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
				<span>Today you would run <strong>{{ fmtTime(nowSecs) }}</strong></span>
				<span v-if="gapSecs !== null && gapSecs > 0" class="gap">{{ fmtTime(gapSecs) }} to find</span>
				<span v-else class="gap ahead">Goal pace already in reach</span>
			</p>
			<TimeSeriesChart :series="series" :goals="goalLines" :height="260" :y-format="(v: number) => fmtTime(timeAt(v))"
				date-format="d MMM yyyy" :ranges="false" />
			<p v-if="trendNote" class="climb-trend">{{ trendNote }}</p>
		</template>
		<p v-else class="climb-empty">Log a hard run or a race result and your path to this goal appears here.</p>
	</section>

	<section v-else class="climb panel climb-empty-card">
		<h2>Set a goal to see the climb</h2>
		<p>Add a race with a goal time and this becomes your fitness plotted against it.</p>
		<router-link to="/goals?focus=races" class="climb-link">Add a race</router-link>
	</section>
</template>

<style scoped>
.climb { padding: 20px 22px; margin-bottom: 16px; background: var(--surface-color); border: 1px solid var(--card-edge); border-radius: var(--radius); }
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
