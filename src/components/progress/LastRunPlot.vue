<script setup lang="ts">
/** The latest run: its route coloured by pace, and every kilometre beside it. */
import { computed } from 'vue'
import { decode } from '@mapbox/polyline'
import { motionOK } from '@/components/charts/motion'
import { kmSplits, routeShape } from '@/utils/progressCards'
import { fmtPace } from '@/utils/vdot'

const props = defineProps<{ w: number; h: number; activity: any }>()

const shape = computed(() => {
	const line = props.activity?.map?.polyline || props.activity?.map?.summary_polyline
	if (!line) return []
	try { return routeShape(decode(line) as [number, number][]) } catch { return [] }
})
const splits = computed(() => kmSplits(props.activity))

const g = computed(() => {
	const s = splits.value, slow = Math.max(...s), span = slow - Math.min(...s) || 1
	const fast = (v: number) => (slow - v) / span
	const tone = (v: number) => `color-mix(in srgb, var(--color-running-primary) ${Math.round(35 + fast(v) * 65)}%, var(--graph-soft))`
	const rw = shape.value.length ? (s.length ? Math.min(props.w * 0.4, 300) : props.w) : 0
	const R = Math.min(rw, props.h) * 0.44
	const at = shape.value.map(([x, y]) => `${(rw / 2 + x * R).toFixed(1)},${(props.h / 2 + y * R).toFixed(1)}`)
	// shortcut: assumes route points are evenly spaced, fine for a glance; use distance streams if colours must match the ground.
	const cut = (k: number) => Math.round((k / s.length) * (at.length - 1))
	const bx = rw ? rw + 18 : 0, step = (props.w - bx) / Math.max(1, s.length), b = Math.min(step * 0.82, 46), H = props.h - 24
	const best = s.indexOf(Math.min(...s))
	return {
		bx, b, route: at.length ? `M${at.join('L')}` : '',
		segments: at.length ? s.map((v, k) => ({ d: `M${at.slice(cut(k), cut(k + 1) + 1).join('L')}`, c: tone(v) })) : [],
		bars: s.map((v, k) => { const y = (0.3 + fast(v) * 0.7) * (H - 24); return { x: bx + k * step + (step - b) / 2, y: H - y, h: y, c: tone(v), best: k === best } }),
	}
})
</script>

<template>
	<svg role="img" :aria-label="splits.length ? `Pace per kilometre: ${splits.map(fmtPace).join(', ')}` : 'Route of the run'">
		<path v-if="g.route" :d="g.route" fill="none" stroke="var(--surface-2)" stroke-width="16" stroke-linejoin="round" stroke-linecap="round" />
		<path v-if="g.route && !g.segments.length" class="draw" pathLength="1" :d="g.route" fill="none" stroke="var(--color-running-primary)" stroke-width="5" stroke-linejoin="round" />
		<path v-for="(s, k) in g.segments" :key="k" class="fade" :style="{ '--d': `${0.2 + k * 0.05}s` }" :d="s.d" fill="none" :stroke="s.c" stroke-width="7" stroke-linejoin="round" :data-t="`Km ${k + 1}, ${fmtPace(splits[k])}`" />
		<circle v-if="g.route && motionOK" r="7" fill="var(--text-color)" stroke="var(--primary-color)" stroke-width="3" opacity="0">
			<animate attributeName="opacity" values="0;1;1;0" dur="8s" begin="1.4s" /><animateMotion dur="8s" begin="1.4s" :path="g.route" />
		</circle>
		<rect v-for="(r, k) in g.bars" :key="`b${k}`" class="grow" :style="{ '--d': `${0.2 + k * 0.05}s`, fill: r.c }" :x="r.x" :y="r.y" :width="g.b" :height="r.h" :rx="Math.min(7, g.b / 2)" :data-t="`Km ${k + 1}, ${fmtPace(splits[k])}`" />
		<template v-for="(r, k) in g.bars" :key="`t${k}`"><text v-if="r.best && splits.length > 1" class="strong" :x="Math.min(w - 20, r.x + g.b / 2)" :y="r.y - 8" text-anchor="middle">{{ fmtPace(splits[k]) }}</text></template>
		<template v-if="splits.length > 1">
			<text :x="g.bx" :y="h - 4">Km 1, {{ fmtPace(splits[0]) }}</text>
			<text v-if="w - g.bx > 230" :x="w" :y="h - 4" text-anchor="end">Km {{ splits.length }}, {{ fmtPace(splits[splits.length - 1]) }}</text>
		</template>
	</svg>
</template>
