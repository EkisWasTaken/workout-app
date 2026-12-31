<script setup lang="ts">
/** The next seven days, a block per session as tall as it is long. A day opens its session. */
import { computed } from 'vue'
import { addDays, format } from 'date-fns'
import { kmOf, sportOf, today, workouts } from '@/stats'
import type { Workout } from '@/types'

defineProps<{ w: number; h: number }>()

/** Minutes, or a guess from the distance when no time is planned. */
const minutes = (w: Workout) => w.duration || (kmOf(w) ?? w.distance ?? 0) * (sportOf(w) === 'bike' ? 2.2 : 6) || 45

const days = computed(() => Array.from({ length: 7 }, (_, i) => {
	const d = addDays(today.value, i), date = format(d, 'yyyy-MM-dd')
	const list = workouts.value.filter(w => w.date.slice(0, 10) === date && sportOf(w) !== 'rest')
	const km = list.reduce((s, w) => s + (kmOf(w) ?? w.distance ?? 0), 0)
	return {
		date, day: i ? format(d, 'EEE') : 'Today', now: !i, list, done: list.length > 0 && list.every(w => w.isCompleted === 1),
		name: list.map(w => w.name).join(' and ') || 'Rest', km: km ? `${Math.round(km)} km` : '',
	}
}))
const most = computed(() => Math.max(60, ...days.value.map(d => d.list.reduce((s, w) => s + minutes(w), 0))))
</script>

<template>
	<ul class="fit week">
		<li v-for="d in days" :key="d.date">
			<router-link :to="d.list[0] ? { name: 'WorkoutDetail', params: { id: d.list[0].id } } : { name: 'Schedule' }" class="day" :class="{ now: d.now, rest: !d.list.length }">
				<span class="name">{{ d.day }}</span>
				<span class="shapes" aria-hidden="true">
					<i v-for="w in d.list" :key="w.id" :style="{ height: `${(minutes(w) / most) * 100}%`, '--c': `var(--color-${sportOf(w)}-primary)` }" />
				</span>
				<span class="what">{{ d.name }}</span>
				<span class="km">{{ d.done ? 'Done' : d.km }}</span>
			</router-link>
		</li>
	</ul>
</template>

<style scoped>
.week { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(122px, 1fr); gap: 4px; margin: 0; padding: 0; list-style: none; overflow-x: auto !important; scrollbar-width: none; scroll-snap-type: x proximity; }
li { min-width: 0; scroll-snap-align: start; }
.day { display: flex; flex-direction: column; gap: 5px; height: 100%; box-sizing: border-box; padding: 12px; border-radius: 14px; color: var(--text-secondary); text-decoration: none; font-size: 0.86rem; font-weight: 600; transition: background 0.2s; }
.day:hover { background: var(--surface-2); }
.now { background: var(--surface-2); }
.name { font-size: 1.05rem; font-weight: 750; color: var(--text-color); }
/* The blocks stand on one line across the week. */
.shapes { flex: 1; min-height: 0; display: flex; flex-direction: column-reverse; gap: 3px; border-bottom: 2px solid var(--border-strong); padding-bottom: 3px; }
.shapes i { flex: none; min-height: 8px; box-sizing: border-box; border-radius: 8px; background: var(--c); }
.what { color: var(--text-color); font-weight: 700; line-height: 1.25; min-height: 2.5em; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.rest .what { color: var(--text-muted); font-weight: 600; }
.km { min-height: 1.3em; }
</style>
