<script setup lang="ts">
/** Every session this week with a circle to tick it off, or untick it. */
import { computed } from 'vue'
import { NIcon } from 'naive-ui'
import { CheckmarkOutline } from '@vicons/ionicons5'
import { addDays, format } from 'date-fns'
import { getSportColor, SPORT_LABELS, type SportType } from '@/utils/workouts'
import type { Workout } from '@/types'

const props = defineProps<{
	workouts: Workout[]
	weekStart: Date
	today: string
	sportOf: (w: Workout) => SportType
	kmOf: (w: Workout) => number | undefined
	busyId: number | null
}>()
const emit = defineEmits<{ toggle: [w: Workout] }>()

const days = computed(() => Array.from({ length: 7 }, (_, i) => {
	const d = addDays(props.weekStart, i)
	const key = format(d, 'yyyy-MM-dd')
	return {
		key,
		label: format(d, 'EEE d'),
		isToday: key === props.today,
		past: key < props.today,
		sessions: props.workouts.filter(w => w.date === key && props.sportOf(w) !== 'rest'),
	}
}))

const detail = (w: Workout) => {
	const km = props.kmOf(w)
	if (km) return `${Math.round(km * 10) / 10} km`
	if (w.isCompleted === 1 && w.totalWeightLifted) return `${w.totalWeightLifted.toLocaleString()} kg`
	return w.duration ? `${w.duration} min` : SPORT_LABELS[props.sportOf(w)]
}

const action = (w: Workout) => w.isCompleted === 1 ? `Untick ${w.name}`
	: w.date > props.today ? `Done early: move ${w.name} to today and tick it off` : `Tick off ${w.name}`
</script>

<template>
	<ol class="wc">
		<li v-for="d in days" :key="d.key" class="wc-day" :class="{ today: d.isToday }">
			<span class="wc-date">{{ d.label }}</span>
			<ul class="wc-list">
				<li v-if="!d.sessions.length" class="wc-none">Rest</li>
				<li v-for="w in d.sessions" :key="w.id" class="wc-row"
					:class="{ done: w.isCompleted === 1, missed: d.past && w.isCompleted !== 1 }"
					:style="{ '--c': getSportColor(sportOf(w)) }">
					<button type="button" class="wc-check" :disabled="busyId !== null" :aria-pressed="w.isCompleted === 1"
						:aria-label="action(w)" :title="action(w)" @click="emit('toggle', w)">
						<span class="wc-circle"><n-icon v-if="w.isCompleted === 1" :component="CheckmarkOutline" /></span>
					</button>
					<router-link :to="`/workout/${w.id}`" class="wc-name">{{ w.name }}</router-link>
					<span class="wc-detail">{{ detail(w) }}</span>
				</li>
			</ul>
		</li>
	</ol>
</template>

<style scoped>
.wc, .wc-list { list-style: none; margin: 0; padding: 0; }
.wc-day { display: grid; grid-template-columns: 52px minmax(0, 1fr); align-items: start; gap: 6px; padding: 3px 0; border-top: 1px solid var(--border-color); }
.wc-day:first-child { border-top: none; }
.wc-date { font-size: 0.76rem; font-weight: 600; color: var(--text-muted); padding-top: 13px; }
.wc-day.today .wc-date { color: var(--primary-color); }
.wc-none { font-size: 0.78rem; color: var(--text-muted); padding: 12px 0 12px 8px; }
.wc-row { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; align-items: center; gap: 4px; }
/* A 44px target around a 24px circle: easy to hit with a thumb. */
.wc-check { width: 44px; height: 44px; display: grid; place-items: center; background: none; border: none; padding: 0; cursor: pointer; }
.wc-check:disabled { cursor: progress; }
.wc-circle { width: 24px; height: 24px; border-radius: 50%; border: 2px solid var(--c); display: grid; place-items: center; font-size: 0.95rem; color: var(--background-color); transition: background 0.2s, transform 0.2s; }
.wc-check:hover .wc-circle { background: color-mix(in srgb, var(--c) 25%, transparent); }
.wc-check:focus-visible { outline: 2px solid var(--primary-color); border-radius: 50%; }
.wc-row.done .wc-circle { background: var(--c); animation: wc-pop 0.35s ease-out; }
@keyframes wc-pop { 50% { transform: scale(1.3); } }
.wc-row.missed .wc-circle { border-style: dashed; }
.wc-name { font-size: 0.9rem; font-weight: 600; color: var(--text-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wc-row.done .wc-name { color: var(--text-muted); }
.wc-detail { font-size: 0.78rem; color: var(--text-muted); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { .wc-row.done .wc-circle { animation: none; } }
</style>
