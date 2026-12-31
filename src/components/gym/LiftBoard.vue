<script setup lang="ts">
/** Every lift you log: its estimated one-rep max now, how far it has come, and a step for each session. */
import { computed, ref } from 'vue'
import TrendSpark from '@/components/stats/TrendSpark.vue'
import CountUp from '@/components/stats/CountUp.vue'
import type { ExerciseProgress } from '@/utils/gym'

const props = defineProps<{ lifts: ExerciseProgress[] }>()
const FEW = 6
const all = ref(false)
const shown = computed(() => (all.value ? props.lifts : props.lifts.slice(0, FEW)).map(l => {
	const now = l.trend[l.trend.length - 1], diff = Math.round((now - l.first) * 10) / 10
	return { ...l, now, diff, say: l.sessions < 2 ? 'First session' : diff > 0 ? `Up ${diff} kg` : diff < 0 ? `Down ${-diff} kg` : 'Holding' }
}))
</script>

<template>
	<div>
		<ul class="lb">
			<li v-for="l in shown" :key="l.name">
				<span class="name">{{ l.name }}</span>
				<span class="now"><CountUp :value="String(l.now)" /><small>kg</small></span>
				<span class="say" :class="{ up: l.diff > 0 }">{{ l.say }}</span>
				<TrendSpark v-if="l.trend.length > 1" class="steps" :values="l.trend" :labels="l.trend.map(v => `${v} kg`)" :direction="l.diff > 0 ? 'improving' : 'holding'" :height="84" />
				<span class="last">Last top set {{ l.last.kg }} kg × {{ l.last.reps }}</span>
			</li>
		</ul>
		<button v-if="lifts.length > FEW" type="button" class="more" @click="all = !all">{{ all ? 'Show fewer' : `Show all ${lifts.length} lifts` }}</button>
	</div>
</template>

<style scoped>
.lb { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 30px 34px; }
.lb li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; min-width: 0; }
.name { grid-column: 1 / -1; font-weight: 700; }
.now { font-size: 2.3rem; font-weight: 800; font-stretch: 112%; letter-spacing: -0.045em; line-height: 1.15; }
.now small { margin-left: 4px; font-size: 1rem; font-weight: 600; font-stretch: 100%; letter-spacing: 0; color: var(--text-secondary); }
.say { font-size: 0.9rem; font-weight: 700; color: var(--text-secondary); }
.say.up { color: var(--success-color); }
/* A lift's steps wear the gym's colour; better or worse is said in words beside the number. */
.steps { grid-column: 1 / -1; margin-top: 14px; --s: var(--color-gym-primary) !important; }
.last { grid-column: 1 / -1; margin-top: 10px; font-size: 0.84rem; color: var(--text-secondary); }
.more { min-height: 44px; margin-top: 14px; padding: 0; border: 0; background: none; font: inherit; font-weight: 650; color: var(--primary-color); cursor: pointer; }
</style>
