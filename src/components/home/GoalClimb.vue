<script setup lang="ts">
/**
 * The road to your goal: a step for every week so far, and the steps still to
 * climb before race day. Heights are read as finish times, so higher is faster.
 *
 * The estimate moves after every steady run: hard efforts set it, and easy-run
 * pace at the same heart rate carries it between them.
 */
import { computed, ref } from 'vue'
import { differenceInCalendarDays, parseISO, format } from 'date-fns'
import HowItWorks from '@/components/stats/HowItWorks.vue'
import ChartHead from '@/components/charts/ChartHead.vue'
import PlotBox from '@/components/charts/PlotBox.vue'
import RoadPlot from '@/components/charts/RoadPlot.vue'
import type { RoadStep } from '@/utils/weekGraphs'
import { vdotSamples } from '@/fitness'
import { chooseGoal, estimate, gapSecs, goal, nowSecs, nowVdot, timeAt } from '@/goalEstimate'
import { targets } from '@/settings'
import { fmtTime } from '@/utils/vdot'

const props = defineProps<{
	today: string
	/** One line for Today: the verdict and a link to the full chart. */
	compact?: boolean
}>()

const upcoming = computed(() => targets.value
	.filter(t => t.date !== null && t.date >= props.today)
	.sort((a, b) => a.date!.localeCompare(b.date!)))
const days = computed(() => goal.value ? differenceInCalendarDays(parseISO(goal.value.date), parseISO(props.today)) : 0)

const at = (d: string) => parseISO(d).getTime()

/** The hard efforts the estimate stands on, marked where they happened. */
const efforts = computed(() => {
	const days = new Set(estimate.value.map(e => e.source))
	return vdotSamples.value.filter(s => days.has(s.date)).map(s => ({ x: at(s.date), note: s.label }))
})
const races = computed(() => targets.value
	.filter(r => r.kind === 'race' && r.date && r.date > props.today && r.date < goal.value!.date)
	.map(r => ({ x: at(r.date!), note: `${r.name}, ${format(parseISO(r.date!), 'd MMMM')}` })))

const read = ref<RoadStep | null>(null)
const head = computed(() => {
	const s = read.value, week = s ? format(s.start, 'd MMMM') : ''
	if (!s || s.kind === 'now') return { value: fmtTime(nowSecs.value!), note: 'Your estimated finish if you raced today' }
	if (s.kind === 'race') return { value: fmtTime(goal.value!.goalTimeSecs), note: `Goal on race day, ${format(parseISO(goal.value!.date), 'd MMMM')}` }
	return { value: fmtTime(timeAt(s.y)), note: s.kind === 'past' ? `Estimated finish in the week of ${week}` : `Needed by the week of ${week}${s.taper ? ', while you taper' : ''}` }
})
const gap = computed(() => (gapSecs.value === null ? null
	: gapSecs.value > 0 ? { text: `${fmtTime(gapSecs.value)} to find`, tone: 'warn' as const } : { text: 'Goal pace already in reach', tone: 'good' as const }))

/** Where the last eight weeks of the estimate would land you on race day. */
const trendNote = computed(() => {
	const e = estimate.value
	if (e.length < 3 || !goal.value) return null
	const first = e[Math.max(0, e.length - 9)], last = e[e.length - 1]
	const perDay = (last.y - first.y) / Math.max(1, (last.x - first.x) / 86_400_000)
	if (perDay <= 0) return 'Flat for the last two months. A hard session or more kilometres will move it.'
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
			<div>
				<h2 id="climb-title">{{ goal.name }}</h2>
				<p>{{ format(parseISO(goal.date), 'd MMMM yyyy') }}, goal {{ fmtTime(goal.goalTimeSecs) }}</p>
			</div>
			<p class="climb-days"><strong>{{ days }}</strong> day{{ days === 1 ? '' : 's' }} to go</p>
		</div>

		<div v-if="upcoming.length > 1" class="climb-goals" role="group" aria-label="Choose a goal">
			<button v-for="t in upcoming" :key="t.key" type="button" :class="{ on: t.key === goal.key }"
				:aria-pressed="t.key === goal.key" @click="chooseGoal(t.key)">{{ t.name }}</button>
		</div>

		<template v-if="nowSecs !== null && nowVdot !== null">
			<ChartHead :value="head.value" :note="head.note" :trend="gap?.text" :tone="gap?.tone" />
			<PlotBox :key="goal.key" v-slot="s" :height="230">
				<RoadPlot v-bind="s" :line="estimate" :now="{ x: at(today), y: nowVdot }" :race="{ x: at(goal.date), y: goal.neededVdot }"
					:fmt="y => fmtTime(timeAt(y))" :goal-label="`Goal ${fmtTime(goal.goalTimeSecs)}`" :efforts="efforts" :races="races" @read="read = $event" />
			</PlotBox>
			<p class="key">
				<span><i class="past" />Your weeks</span><span><i class="ahead" />Still to climb</span>
				<span v-if="efforts.length"><i class="effort" />Hard effort</span><span v-if="races.length"><i class="race" />Race on the way</span>
			</p>
			<p v-if="trendNote" class="climb-trend">{{ trendNote }}</p>
			<HowItWorks title="How the estimate works">
				<p>Each solid step is a week. The marked ones are hard efforts: your fastest stretch of 3 km or more, hill-adjusted. Between them the steps follow your steady runs. When your pace at the same heart rate improves, the estimate rises (by at most 8%) until the next hard effort confirms or resets it.</p>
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
.climb p { margin: 0; }
.climb h2 { margin: 0; font-size: 1.5rem; font-weight: 800; font-stretch: 108%; letter-spacing: -0.03em; line-height: 1.15; }
.climb-head p { margin-top: 4px; font-size: 0.92rem; color: var(--text-secondary); }
.climb-days { flex-shrink: 0; }
.climb-days strong { font-size: 1.5rem; font-weight: 800; font-stretch: 108%; letter-spacing: -0.03em; color: var(--text-color); }
.climb-goals { display: flex; gap: 6px; overflow-x: auto; margin: 14px 0 0; padding-bottom: 2px; scrollbar-width: none; }
.climb-goals button { flex-shrink: 0; min-height: 36px; padding: 4px 14px; border-radius: 999px; border: 0; background: var(--surface-2); color: var(--text-secondary); font: inherit; font-size: 0.86rem; font-weight: 600; cursor: pointer; }
.climb-goals button.on { background: var(--text-color); color: var(--background-color); }
.climb .ch { margin-top: 16px; }
.key { display: flex; flex-wrap: wrap; gap: 4px 18px; margin-top: 14px !important; font-size: 0.84rem; color: var(--text-secondary); }
.key span { display: inline-flex; align-items: center; gap: 7px; }
.key i { box-sizing: border-box; width: 12px; height: 16px; border-radius: 4px; }
.key .past { background: var(--color-running-primary); }
.key .ahead { border: 2px dashed var(--primary-color); }
.key .effort { width: 10px; height: 10px; border-radius: 50%; background: var(--primary-color); }
.key .race { width: 0; height: 0; border-radius: 0; border: 7px solid transparent; border-left: 11px solid var(--text-color); border-right: 0; }
.climb p.climb-trend, .climb p.climb-empty, .climb-empty-card p { margin-top: 12px; font-size: 0.88rem; color: var(--text-secondary); }
.climb-link { display: inline-block; margin-top: 10px; font-weight: 600; color: var(--primary-color); }
@media (max-width: 520px) {
	.climb { padding: 16px; }
}
</style>
