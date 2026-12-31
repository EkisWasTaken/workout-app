<script setup lang="ts">
/** A trend over weeks with its headline: where it stands, and how far it has come in the period shown. */
import { computed, ref } from 'vue'
import { format } from 'date-fns'
import ChartHead from './ChartHead.vue'
import PlotBox from './PlotBox.vue'
import RangePicker from './RangePicker.vue'
import SpreadPlot from './SpreadPlot.vue'
import { progressVerdict, windowProgress } from './charts'
import type { SpreadColumn } from '@/utils/weekGraphs'

const props = withDefaults(defineProps<{
	points: { x: number; y: number }[]
	trend: { x: number; y: number | null }[]
	color: string
	fmt: (v: number) => string
	unit?: string
	/** What the headline number is, e.g. "Easy pace at 129 bpm". */
	label: string
	/** What one reading is, e.g. "run". */
	noun: string
	better: 'up' | 'down'
	/** Words for [improved, worsened], e.g. ['faster', 'slower']. */
	words: [string, string]
	/** The size of a change, with its unit. */
	fmtChange: (d: number) => string
	/** Changes this small read as holding steady. */
	flat: number
	/** Lower is better, so draw it higher. */
	flip?: boolean
	goal?: number | null
	height?: number
}>(), { height: 260 })

const DAY = 86_400_000
const first = computed(() => Math.min(...props.points.map(p => p.x)))
const to = computed(() => Math.max(...props.points.map(p => p.x)))
const options = computed(() => [{ key: 91, label: '3M' }, { key: 182, label: '6M' }, { key: 365, label: '1Y' }]
	.filter(o => o.key < ((to.value - first.value) / DAY) * 0.9).concat({ key: 0, label: 'All' }))
const picked = ref(182)
const range = computed({ get: () => (options.value.some(o => o.key === picked.value) ? picked.value : 0), set: v => { picked.value = v } })
const from = computed(() => (range.value ? to.value - range.value * DAY : first.value))

const read = ref<SpreadColumn | null>(null)
const change = computed(() => {
	const p = windowProgress(props.trend, from.value)
	if (!p) return null
	const v = progressVerdict(p.delta, props.better, props.flat), since = format(p.startX, 'd MMM')
	return v === 'steady' ? { text: `Holding steady since ${since}`, tone: '' as const }
		: { text: `${props.fmtChange(Math.abs(p.delta))} ${props.words[v === 'better' ? 0 : 1]} since ${since}`, tone: v === 'better' ? 'good' as const : 'warn' as const }
})
const head = computed(() => {
	const c = read.value
	if (c) {
		const n = c.readings.length
		const spread = n > 1 ? `, from ${props.fmt(c.lo!)} to ${props.fmt(c.hi!)}` : ''
		return { value: c.mid === null ? '–' : props.fmt(c.mid), note: `Week of ${format(c.start, 'd MMMM')}, ${n ? `${n} ${props.noun}${n === 1 ? '' : 's'}${spread}` : `no ${props.noun}s`}` }
	}
	const known = props.trend.filter(p => p.y !== null)
	return { value: known.length ? props.fmt(known[known.length - 1].y!) : '–', note: props.label }
})
</script>

<template>
	<div>
		<ChartHead :value="head.value" :unit="unit" :note="head.note" :trend="change?.text" :tone="change?.tone">
			<RangePicker v-if="options.length > 1" v-model="range" :options="options" />
		</ChartHead>
		<PlotBox v-slot="s" :height="height">
			<SpreadPlot v-bind="s" :points="points" :trend="trend" :from="from" :to="to" :color="color" :fmt="fmt" :flip="flip" :goal="goal" :label="label" @read="read = $event" />
		</PlotBox>
		<p class="key">
			<span><i class="bar" :style="{ background: color }" />Your trend</span>
			<span><i class="cap"><b :style="{ background: color }" /></i>Every {{ noun }} that week</span>
		</p>
	</div>
</template>

<style scoped>
.key { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 14px 0 0; font-size: 0.84rem; color: var(--text-secondary); }
.key span { display: inline-flex; align-items: center; gap: 7px; }
.bar { width: 16px; height: 6px; border-radius: 3px; }
.cap { background: var(--graph-soft); display: grid; place-items: center; width: 11px; height: 18px; border-radius: 6px; }
.cap b { width: 4px; height: 4px; border-radius: 50%; }
</style>
