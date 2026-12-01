<script setup lang="ts">
/**
 * Front and back outlines, each muscle shaded by how much of its weekly target
 * it has had. Tap or hover a muscle for its numbers.
 */
import { computed } from 'vue'
import type { Muscle } from '@/utils/gym'

const props = defineProps<{ muscles: { muscle: Muscle; sets: number; target: [number, number] }[] }>()

const byName = computed(() => new Map(props.muscles.map(m => [m.muscle, m])))
/** Untrained muscles stay faint; the colour deepens up to the bottom of the target. */
const opacity = (m: Muscle) => {
	const x = byName.value.get(m)
	if (!x || !x.sets) return 0.1
	return 0.3 + 0.7 * Math.min(1, x.sets / x.target[0])
}
const label = (m: Muscle) => {
	const x = byName.value.get(m)
	return x ? `${m}: ${x.sets} sets, aim ${x.target[0]}–${x.target[1]}` : m
}

type Shape = { m: Muscle; d: string }
// Two figures side by side: front at x 0–110, back at x 130–240.
const FRONT: Shape[] = [
	{ m: 'shoulders', d: 'M27 46 q-8 3 -9 16 q6 -2 11 -8 z M83 46 q8 3 9 16 q-6 -2 -11 -8 z' },
	{ m: 'chest', d: 'M32 47 q23 -5 23 3 v16 q-12 4 -23 -2 q-4 -8 0 -17 z M78 47 q-23 -5 -23 3 v16 q12 4 23 -2 q4 -8 0 -17 z' },
	{ m: 'biceps', d: 'M18 64 q-4 14 -2 24 h8 q3 -11 2 -24 z M92 64 q4 14 2 24 h-8 q-3 -11 -2 -24 z' },
	{ m: 'core', d: 'M40 70 h30 v34 q-15 6 -30 0 z' },
	{ m: 'adductors', d: 'M48 110 h14 l-4 26 h-6 z' },
	{ m: 'quads', d: 'M36 108 q10 -2 13 4 l-2 46 h-11 q-4 -26 0 -50 z M74 108 q-10 -2 -13 4 l2 46 h11 q4 -26 0 -50 z' },
]
const BACK: Shape[] = [
	{ m: 'shoulders', d: 'M157 46 q-8 3 -9 16 q6 -2 11 -8 z M213 46 q8 3 9 16 q-6 -2 -11 -8 z' },
	{ m: 'rear delts', d: 'M160 50 q4 -4 8 -2 l-2 8 q-4 0 -6 -6 z M210 50 q-4 -4 -8 -2 l2 8 q4 0 6 -6 z' },
	{ m: 'back', d: 'M168 46 q17 -6 34 0 l4 22 q-6 22 -21 30 q-15 -8 -21 -30 z' },
	{ m: 'triceps', d: 'M148 64 q-4 14 -2 24 h8 q3 -11 2 -24 z M222 64 q4 14 2 24 h-8 q-3 -11 -2 -24 z' },
	{ m: 'hamstrings', d: 'M166 116 q10 -2 13 4 l-2 36 h-11 q-3 -20 0 -40 z M204 116 q-10 -2 -13 4 l2 36 h11 q3 -20 0 -40 z' },
	{ m: 'calves', d: 'M167 164 q5 -2 9 0 q2 16 -2 30 h-5 q-4 -14 -2 -30 z M203 164 q-5 -2 -9 0 q-2 16 2 30 h5 q4 -14 2 -30 z' },
]
</script>

<template>
	<svg class="bodymap" viewBox="0 0 240 214" role="img" aria-label="Muscles shaded by this week's training sets">
		<!-- Silhouettes -->
		<g class="outline">
			<g v-for="x in [0, 130]" :key="x" :transform="`translate(${x} 0)`">
				<circle cx="55" cy="22" r="13" />
				<path d="M26 44 q29 -10 58 0 q10 4 10 20 l2 28 q0 6 -6 6 l-4 -22 v16 q-2 14 -6 16 l2 52 q1 30 -4 52 h-12 l-3 -54 l-2 -16 l-2 16 l-3 54 h-12 q-5 -22 -4 -52 l2 -52 q-4 -2 -6 -16 v-16 l-4 22 q-6 0 -6 -6 l2 -28 q0 -16 10 -20 z" />
			</g>
		</g>
		<g class="muscles">
			<path v-for="(s, i) in [...FRONT, ...BACK]" :key="i" :d="s.d" :style="{ opacity: opacity(s.m) }"><title>{{ label(s.m) }}</title></path>
		</g>
		<text x="55" y="211" text-anchor="middle">Front</text>
		<text x="185" y="211" text-anchor="middle">Back</text>
	</svg>
</template>

<style scoped>
.bodymap { width: 100%; max-width: 260px; height: auto; }
.outline { fill: var(--surface-2); stroke: var(--border-strong); stroke-width: 1; }
.muscles path { fill: var(--color-gym-primary); transition: opacity 0.6s; cursor: help; }
.muscles path:hover { stroke: var(--text-color); stroke-width: 1; }
text { font-size: 10px; fill: var(--text-muted); }
</style>
