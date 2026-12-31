<script setup lang="ts">
/** The week as seven days with a tile per session: filled once done, tinted while planned, dashed if missed. */
import { computed } from 'vue'
import { NIcon } from 'naive-ui'
import { CheckmarkOutline } from '@vicons/ionicons5'
import { addDays, format } from 'date-fns'
import { SPORT_LABELS, type SportType } from '@/utils/workouts'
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
	<div class="wc-wrap">
	<ol class="wc">
		<li v-for="d in days" :key="d.key" class="wc-day" :class="{ today: d.isToday }">
			<span class="wc-date">{{ d.label }}</span>
			<ul class="wc-list">
				<li v-if="!d.sessions.length" class="wc-none">Rest</li>
				<li v-for="w in d.sessions" :key="w.id" class="wc-row"
					:class="{ done: w.isCompleted === 1, missed: d.past && w.isCompleted !== 1 }"
					:style="{ '--c': `var(--color-${sportOf(w)}-primary)` }">
					<router-link :to="`/workout/${w.id}`" class="wc-name">{{ w.name }}</router-link>
					<span class="wc-detail">{{ detail(w) }}</span>
					<button type="button" class="wc-check" :disabled="busyId !== null" :aria-pressed="w.isCompleted === 1"
						:aria-label="action(w)" :title="action(w)" @click="emit('toggle', w)">
						<span class="wc-circle"><n-icon :component="CheckmarkOutline" /></span>
					</button>
				</li>
			</ul>
		</li>
	</ol>
	</div>
</template>

<style scoped>
.wc-wrap { container-type: inline-size; }
.wc, .wc-list { list-style: none; margin: 0; padding: 0; }
.wc { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px; margin: 0 -7px; }
.wc-list { display: grid; gap: 6px; }
.wc-date { display: block; margin-bottom: 7px; font-size: 0.88rem; font-weight: 650; color: var(--text-secondary); }
.wc-day { box-sizing: border-box; padding: 9px 7px 7px; border-radius: 18px; }
.wc-day.today { background: var(--surface-elevated); }
.wc-day.today .wc-date { color: var(--primary-color); font-weight: 750; }
.wc-none { padding: 6px 0; font-size: 0.9rem; color: var(--text-muted); }
.wc-row { --ink: var(--text-color); position: relative; display: grid; grid-template-columns: minmax(0, 1fr) 40px; align-content: center; min-height: 60px; box-sizing: border-box; padding: 8px 2px 8px 12px; border-radius: 14px; border: 2px solid color-mix(in srgb, var(--c) 75%, transparent); background: color-mix(in srgb, var(--c) 26%, var(--surface-color)); color: var(--ink); transition: transform 0.15s, box-shadow 0.15s; }
.wc-row:hover { transform: translateY(-2px); box-shadow: 0 6px 16px rgba(0, 0, 0, 0.28); }
.wc-row.done { --ink: var(--background-color); background: var(--c); }
.wc-row.missed { --ink: var(--text-secondary); background: none; border: 2px dashed color-mix(in srgb, var(--text-muted) 70%, transparent); }
.wc-name { font-size: 0.92rem; font-weight: 700; line-height: 1.2; color: inherit; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
/* The whole tile opens the session; the circle sits above it. */
.wc-name::after { content: ''; position: absolute; inset: 0; border-radius: inherit; }
.wc-detail { grid-column: 1; margin-top: 2px; font-size: 0.84rem; font-weight: 550; }
.wc-check { position: relative; grid-column: 2; grid-row: 1 / span 2; align-self: center; width: 40px; height: 44px; display: grid; place-items: center; background: none; border: none; padding: 0; cursor: pointer; }
.wc-check:disabled { cursor: progress; }
.wc-circle { width: 24px; height: 24px; box-sizing: border-box; border-radius: 50%; border: 2px solid var(--c); display: grid; place-items: center; font-size: 0.95rem; color: color-mix(in srgb, var(--c) 60%, transparent); transition: background 0.2s, color 0.2s; }
.wc-check:hover .wc-circle { background: var(--c); color: var(--background-color); }
.wc-check:focus-visible { outline: 2px solid var(--primary-color); border-radius: 50%; }
.wc-row.done .wc-circle { background: var(--ink); border-color: var(--ink); color: var(--c); animation: wc-pop 0.35s ease-out; }
@keyframes wc-pop { 50% { transform: scale(1.25); } }

/* Too narrow for seven columns: the days run down the page. */
@container (max-width: 860px) {
	.wc { grid-template-columns: minmax(0, 1fr); gap: 5px; }
	.wc-list { gap: 5px; }
	.wc { margin: 0; }
	.wc-day { display: grid; grid-template-columns: 56px minmax(0, 1fr); padding: 0; }
	.wc-day.today { margin: 0 -6px; padding: 6px; }
	.wc-date { margin: 0; padding-top: 12px; }
	.wc-none { padding: 11px 0; }
	.wc-row { grid-template-columns: minmax(0, 1fr) auto 44px; align-items: center; column-gap: 10px; min-height: 44px; padding: 0 0 0 12px; border-width: 1px; }
	.wc-name { display: block; white-space: nowrap; text-overflow: ellipsis; }
	.wc-detail { grid-column: 2; margin: 0; }
	.wc-check { grid-column: 3; grid-row: 1; width: 44px; }
}
@media (prefers-reduced-motion: reduce) { .wc-row.done .wc-circle { animation: none; } }
</style>
