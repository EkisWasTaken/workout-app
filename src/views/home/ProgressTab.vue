<script setup lang="ts">
/** Everything that says "am I getting better", on one board. Each title opens the full story. */
import { computed, ref } from 'vue'
import { endOfWeek, format, parseISO, startOfWeek } from 'date-fns'
import { StatsChartOutline } from '@vicons/ionicons5'
import GlassGrid from '@/components/progress/GlassGrid.vue'
import GlassCard from '@/components/progress/GlassCard.vue'
import RunCards from '@/components/progress/RunCards.vue'
import RoadPlot from '@/components/charts/RoadPlot.vue'
import SportsWeekPlot from '@/components/progress/SportsWeekPlot.vue'
import SpreadPlot from '@/components/charts/SpreadPlot.vue'
import GaugePlot from '@/components/progress/GaugePlot.vue'
import DaysPlot from '@/components/progress/DaysPlot.vue'
import MacroPlot from '@/components/progress/MacroPlot.vue'
import WeekPlot from '@/components/progress/WeekPlot.vue'
import CountUp from '@/components/stats/CountUp.vue'
import EmptyState from '@/components/stats/EmptyState.vue'
import Skeleton from '@/components/Skeleton.vue'
import { body, completed, dailyWeights, hrSettings, kmOf, load, loaded, sportOf, today, workouts } from '@/stats'
import { estimate, gapSecs, goal, nowSecs, nowVdot, pacePoints, timeAt } from '@/goalEstimate'
import { referenceHR, rollingMedianLine } from '@/utils/progress'
import { weekRings } from '@/utils/progressCards'
import { fmtPace, fmtTime } from '@/utils/vdot'
import { settings } from '@/settings'
import type { RoadStep, SpreadColumn } from '@/utils/weekGraphs'
import RangePicker from '@/components/charts/RangePicker.vue'
import type { Macros } from '@/utils/energy'

defineProps<{ macros: Macros | null; eaten: Macros | null }>()

const at = (d: string) => parseISO(d).getTime()

/** How much faster you'd race today than at the start of the line. */
const gained = computed(() => {
	const first = estimate.value[0]
	return first && nowSecs.value !== null && estimate.value.length > 1 ? { secs: timeAt(first.y) - nowSecs.value, since: format(first.x, 'MMMM') } : null
})

const lanes = computed(() => {
	const from = format(startOfWeek(today.value, { weekStartsOn: 1 }), 'yyyy-MM-dd'), to = format(endOfWeek(today.value, { weekStartsOn: 1 }), 'yyyy-MM-dd')
	const week = workouts.value.filter(w => w.date >= from && w.date <= to).sort((a, b) => a.date.localeCompare(b.date))
	return weekRings(week.map(w => ({ sport: sportOf(w), done: w.isCompleted === 1, plannedKm: w.distance ?? 0, km: kmOf(w) ?? 0 })))
		.map(r => ({
			...r, sessions: week.filter(w => sportOf(w) === r.sport).map(w => ({
				done: w.isCompleted === 1, size: r.unit === 'km' ? Math.max(1, kmOf(w) || w.distance || 0) : 1,
				name: `${w.name}, ${format(parseISO(w.date), 'EEEE')}`,
			})),
		}))
})

const RANGES = [{ key: 91, label: '3M' }, { key: 9999, label: 'All' }]
const range = ref(91)
const paceTrend = computed(() => rollingMedianLine(pacePoints.value, p => p.paceSec).map(p => ({ x: at(p.date), y: p.value })))
const paceReadings = computed(() => pacePoints.value.map(p => ({ x: at(p.date), y: p.paceSec })))
const paceNow = computed(() => paceTrend.value.filter(p => p.y !== null).pop()?.y ?? null)
const paceFrom = computed(() => Math.max(paceReadings.value[0]?.x ?? 0, today.value.getTime() - range.value * 86_400_000))

/** What a card's graph is being asked about: its headline shows that week instead of now. */
const readRoad = ref<RoadStep | null>(null)
const readPace = ref<SpreadColumn | null>(null)
const readWeight = ref<SpreadColumn | null>(null)
const weekOf = (c: { start: number }) => `Week of ${format(c.start, 'd MMM')}`
const refBpm = computed(() => (hrSettings.value.maxHR ? referenceHR(hrSettings.value.maxHR, hrSettings.value.restHR) : null))

const weighIns = computed(() => dailyWeights.value.map(w => ({ x: at(w.date), y: w.weight })))
const weight = computed(() => body.value.smoothed.map(p => ({ x: at(p.date), y: p.weight })))
const toGoal = computed(() => {
	const now = weight.value[weight.value.length - 1]
	return now && settings.goalWeight !== null ? Math.abs(now.y - settings.goalWeight) : null
})
</script>

<template>
	<GlassGrid v-if="!loaded" role="status" aria-label="Loading progress">
		<div v-for="(span, i) in [8, 4, 4, 4, 4, 8, 4]" :key="i" class="glass ghost" :class="{ wide: span === 8 }"><Skeleton width="40%" /><Skeleton height="100%" radius="16px" :delay="i * 90" /></div>
	</GlassGrid>

	<EmptyState v-else-if="!completed.length" :icon="StatsChartOutline" title="Your progress starts with one session"
		body="Check off a session or import a watch file, and this page fills with your training." action-label="Go to schedule" action-to="/schedule" />

	<GlassGrid v-else>
		<GlassCard v-if="goal && nowSecs !== null && estimate.length > 1" :title="`${goal.name}, if you raced today`" :span="8" :to="{ query: { tab: 'running' } }">
			<template #head>
				<span class="big"><CountUp :value="fmtTime(readRoad ? timeAt(readRoad.y) : nowSecs)" /></span>
				<span v-if="readRoad" class="flat">{{ readRoad.kind === 'ahead' ? 'Needed by the w' : 'W' }}{{ weekOf(readRoad).slice(1) }}</span>
				<span v-else-if="gained && gained.secs > 0" class="up">{{ fmtTime(gained.secs) }} faster since {{ gained.since }}</span>
				<span v-else-if="gapSecs !== null && gapSecs > 0" class="flat">{{ fmtTime(gapSecs) }} to find</span>
			</template>
			<template #default="s">
				<RoadPlot v-bind="s" :line="estimate" :now="{ x: today.getTime(), y: nowVdot! }" :race="{ x: at(goal.date), y: goal.neededVdot }" :fmt="y => fmtTime(timeAt(y))" :goal-label="`Goal ${fmtTime(goal.goalTimeSecs)}`" @read="readRoad = $event" />
			</template>
		</GlassCard>

		<GlassCard v-if="lanes.length" title="This week" :to="{ name: 'Schedule' }" v-slot="s"><SportsWeekPlot v-bind="s" :lanes="lanes" /></GlassCard>

		<GlassCard v-if="paceNow !== null && paceReadings.length > 1" :title="refBpm ? `Easy pace at ${refBpm} bpm` : 'Easy pace'" :to="{ query: { tab: 'running' } }">
			<template #head>
				<span class="big"><CountUp :value="fmtPace(readPace?.mid ?? paceNow)" /><small>/km</small></span>
				<span v-if="readPace" class="flat">{{ weekOf(readPace) }}</span>
				<RangePicker v-else v-model="range" :options="RANGES" />
			</template>
			<template #default="s"><SpreadPlot v-bind="s" :points="paceReadings" :trend="paceTrend" :from="paceFrom" :to="today.getTime()" color="var(--color-running-primary)" :fmt="fmtPace" flip label="Easy pace" @read="readPace = $event" /></template>
		</GlassCard>

		<GlassCard v-if="load" title="Training status" :to="{ query: { tab: 'fitness' } }" v-slot="s"><GaugePlot v-bind="s" :form="load.form" :status="load.formLabel" /></GlassCard>

		<GlassCard v-if="macros" title="Fuel today" :to="{ name: 'Food' }" v-slot="s">
			<MacroPlot v-bind="s" :target="macros" :eaten="eaten ?? { proteinG: 0, carbsG: 0, fatG: 0 }" />
		</GlassCard>

		<GlassCard title="Every training day" :span="8" v-slot="s"><DaysPlot v-bind="s" /></GlassCard>

		<GlassCard v-if="weight.length > 1" title="Body weight" :to="{ query: { tab: 'body' } }">
			<template #head>
				<span class="big"><CountUp :value="(readWeight?.mid ?? weight[weight.length - 1].y).toFixed(1)" /><small>kg</small></span>
				<span v-if="readWeight" class="flat">{{ weekOf(readWeight) }}</span>
				<span v-else-if="toGoal !== null" class="up">{{ toGoal > 0.1 ? `${toGoal.toFixed(1)} kg to goal` : 'At your goal' }}</span>
			</template>
			<template #default="s"><SpreadPlot v-bind="s" :points="weighIns" :trend="weight" :from="Math.max(weight[0].x, today.getTime() - 182 * 86_400_000)" :to="today.getTime()" color="var(--primary-color)" :fmt="v => v.toFixed(1)" label="Body weight" @read="readWeight = $event" /></template>
		</GlassCard>

		<RunCards />

		<GlassCard title="The next seven days" :span="12" :to="{ name: 'Schedule' }" v-slot="s"><WeekPlot v-bind="s" /></GlassCard>
	</GlassGrid>
</template>

<style scoped>
.ghost { grid-column: span 4; grid-row: span 2; display: flex; flex-direction: column; gap: 14px; padding: 20px; border-radius: var(--radius); background: var(--surface-color); box-shadow: var(--shadow-card); }
.ghost.wide { grid-column: span 8; }
@container (max-width: 860px) { .ghost { grid-column: span 6; } .ghost.wide { grid-column: 1 / -1; } }
@container (max-width: 600px) { .ghost { grid-column: 1 / -1; } }
</style>
