<script setup lang="ts">
/** Fastest time ever at each distance, pinned up as race numbers. */
import { computed } from 'vue'
import { format, parseISO } from 'date-fns'
import { fmtTime } from '@/utils/vdot'

const props = defineProps<{ w: number; h: number; bests: { km: string; secs: number; date: string }[] }>()
const g = computed(() => {
	const n = props.bests.length, stacked = n < 3
	// One or two stand full width under each other; more share the width.
	const w = stacked ? props.w : (props.w - 12 * (n - 1)) / n, h = stacked ? Math.min(118, (props.h - 12 * (n - 1)) / n) : Math.min(props.h, 150)
	return { w, h, band: Math.min(30, h * 0.3), rows: props.bests.map((b, i) => ({ ...b, time: fmtTime(b.secs), x: stacked ? 0 : i * (w + 12), y: stacked ? i * (h + 12) : 0, set: b.date ? format(parseISO(b.date.slice(0, 10)), 'MMMM yyyy') : '' })) }
})
/** As big as the bib allows: about 0.62 of the size per character at this width. */
const size = (t: string) => Math.min(g.value.h * 0.42, (g.value.w - 34) / (t.length * 0.64))
</script>

<template>
	<svg role="img" :aria-label="bests.map(b => `${b.km} km in ${fmtTime(b.secs)}`).join(', ')">
		<g v-for="(b, i) in g.rows" :key="b.km" :transform="`translate(${b.x},${b.y})`"><g class="pop" :style="{ '--d': `${0.1 + i * 0.14}s` }">
			<rect :width="g.w" :height="g.h" rx="10" fill="var(--text-color)" />
			<path :d="`M0,${g.band}V10a10,10 0 0 1 10,-10H${g.w - 10}a10,10 0 0 1 10,10V${g.band}Z`" fill="var(--color-running-primary)" />
			<circle v-for="[cx, cy] in [[10, 10], [g.w - 10, 10], [10, g.h - 10], [g.w - 10, g.h - 10]]" :key="`${cx}-${cy}`" :cx="cx" :cy="cy" r="3.4" fill="var(--surface-color)" />
			<text class="ink" :x="g.w / 2" :y="g.band / 2 + 5.5" text-anchor="middle" style="font-size: 15px">{{ b.km }} km</text>
			<text class="ink time" :x="g.w / 2" :y="g.band + (g.h - g.band - 16) / 2 + size(b.time) * 0.34" text-anchor="middle" :style="{ fontSize: `${size(b.time)}px` }">{{ b.time }}</text>
			<text class="ink small" :x="g.w / 2" :y="g.h - 9" text-anchor="middle">{{ b.set }}</text>
		</g></g>
	</svg>
</template>

<style scoped>
.ink { fill: var(--background-color) !important; font-weight: 750 !important; }
.time { font-weight: 850 !important; font-stretch: 115%; letter-spacing: -0.04em; }
.small { font-size: 12px !important; font-weight: 600 !important; }
</style>
