<script setup lang="ts">
/**
 * A value week by week: the capsule spans that week's readings, the bar in it is
 * where the trend stood. A long capsule is a week of mixed readings, not a change.
 */
import { computed, watch } from 'vue'
import { format } from 'date-fns'
import { monthMarks, spreadColumns, spreadDomain, weekColumns, type SpreadColumn } from '@/utils/weekGraphs'
import { useScrub } from './scrub'

const props = defineProps<{
	w: number; h: number
	points: { x: number; y: number }[]
	/** The smoothed line through the readings. */
	trend: { x: number; y: number | null }[]
	from: number; to: number
	color: string
	fmt: (v: number) => string
	/** Lower is better, so draw it higher. */
	flip?: boolean
	goal?: number | null
	label: string
}>()
const emit = defineEmits<{ read: [c: SpreadColumn | null] }>()

const TOP = 24, BOTTOM = 24
const cols = computed(() => spreadColumns(props.points, props.trend, weekColumns(props.from, props.to, Math.floor(props.w / 15))))
const { at, on } = useScrub(() => cols.value.length)

const g = computed(() => {
	const c = cols.value, cw = props.w / c.length, pw = Math.min(cw * 0.7, 26), base = props.h - BOTTOM
	const [lo, hi] = spreadDomain(c, props.goal == null ? [] : [props.goal])
	const y = (v: number) => {
		const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)))
		return TOP + pw / 2 + (props.flip ? t : 1 - t) * (base - TOP - pw)
	}
	const known = c.map((k, i) => (k.mid === null ? -1 : i)).filter(i => i >= 0)
	const rows = c.map((k, i) => {
		const x = (i + 0.5) * cw
		if (k.mid === null && !k.readings.length) return { i, x, empty: true as const }
		const ys = [...k.readings, ...(k.mid === null ? [] : [k.mid])].map(y)
		const a = Math.min(...ys) - pw / 2, b = Math.max(...ys) + pw / 2
		return { i, x, empty: false as const, top: a, height: b - a, dots: k.readings.map(y), mid: k.mid === null ? null : y(k.mid) }
	})
	return { cw, pw, base, rows, first: known[0] ?? -1, last: known[known.length - 1] ?? -1, months: monthMarks(c, cw), goalY: props.goal == null ? null : y(props.goal) }
})
/** The start and the newest value are written on the graph; pointing at a week adds its own. */
const named = computed(() => [...new Set(at.value === null ? [g.value.first, g.value.last] : [at.value])]
	.flatMap(i => {
		const r = g.value.rows[i], c = cols.value[i]
		if (!r || r.empty || c.mid === null) return []
		const x = Math.max(20, Math.min(props.w - 20, r.x))
		return [{ i, x, y: r.top - 8 < 12 ? r.top + r.height + 16 : r.top - 8, text: props.fmt(c.mid) }]
	}))
watch(at, i => emit('read', i === null ? null : cols.value[i]))
</script>

<template>
	<svg role="img" tabindex="0" :aria-label="`${label}. ${cols.filter(c => c.mid !== null).map(c => `${format(c.start, 'd MMM')}: ${fmt(c.mid!)}`).join(', ')}`" v-on="on">
		<rect width="100%" height="100%" fill="transparent" />
		<g v-if="g.goalY !== null" class="fade">
			<line x1="0" :x2="w" :y1="g.goalY" :y2="g.goalY" stroke="var(--primary-color)" stroke-width="2" stroke-dasharray="2 7" stroke-linecap="round" />
			<text class="strong" x="0" :y="g.goalY > g.base - 30 ? g.goalY - 9 : g.goalY + 19">Goal {{ fmt(goal!) }}</text>
		</g>
		<g v-for="r in g.rows" :key="r.i" class="col" :class="{ dim: at !== null && at !== r.i }">
			<circle v-if="r.empty" :cx="r.x" :cy="g.base - 4" r="1.8" fill="var(--text-muted)" opacity=".6" />
			<g v-else class="pop" :style="{ '--d': `${Math.min(r.i * 0.03, 0.8)}s` }">
				<rect :x="r.x - g.pw / 2" :y="r.top" :width="g.pw" :height="r.height" :rx="g.pw / 2" fill="var(--graph-soft)" />
				<circle v-for="(d, k) in r.dots" :key="k" :cx="r.x" :cy="d" :r="Math.min(2.4, g.pw / 6)" :fill="color" />
				<rect v-if="r.mid !== null" :x="r.x - g.pw / 2 - 1" :y="r.mid - 3.5" :width="g.pw + 2" height="7" rx="3.5"
					:fill="r.i === (at ?? g.last) ? 'var(--text-color)' : color" />
			</g>
		</g>
		<text v-for="n in named" :key="n.i" class="strong" :x="n.x" :y="n.y" text-anchor="middle">{{ n.text }}</text>
		<text v-for="m in g.months" :key="m.i" :x="m.i * g.cw + 1" :y="h - 4">{{ format(m.t, 'MMM') }}</text>
	</svg>
</template>
