<script setup lang="ts">
/** Weekly volume where every block is one session: solid when done, outlined while it is still planned. */
import { computed } from 'vue'
import { format } from 'date-fns'
import ChartHead from './ChartHead.vue'
import PlotBox from './PlotBox.vue'
import { recentVsPrior, weekTick } from './charts'
import { useScrub } from './scrub'
import type { StackWeek } from '@/utils/weekGraphs'

const props = withDefaults(defineProps<{
	weeks: StackWeek[]
	color: string
	unit: string
	/** What one block is, e.g. "run". */
	noun: string
	height?: number
	dp?: number
}>(), { height: 230, dp: 1 })

const { at, on } = useScrub(() => props.weeks.length)
const fmt = (v: number, dp = props.dp) => String(Math.round(v * 10 ** dp) / 10 ** dp)
const plural = (n: number) => `${n} ${props.noun}${n === 1 ? '' : 's'}`

const last = computed(() => props.weeks.length - 1)
const recent = computed(() => recentVsPrior(props.weeks.map(w => w.done)))
/** More is progress; less stays neutral, because it is often a planned easy week or a taper. */
const trend = computed(() => {
	const pct = recent.value?.pct
	if (pct === null || pct === undefined) return null
	const p = Math.round(pct)
	return Math.abs(p) < 3 ? { text: 'Steady over 8 weeks', tone: '' as const }
		: { text: `${Math.abs(p)}% ${p > 0 ? 'more' : 'less'} than the 4 weeks before`, tone: p > 0 ? 'good' as const : '' as const }
})

const head = computed(() => {
	const i = at.value ?? last.value, w = props.weeks[i]
	if (!w) return { value: '0', note: '' }
	const done = w.blocks.filter(b => !b.planned), ahead = w.blocks.length - done.length
	if (i === last.value) {
		return { value: fmt(w.done), note: `This week so far${w.planned ? `, with ${fmt(w.planned)} ${props.unit} in ${plural(ahead)} still planned` : ''}` }
	}
	return { value: fmt(w.done), note: `Week of ${format(w.start, 'd MMMM')}, ${plural(done.length)}${done.length > 1 ? `, biggest ${fmt(done[0].size)} ${props.unit}` : ''}` }
})

const TOP = 22, BOTTOM = 22
function layout(w: number, h: number) {
	const n = props.weeks.length, cw = w / n, bw = Math.min(cw * 0.74, 64), base = h - BOTTOM, H = base - TOP
	const top = Math.max(1, ...props.weeks.map(k => k.done + k.planned), recent.value?.recent ?? 0)
	const cols = props.weeks.map((k, i) => {
		let y = base
		const x = i * cw + (cw - bw) / 2
		const blocks = k.blocks.map(b => {
			const full = (b.size / top) * H
			y -= full
			// The gap comes out of the block, so a week's height still is its total.
			return { ...b, y, h: Math.max(1.5, full - 3) }
		})
		const total = k.done || k.planned
		return { i, x, blocks, y, label: total ? fmt(total, i === (at.value ?? last.value) ? props.dp : total >= 10 ? 0 : 1) : '', tick: weekTick(props.weeks.map(z => z.label), i, cw < 38) }
	})
	return { bw, base, cw, cols, avg: recent.value ? base - (recent.value.recent / top) * H : null }
}
const aria = computed(() => `${props.unit} per week. ${props.weeks.map(w => `${format(w.start, 'd MMM')}: ${fmt(w.done)}`).join(', ')}.`)
</script>

<template>
	<div>
		<ChartHead :value="head.value" :unit="unit" :note="head.note" :trend="trend?.text" :tone="trend?.tone"><slot /></ChartHead>
		<PlotBox v-slot="s" :height="height">
			<svg v-for="g in [layout(s.w, s.h)]" :key="0" role="img" tabindex="0" :aria-label="aria" v-on="on">
				<rect width="100%" height="100%" fill="transparent" />
				<g v-for="c in g.cols" :key="c.i" class="col" :class="{ dim: at !== null && at !== c.i }">
					<rect v-for="(b, k) in c.blocks" :key="k" class="grow" :style="{ '--d': `${c.i * 0.035 + k * 0.05}s` }"
						:x="c.x + (b.planned ? 1 : 0)" :y="b.y + (b.planned ? 1 : 0)" :width="g.bw - (b.planned ? 2 : 0)" :height="Math.max(1, b.h - (b.planned ? 2 : 0))" :rx="Math.min(6, b.h / 2, g.bw / 4)"
						:fill="b.planned ? 'transparent' : b.longest ? color : `color-mix(in srgb, ${color} 68%, var(--graph-soft))`"
						:stroke="b.planned ? color : 'none'" :stroke-width="b.planned ? 2 : 0" :stroke-dasharray="b.planned ? '4 4' : undefined"><title>{{ b.title }}</title></rect>
					<text class="fade" :class="{ strong: c.i === (at ?? last) }" :x="c.x + g.bw / 2" :y="c.y - 7" text-anchor="middle" :style="{ fontSize: g.cw < 38 ? '11px' : undefined }">{{ c.label }}</text>
					<text :x="c.x + g.bw / 2" :y="s.h - 4" text-anchor="middle" :class="{ strong: c.i === last }" :style="{ fontSize: g.cw < 38 ? '11px' : '12.5px' }">{{ c.tick }}</text>
				</g>
			</svg>
		</PlotBox>
		<p class="key">
			<span><i :style="{ background: color }" />Biggest {{ noun }} of the week</span>
			<span><i :style="{ background: `color-mix(in srgb, ${color} 68%, var(--graph-soft))` }" />Other {{ noun }}s</span>
			<span v-if="weeks[last]?.planned"><i class="open" :style="{ borderColor: color }" />Planned</span>
		</p>
	</div>
</template>

<style scoped>
.key { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 14px 0 0; font-size: 0.84rem; color: var(--text-secondary); }
.key span { display: inline-flex; align-items: center; gap: 7px; }
.key i { width: 13px; height: 13px; border-radius: 4px; }
.key .open { box-sizing: border-box; border: 2px dashed; }
</style>
