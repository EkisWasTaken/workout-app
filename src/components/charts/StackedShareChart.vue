<script setup lang="ts">
/**
 * Share of each category per period, stacked to 100% — heart-rate zones per
 * week. Weeks with no data stay empty rather than drawing a zero-height stack.
 *
 * Drawn with D3. Each segment is keyed by week and zone: on first sight the
 * stacks grow from the floor, and when the weeks move on they slide along.
 */
import { computed, ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { pointer, select } from 'd3-selection'
import { scaleBand, scaleLinear, type ScaleBand } from 'd3-scale'
import { axisBottom, axisLeft } from 'd3-axis'
import { easeBackOut } from 'd3-ease'
import { chartTooltip, weekKeys, weekTick } from './charts'
import { barPath, frame, hitArea, layer, move, useChartTip, useRedraw, type DrawMode, type Sel } from './draw'
import { useChartWidth, useInView } from './motion'

export interface ShareCategory {
	label: string
	color: string
}

const props = withDefaults(defineProps<{
	labels: string[]
	categories: ShareCategory[]
	/** One row per period: a percentage per category, summing to ~100 (or all zero). */
	values: number[][]
	height?: number
	/** Tooltip detail per period, e.g. total minutes. */
	periodNote?: (i: number) => string | null
}>(), {
	height: 230,
	periodNote: undefined,
})

const narrow = useMediaQuery('(max-width: 768px)')
const chartHeight = computed(() => (narrow.value ? Math.round(props.height * 0.87) : props.height))

const hasData = (v: number[]) => v.some(n => n > 0)
const keys = computed(() => weekKeys(props.labels, props.values.length))

type Seg = { key: string; week: string; i: number; color: string; from: number; to: number; top: boolean }
/** Every non-empty segment, stacked bottom up, the top one of each week marked for its rounded corners. */
const segments = computed<Seg[]>(() => props.values.flatMap((v, i) => {
	if (!hasData(v)) return []
	let sum = 0
	const out = props.categories.map((c, k) => {
		const from = sum
		sum += v[k] ?? 0
		return { key: `${keys.value[i]}|${c.label}`, week: keys.value[i], i, color: c.color, from, to: sum, top: false }
	}).filter(s => s.to > s.from)
	if (out.length) out[out.length - 1].top = true
	return out
}))

function template(i: number) {
	const title = `Week of ${props.labels[i]}`
	const v = props.values[i]
	if (!v || !hasData(v)) return chartTooltip(title, [], 'No heart-rate data this week.')
	const rowsOut = props.categories
		.map((c, k) => ({ label: c.label, value: `${Math.round(v[k])}%`, color: c.color }))
		.reverse() // match the visual stacking order, top first
	return chartTooltip(title, rowsOut, props.periodNote?.(i) ?? null)
}

const ariaLabel = computed(() => {
	const n = props.values.length
	let i = n - 1
	while (i >= 0 && !hasData(props.values[i])) i--
	if (i < 0) return 'Share of time by category per week: no data yet'
	const shares = props.categories.map((c, k) => `${c.label} ${Math.round(props.values[i][k])}%`).join(', ')
	return `Share of time by category, ${n} weeks starting the week of ${props.labels[0]}. Week of ${props.labels[i]}: ${shares}.`
})

// ─── drawing ──────────────────────────────────────────────────────────────────

const box = ref<HTMLDivElement>()
const svgRef = ref<SVGSVGElement>()
const tipRef = ref<HTMLDivElement>()
const width = useChartWidth(box)
const shown = useInView(box)
const tip = useChartTip(box, tipRef)

let scales: { x: ScaleBand<string>; plot: SVGGElement } | null = null

function draw(mode: DrawMode) {
	const svg: Sel = select(svgRef.value!)
	const W = width.value, H = chartHeight.value
	if (!W || !props.values.length) { svg.selectAll('*').remove(); scales = null; return }
	const ticks = [0, 25, 50, 75, 100]
	const { root, iw, ih } = frame(svg, W, H, ticks.map(t => `${t}%`))
	const y = scaleLinear().domain([0, 100]).range([ih, 0])
	const x = scaleBand<string>().domain(keys.value).range([0, iw]).padding(0.4)
	const bw = Math.min(x.bandwidth(), 22)

	move(layer(root, 'vc-y vc-axis'), mode)
		.call(axisLeft(y).tickValues(ticks).tickFormat(v => `${v}%`).tickSize(-iw).tickPadding(8))
	const index = new Map(keys.value.map((k, i) => [k, i]))
	move(layer(root, 'vc-x vc-axis').attr('transform', `translate(0,${ih})`), mode)
		.call(axisBottom(x).tickFormat(k => weekTick(props.labels, index.get(k) ?? -1, narrow.value)).tickSize(0).tickPadding(9))

	// Starting every segment flat on the floor makes the whole stack grow as one.
	const flat = (s: Seg) => barPath(x(s.week)! + (x.bandwidth() - bw) / 2, ih, bw, 0, 0)
	const full = (s: Seg) => barPath(x(s.week)! + (x.bandwidth() - bw) / 2, y(s.from), bw, y(s.from) - y(s.to), s.top ? 3 : 0)
	const segs = layer(root, 'vc-bars').selectAll<SVGPathElement, Seg>('path')
		.data(segments.value, s => s.key).join(
			e => e.append('path').attr('d', flat),
			u => u,
			ex => { mode === 'update' ? ex.transition().duration(300).style('opacity', 0).remove() : ex.remove() },
		)
		.style('opacity', null)
		.style('fill', s => s.color)
	if (mode === 'enter') {
		segs.attr('d', flat).transition()
			.delay(s => s.i * 40).duration(700).ease(easeBackOut)
			.attr('d', full)
	} else move(segs, mode).attr('d', full)

	hitArea(root, iw, ih, showTip, tip.leave)
		.selectAll('line').data([0]).join('line').attr('y1', 0).attr('y2', ih)
	scales = { x, plot: root.node() as SVGGElement }
}

function showTip(ev: PointerEvent) {
	const sc = scales, n = props.values.length
	if (!sc || !n) return
	const [mx] = pointer(ev, sc.plot)
	const i = Math.max(0, Math.min(n - 1, Math.floor(mx / sc.x.step())))
	const px = sc.x(keys.value[i])! + sc.x.bandwidth() / 2
	select(sc.plot).select('.vc-cross').style('display', null)
		.select('line').attr('x1', px).attr('x2', px)
	tip.show(ev, template(i))
}

useRedraw(svgRef, shown, [width, chartHeight], [segments], mode => { tip.hide(); draw(mode) })
</script>

<template>
	<div class="ss-chart">
		<div class="vc-head">
			<ul class="vc-legend">
				<li v-for="c in categories" :key="c.label">
					<span class="vc-sw bar" :style="{ '--c': c.color }"></span>{{ c.label }}
				</li>
			</ul>
		</div>
		<div ref="box" class="vc-box" :style="{ height: chartHeight + 'px' }">
			<svg ref="svgRef" class="vc-svg" role="img" :aria-label="ariaLabel" />
			<div ref="tipRef" class="vc-tip-box" hidden aria-hidden="true" />
		</div>
	</div>
</template>

<style scoped>
.ss-chart { width: 100%; }
</style>
