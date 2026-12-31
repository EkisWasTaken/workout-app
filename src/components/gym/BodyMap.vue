<script setup lang="ts">
/**
 * Front and back figures built from rounded segments, each muscle shaded by how
 * much of its weekly target it has had. Tap or hover a segment for its numbers.
 */
import { computed } from 'vue'
import type { Muscle } from '@/utils/gym'

const props = defineProps<{ muscles: { muscle: Muscle; sets: number; target: [number, number] }[] }>()

const byName = computed(() => new Map(props.muscles.map(m => [m.muscle, m])))
/** None: outline only. Some: light. Target reached: full colour. */
const level = (m: Muscle | null) => {
	const x = m ? byName.value.get(m) : undefined
	if (!x || !x.sets) return 0
	return Math.min(1, x.sets / x.target[0])
}
const label = (m: Muscle | null, part: string) => {
	const x = m ? byName.value.get(m) : undefined
	return x ? `${part}: ${x.sets} sets done this week, aim ${x.target[0]}–${x.target[1]}` : part
}

type Seg = { m: Muscle | null; part: string; x: number; y: number; w: number; h: number; r?: number }
const pair = (m: Muscle | null, part: string, x: number, y: number, w: number, h: number, r?: number): Seg[] =>
	[{ m, part, x, y, w, h, r }, { m, part, x: 100 - x - w, y, w, h, r }]

// One 100-wide figure; the back view is drawn 120 to the right.
const FRONT: Seg[] = [
	...pair('shoulders', 'Shoulders', 16, 30, 16, 16, 8),
	...pair('chest', 'Chest', 33, 30, 16, 20, 6),
	{ m: 'core', part: 'Core', x: 36, y: 52, w: 28, h: 30, r: 7 },
	...pair('biceps', 'Biceps', 15, 48, 12, 25, 6),
	...pair(null, 'Forearm', 13, 75, 11, 25, 5.5),
	{ m: 'adductors', part: 'Adductors', x: 45, y: 85, w: 10, h: 20, r: 4 },
	...pair('quads', 'Quads', 31, 85, 13, 46, 6.5),
	...pair(null, 'Shin', 32, 134, 11, 40, 5.5),
]
const BACK: Seg[] = [
	...pair('shoulders', 'Shoulders', 16, 30, 16, 16, 8),
	...pair('rear delts', 'Rear delts', 25, 32, 8, 10, 4),
	{ m: 'back', part: 'Back', x: 34, y: 30, w: 32, h: 34, r: 9 },
	{ m: null, part: 'Lower back', x: 38, y: 66, w: 24, h: 16, r: 6 },
	...pair('triceps', 'Triceps', 15, 48, 12, 25, 6),
	...pair(null, 'Forearm', 13, 75, 11, 25, 5.5),
	{ m: null, part: 'Glutes', x: 33, y: 85, w: 34, h: 18, r: 8 },
	...pair('hamstrings', 'Hamstrings', 31, 105, 13, 27, 6.5),
	...pair('calves', 'Calves', 32, 135, 11, 38, 5.5),
]
</script>

<template>
	<svg class="bodymap" viewBox="0 0 220 200" role="img" aria-label="Muscles shaded by this week's training sets">
		<g v-for="(fig, i) in [FRONT, BACK]" :key="i" :transform="`translate(${i * 120} 0)`">
			<circle cx="50" cy="14" r="10" class="neutral" />
			<rect v-for="(s, j) in fig" :key="j" :x="s.x" :y="s.y" :width="s.w" :height="s.h" :rx="s.r ?? 5"
				:class="s.m ? 'muscle' : 'neutral'" :style="s.m ? { '--l': level(s.m) } : undefined">
				<title>{{ label(s.m, s.part) }}</title>
			</rect>
			<text x="50" y="194" text-anchor="middle">{{ i ? 'Back' : 'Front' }}</text>
		</g>
	</svg>
</template>

<style scoped>
.bodymap { width: 100%; max-width: 280px; height: auto; display: block; }
.neutral { fill: var(--surface-2); stroke: var(--border-color); stroke-width: 0.8; }
/* Unworked muscles keep an outline in the gym colour; worked ones fill towards it. */
.muscle {
	fill: color-mix(in srgb, var(--color-gym-primary) calc(var(--l) * 100%), var(--surface-2));
	stroke: color-mix(in srgb, var(--color-gym-primary) 55%, transparent);
	stroke-width: 0.8;
	cursor: help;
	transition: fill 0.5s;
}
.muscle:hover { stroke: var(--text-color); stroke-width: 1.2; }
text { font-size: 9px; fill: var(--text-muted); }
</style>
