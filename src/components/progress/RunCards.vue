<script setup lang="ts">
/** The latest recorded run and your fastest times ever: on Progress and on Running. */
import { computed } from 'vue'
import { format } from 'date-fns'
import GlassCard from './GlassCard.vue'
import LastRunPlot from './LastRunPlot.vue'
import BibsPlot from './BibsPlot.vue'
import { activities, activityIndex, workouts } from '@/stats'
import { resolveActivity } from '@/utils/workoutSport'
import { actDate } from '@/utils/progress'
import { activitySport } from '@/utils/activityStats'
import { kmSplits, personalBests } from '@/utils/progressCards'

const lastRun = computed(() => activities.value
	.filter(a => activitySport(a) === 'run' && (kmSplits(a).length || a.map?.polyline || a.map?.summary_polyline))
	.sort((a, b) => actDate(b).getTime() - actDate(a).getTime())[0] ?? null)
/** The page is the session's, so a recording without one has nowhere to lead. */
const session = computed(() => workouts.value.find(w => resolveActivity(w, activityIndex.value) === lastRun.value))
const bests = computed(() => personalBests(activities.value))
</script>

<template>
	<GlassCard v-if="lastRun" title="Latest run" :span="8" :to="session && { name: 'WorkoutDetail', params: { id: session.id } }">
		<template #head>
			<span class="big">{{ (lastRun.distance / 1000).toFixed(1) }}<small>km</small></span>
			<span class="flat">{{ format(actDate(lastRun), 'EEEE d MMMM') }}</span>
		</template>
		<template #default="s"><LastRunPlot v-bind="s" :activity="lastRun" /></template>
	</GlassCard>
	<GlassCard v-if="bests.length" title="Personal bests" v-slot="s"><BibsPlot v-bind="s" :bests="bests" /></GlassCard>
</template>
