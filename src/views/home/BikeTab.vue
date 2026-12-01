<script setup lang="ts">
/**
 * Bike progress.
 *
 * Same shape as running — volume, consistency, longest, and fitness at a fixed
 * heart rate — because the question is the same and the answer should look the
 * same. Fitness is estimated power rather than speed per heartbeat: on a bike,
 * speed mostly reflects the route and the wind.
 */
import { computed } from 'vue'
import { BicycleOutline } from '@vicons/ionicons5'
import MetricChips from '@/components/stats/MetricChips.vue'
import EmptyState from '@/components/stats/EmptyState.vue'
import SectionHead from '@/components/stats/SectionHead.vue'
import WeeklyBarsChart from '@/components/charts/WeeklyBarsChart.vue'
import { activities, bike, bikeKmByWeek, bikeSessions, currentWeightKg, hrSettings, today } from '@/stats'
import { actDay, aerobicPower, referenceHR, rollingMedianLine, rollingWeeklyAverage, weekWindows } from '@/utils/progress'
import TimeSeriesChart, { type ChartSeries } from '@/components/charts/TimeSeriesChart.vue'
import HowItWorks from '@/components/stats/HowItWorks.vue'
import { parseISO } from 'date-fns'

const noHR = computed(() => hrSettings.value.maxHR === null)

const refBpm = computed(() => hrSettings.value.maxHR ? referenceHR(hrSettings.value.maxHR, hrSettings.value.restHR) : null)
/** Every steady ride's power, rescaled to the same heart rate. */
const powerPoints = computed(() => activities.value
	.map(a => ({ date: actDay(a), watts: aerobicPower(a, hrSettings.value.maxHR, hrSettings.value.restHR, currentWeightKg.value ?? 75) }))
	.filter((p): p is { date: string; watts: number } => p.watts !== null)
	.sort((a, b) => a.date.localeCompare(b.date)))
const powerSeries = computed<ChartSeries[]>(() => [
	{ key: 'ride', label: 'Each steady ride', kind: 'dots', color: 'var(--text-muted)', size: 7, points: powerPoints.value.map(p => ({ x: parseISO(p.date).getTime(), y: p.watts })) },
	{ key: 'median', label: '28-day median', kind: 'line', color: 'var(--color-bike-primary)', width: 2.5, connectGaps: true, area: true,
		points: rollingMedianLine(powerPoints.value, p => p.watts).map(p => ({ x: parseISO(p.date).getTime(), y: p.value })) },
])

const weeks = computed(() => weekWindows(12, today.value))
const rollingKm = computed(() =>
	rollingWeeklyAverage(bikeSessions.value, x => x.date, x => x.km, 12, today.value))
</script>

<template>
	<div class="stat-tab">
		<EmptyState
			v-if="!bike.hasData"
			:icon="BicycleOutline"
			title="No rides logged yet"
			body="Complete a bike session on your schedule, or import a .fit file from a head unit."
			action-label="Go to schedule"
			action-to="/schedule"
		/>

		<template v-else>
			<template v-if="powerPoints.length >= 2">
				<SectionHead title="Bike fitness" :note="refBpm ? `estimated power at ${refBpm} bpm` : 'estimated power at the same heart rate'" />
				<section class="stat-panel stat-card">
					<TimeSeriesChart :series="powerSeries" :y-format="(v: number) => `${Math.round(v)} W`" :height="230"
						:progress="{ series: 'median', better: 'up', words: ['stronger', 'weaker'], format: (d: number) => `${Math.round(d)} W`, flat: 3 }"
						date-format="EEE d MMM yyyy" />
					<HowItWorks>
						<p>Each dot is a steady ride, its estimated power rescaled to what you would push at {{ refBpm }} bpm. Power is worked out from speed, climbing and your weight, so wind and drafting add noise: read the line, not single rides.</p>
					</HowItWorks>
				</section>
			</template>

			<SectionHead title="Volume" note="last 12 weeks" />
			<section class="stat-panel stat-card">
				<div class="stat-head"><h3>Weekly distance</h3></div>
				<WeeklyBarsChart
					:labels="weeks.map(w => w.label)"
					:totals="bikeKmByWeek"
					:average="rollingKm"
					color="var(--color-bike-primary)"
					unit="km"
				/>
			</section>
			<SectionHead title="This month" note="last 28 days against the 28 before" />
			<MetricChips :metrics="bike.metrics" />

			<div v-if="noHR" class="stat-banner info">
				<span>
					Record rides with a heart rate monitor, or set your max HR in Profile, and power at a
					fixed heart rate starts tracking — the ride metric that shows fitness improving without
					needing a race or a test.
				</span>
			</div>

		</template>
	</div>
</template>
