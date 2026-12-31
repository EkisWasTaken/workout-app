<script setup lang="ts">
/** The week as seven days, each session drawn small, with a circle to tick it off or untick it. */
import { computed } from 'vue'
import { NIcon } from 'naive-ui'
import { CheckmarkOutline } from '@vicons/ionicons5'
import { addDays, format } from 'date-fns'
import SessionShape from '@/components/SessionShape.vue'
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
	<div class="wc-wrap">
	<ol class="wc">
		<li v-for="d in days" :key="d.key" class="wc-day" :class="{ today: d.isToday }">
			<span class="wc-date">{{ d.label }}</span>
			<ul class="wc-list">
				<li v-if="!d.sessions.length" class="wc-none">Rest</li>
				<li v-for="w in d.sessions" :key="w.id" class="wc-row"
					:class="{ done: w.isCompleted === 1, missed: d.past && w.isCompleted !== 1 }"
					:style="{ '--c': getSportColor(sportOf(w)) }">
					<router-link :to="`/workout/${w.id}`" class="wc-shape" tabindex="-1" aria-hidden="true">
						<SessionShape :workout="w" :style="{ '--tag-color': getSportColor(sportOf(w)) }" />
					</router-link>
					<router-link :to="`/workout/${w.id}`" class="wc-name">{{ w.name }}</router-link>
					<span class="wc-detail">{{ detail(w) }}</span>
					<button type="button" class="wc-check" :disabled="busyId !== null" :aria-pressed="w.isCompleted === 1"
						:aria-label="action(w)" :title="action(w)" @click="emit('toggle', w)">
						<span class="wc-circle"><n-icon v-if="w.isCompleted === 1" :component="CheckmarkOutline" /></span>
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
.wc { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; }
.wc-day { padding: 10px; border-radius: 16px; background: var(--surface-2); }
.wc-day.today { box-shadow: inset 0 0 0 2px var(--primary-color); }
.wc-date { font-size: 0.86rem; font-weight: 650; color: var(--text-secondary); }
.wc-day.today .wc-date { color: var(--primary-color); }
.wc-none { padding: 14px 0; font-size: 0.86rem; color: var(--text-muted); }
.wc-row { display: grid; grid-template-columns: minmax(0, 1fr) 44px; align-items: center; margin-top: 10px; }
.wc-row + .wc-row { padding-top: 10px; border-top: 1px solid var(--border-color); }
.wc-shape { grid-column: 1 / -1; min-height: 40px; margin-bottom: 6px; }
.wc-row.missed .wc-shape { opacity: 0.45; }
.wc-name { font-size: 0.9rem; font-weight: 650; line-height: 1.25; color: var(--text-color); overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
.wc-detail { grid-column: 1; font-size: 0.8rem; color: var(--text-muted); }
/* A 44px target around a 26px circle: easy to hit with a thumb. */
.wc-check { grid-column: 2; grid-row: 2 / span 2; justify-self: end; margin-right: -9px; width: 44px; height: 44px; display: grid; place-items: center; background: none; border: none; padding: 0; cursor: pointer; }
.wc-check:disabled { cursor: progress; }
.wc-circle { width: 26px; height: 26px; box-sizing: border-box; border-radius: 50%; border: 2px solid var(--c); display: grid; place-items: center; font-size: 1rem; color: var(--background-color); transition: background 0.2s; }
.wc-check:hover .wc-circle { background: color-mix(in srgb, var(--c) 25%, transparent); }
.wc-check:focus-visible { outline: 2px solid var(--primary-color); border-radius: 50%; }
.wc-row.done .wc-circle { background: var(--c); animation: wc-pop 0.35s ease-out; }
@keyframes wc-pop { 50% { transform: scale(1.25); } }
.wc-row.missed .wc-circle { border-style: dashed; }

/* Too narrow for seven columns: a row per session, its shape on the right. */
@container (max-width: 860px) {
	.wc { grid-template-columns: minmax(0, 1fr); gap: 0; }
	.wc-day { display: grid; grid-template-columns: 58px minmax(0, 1fr); padding: 4px 0; border-radius: 0; background: none; border-top: 1px solid var(--border-color); }
	.wc-day:first-child { border-top: none; }
	.wc-day.today { box-shadow: none; }
	.wc-date { padding-top: 15px; }
	.wc-row { grid-template-columns: minmax(0, 1fr) minmax(70px, 32%) 44px; column-gap: 12px; margin-top: 0; min-height: 52px; }
	.wc-row + .wc-row { padding-top: 0; }
	.wc-shape { grid-column: 2; grid-row: 1 / span 2; min-height: 0; margin: 0; }
	.wc-shape :deep(.shape) { --h: 32px; }
	.wc-name { grid-column: 1; align-self: end; display: block; white-space: nowrap; text-overflow: ellipsis; }
	.wc-detail { align-self: start; }
	.wc-check { grid-column: 3; grid-row: 1 / span 2; }
}
@media (prefers-reduced-motion: reduce) { .wc-row.done .wc-circle { animation: none; } }
</style>
