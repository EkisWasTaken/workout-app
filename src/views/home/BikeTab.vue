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
import WeekBlocks from '@/components/charts/WeekBlocks.vue'
import { activities, bike, bikeSessions, bikeStack, currentWeightKg, hrSettings, today } from '@/stats'
import { actDay, aerobicPower, referenceHR, rollingMedianLine } from '@/utils/progress'
import SpreadChart from '@/components/charts/SpreadChart.vue'
import HowItWorks from '@/components/stats/HowItWorks.vue'
import { parseISO, subYears } from 'date-fns'
import GlassGrid from '@/components/progress/GlassGrid.vue'
import GlassCard from '@/components/progress/GlassCard.vue'
import EverestPlot from '@/components/progress/EverestPlot.vue'

const noHR = computed(() => hrSettings.value.maxHR === null)

const refBpm = computed(() => hrSettings.value.maxHR ? referenceHR(hrSettings.value.maxHR, hrSettings.value.restHR) : null)
/** Every steady ride's power, rescaled to the same heart rate. */
const powerPoints = computed(() => activities.value
	.map(a => ({ date: actDay(a), watts: aerobicPower(a, hrSettings.value.maxHR, hrSettings.value.restHR, currentWeightKg.value ?? 75) }))
	.filter((p): p is { date: string; watts: number } => p.watts !== null)
	.sort((a, b) => a.date.localeCompare(b.date)))
const at = (d: string) => parseISO(d).getTime()
const powerReadings = computed(() => powerPoints.value.map(p => ({ x: at(p.date), y: p.watts })))
const powerTrend = computed(() => rollingMedianLine(powerPoints.value, p => p.watts).map(p => ({ x: at(p.date), y: p.value })))

/** Metres climbed, ride by ride, over the last twelve months. */
const climbed = computed(() => {
	const from = subYears(today.value, 1)
	let m = 0
	return bikeSessions.value
		.filter(s => s.date >= from && (s.activity?.total_elevation_gain ?? 0) > 0)
		.sort((a, b) => a.date.getTime() - b.date.getTime())
		.map(s => ({ x: s.date.getTime(), m: (m += s.activity!.total_elevation_gain) }))
})
const climbedTotal = computed(() => climbed.value[climbed.value.length - 1]?.m ?? 0)
const EVEREST_M = 8849
const everests = computed(() => {
	const n = climbedTotal.value / EVEREST_M
	return n < 1 ? `${Math.round(n * 100)}% of Everest` : `${n.toFixed(1)} times Everest`
})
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
				<SectionHead title="Bike fitness" note="power for the same effort, week by week" />
				<section class="stat-panel stat-card">
					<SpreadChart
						:points="powerReadings" :trend="powerTrend" color="var(--color-bike-primary)" :fmt="v => String(Math.round(v))" unit="W"
						:label="refBpm ? `Estimated power at ${refBpm} beats a minute` : 'Estimated power at the same heart rate'" noun="steady ride" better="up"
						:words="['stronger', 'weaker']" :fmt-change="d => `${Math.round(d)} W`" :flat="3"
					/>
					<HowItWorks>
						<p>Each dot is a steady ride, its estimated power rescaled to what you would push at {{ refBpm }} bpm. Power is worked out from speed, climbing and your weight, so wind and drafting add noise: read the trend, not single rides.</p>
					</HowItWorks>
				</section>
			</template>

			<GlassGrid v-if="climbed.length > 1">
				<GlassCard title="Metres climbed in a year" :span="12">
					<template #head><span class="big">{{ Math.round(climbedTotal).toLocaleString() }}<small>m</small></span><span class="up">{{ everests }}</span></template>
					<template #default="s"><EverestPlot v-bind="s" :points="climbed" /></template>
				</GlassCard>
			</GlassGrid>

			<SectionHead title="Kilometres" note="every ride in its week" />
			<section class="stat-panel stat-card">
				<WeekBlocks :weeks="bikeStack" color="var(--color-bike-primary)" unit="km" noun="ride" />
			</section>
			<SectionHead title="This month" note="last 28 days against the 28 before" />
			<MetricChips :metrics="bike.metrics" />

			<div v-if="noHR" class="stat-banner info">
				<span>
					Record rides with a heart rate monitor, or set your max HR in Profile, and power at a
					fixed heart rate starts tracking: the ride metric that shows fitness improving without
					needing a race or a test.
				</span>
			</div>

		</template>
	</div>
</template>
