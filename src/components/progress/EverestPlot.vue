<script setup lang="ts">
/** Metres climbed over a year, a step for each month, beside Everest at the same scale. */
import { computed } from 'vue'
import { addMonths, format, startOfMonth } from 'date-fns'

const props = defineProps<{ w: number; h: number; /** Running total, oldest first. */ points: { x: number; m: number }[] }>()
const EVEREST = 8849
/** The mountain in steps, as shares of its height. */
const PEAK = [0.22, 0.4, 0.5, 0.74, 1, 0.82, 0.62, 0.42, 0.24]

const g = computed(() => {
	const H = props.h - 24, last = props.points[props.points.length - 1], top = Math.max(EVEREST, last.m)
	const y = (m: number) => H - (m / top) * (H - 26), first = startOfMonth(props.points[0].x)
	const months: { t: Date; m: number; got: number }[] = []
	for (let t = first; t.getTime() <= last.x; t = addMonths(t, 1)) {
		const to = addMonths(t, 1).getTime(), upTo = props.points.filter(p => p.x < to)
		const m = upTo[upTo.length - 1].m
		months.push({ t, m, got: m - (months[months.length - 1]?.m ?? 0) })
	}
	const left = props.w * 0.56, cw = left / months.length, start = props.w * 0.64, pw = (props.w - start) / PEAK.length
	return {
		H, cw, pw, total: last.m, evY: y(EVEREST), evX: start + 4.5 * pw,
		steps: months.map((k, i) => ({ ...k, i, x: i * cw, y: y(k.m), new: Math.max(k.got ? 3 : 0, y(k.m - k.got) - y(k.m)), tick: format(k.t, 'MMM'), label: cw > 30 || i % 3 === 0 })),
		rock: PEAK.map((s, i) => ({ x: start + i * pw, y: y(EVEREST * s), snow: Math.max(0, y(EVEREST * 0.78) - y(EVEREST * s)) })),
	}
})
</script>

<template>
	<svg role="img" :aria-label="`${Math.round(g.total).toLocaleString()} metres climbed; Everest is 8,849`">
		<g v-for="(r, i) in g.rock" :key="i" class="grow" :style="{ '--d': `${i * 0.04}s` }">
			<rect :x="r.x" :y="r.y" :width="g.pw - 3" :height="g.H - r.y" rx="6" fill="var(--graph-soft)" />
			<rect v-if="r.snow" :x="r.x" :y="r.y" :width="g.pw - 3" :height="r.snow" rx="6" fill="var(--text-color)" />
		</g>
		<g v-for="s in g.steps" :key="s.i" class="grow" :style="{ '--d': `${0.2 + s.i * 0.05}s` }" :data-t="`${format(s.t, 'MMMM')}: ${Math.round(s.got).toLocaleString()} m, ${Math.round(s.m).toLocaleString()} m in all`">
			<rect :x="s.x" :y="s.y" :width="g.cw - 4" :height="g.H - s.y" :rx="Math.min(6, g.cw / 4)" fill="var(--graph-soft)" />
			<rect v-if="s.new" :x="s.x" :y="s.y" :width="g.cw - 4" :height="s.new" :rx="Math.min(6, g.cw / 4, s.new / 2)" fill="var(--color-bike-primary)" />
		</g>
		<g class="fade">
			<text v-for="s in g.steps.filter(k => k.label)" :key="s.i" :x="s.x" :y="h - 4">{{ s.tick }}</text>
			<text class="strong" :x="g.evX" :y="g.evY - 9" text-anchor="middle">8,849 m</text><text :x="g.evX" :y="h - 4" text-anchor="middle">Everest</text>
		</g>
	</svg>
</template>
