<script setup lang="ts">
/**
 * Weekly totals as bars, with the rolling four-week average running through
 * them.
 *
 * The bars are what happened; the line is the trend, and it's the same number
 * as the "weekly distance" card. The current week is drawn faded and labelled
 * "so far", because a Monday bar isn't a bad week — it's a week that has barely
 * started.
 *
 * Drawn with D3. Bars are keyed by week, so when the weeks move on they slide
 * along rather than redrawing; on first sight they grow from the floor and the
 * average line draws itself in after them.
 */
import { computed, ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { pointer, select } from 'd3-selection'
import { scaleBand, scaleLinear, type ScaleBand, type ScaleLinear } from 'd3-scale'
import { axisBottom, axisLeft } from 'd3-axis'
import { curveMonotoneX, line } from 'd3-shape'
import { easeBackOut } from 'd3-ease'
import { chartTooltip, paddedDomain, recentVsPrior } from './charts'
import { barPath, drawLineIn, frame, hitArea, layer, move, setPath, useChartTip, useRedraw, type DrawMode, type Sel } from './draw'
import { useChartWidth, useInView } from './motion'

const props = withDefaults(defineProps<{
	labels: string[]
	totals: number[]
	/** Rolling four-week average per week, same length as `totals`. */
	average?: number[]
	color: string
	unit: string
	height?: number
	dp?: number
	/** Show how the last four complete weeks compare with the four before. */
	compare?: boolean
}>(), {
	average: () => [],
	height: 230,
	dp: 1,
	compare: true,
})

const narrow = useMediaQuery('(max-width: 768px)')
const chartHeight = computed(() => (narrow.value ? Math.round(props.height * 0.87) : props.height))

const last = computed(() => props.totals.length - 1)

/** One per week, keyed by its label (made unique if two ever match) so a week keeps its bar as weeks move on. */
const weeks = computed(() => {
	const seen = new Map<string, number>()
	return props.totals.map((total, i) => {
		const label = props.labels[i] ?? String(i)
		const n = seen.get(label) ?? 0
		seen.set(label, n + 1)
		return { key: n ? `${label}#${n}` : label, i, total, avg: props.average[i] as number | undefined }
	})
})
type Week = (typeof weeks.value)[number]

const yMax = computed(() => paddedDomain([0, ...props.totals, ...props.average], 0.06)?.[1] ?? 1)

const fmt = (v: number) => {
	const f = 10 ** props.dp
	return String(Math.round(v * f) / f)
}

/**
 * Last four complete weeks against the four before. A rise is shown as
 * progress; a fall stays neutral, because less volume is often a planned
 * taper or recovery block rather than going backwards.
 */
const trend = computed(() => {
	const r = props.compare ? recentVsPrior(props.totals) : null
	if (!r || r.pct === null) return null
	const pct = Math.round(r.pct)
	const kind = Math.abs(pct) < 3 ? 'steady' : pct > 0 ? 'better' : 'down'
	const text = kind === 'steady' ? 'About the same as the 4 weeks before'
		: `${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'} than the 4 weeks before`
	return { kind, text, recent: r.recent }
})

const barColor = (w: Week) =>
	w.i === last.value ? `color-mix(in srgb, ${props.color} 38%, transparent)` : props.color

const tickLabel = (i: number) => {
	if (i === last.value) return 'now'
	// Every other label on narrow screens so they never collide.
	if (narrow.value && (last.value - i) % 2) return ''
	return props.labels[i] ?? ''
}

function template(w: Week) {
	const current = w.i === last.value
	const rowsOut = [{ label: current ? 'So far' : 'Week total', value: `${fmt(w.total)} ${props.unit}`, color: props.color }]
	if (w.avg !== undefined) rowsOut.push({ label: '4-week average', value: `${fmt(w.avg)} ${props.unit}/wk`, color: 'var(--text-color)' })
	return chartTooltip(current ? `Week of ${props.labels[w.i]} (in progress)` : `Week of ${props.labels[w.i]}`, rowsOut)
}

const ariaLabel = computed(() => {
	const n = props.totals.length
	if (!n) return `${props.unit} per week: no data yet`
	const parts = [`${props.unit} per week for ${n} weeks, starting the week of ${props.labels[0]}.`]
	if (n > 1) parts.push(`Last full week ${fmt(props.totals[n - 2])} ${props.unit}.`)
	parts.push(`This week so far ${fmt(props.totals[n - 1])} ${props.unit}.`)
	if (trend.value) parts.push(`${trend.value.text}.`)
	return parts.join(' ')
})

// ─── drawing ──────────────────────────────────────────────────────────────────

const box = ref<HTMLDivElement>()
const svgRef = ref<SVGSVGElement>()
const tipRef = ref<HTMLDivElement>()
const width = useChartWidth(box)
const shown = useInView(box)
const tip = useChartTip(box, tipRef)

let scales: { x: ScaleBand<string>; y: ScaleLinear<number, number>; plot: SVGGElement } | null = null

function draw(mode: DrawMode) {
	const svg: Sel = select(svgRef.value!)
	const W = width.value, H = chartHeight.value, data = weeks.value
	if (!W || !data.length) { svg.selectAll('*').remove(); scales = null; return }
	const enter = mode === 'enter'

	const y = scaleLinear().domain([0, yMax.value])
	const yTicks = y.ticks(4)
	const { root, iw, ih } = frame(svg, W, H, yTicks.map(fmt))
	y.range([ih, 0])
	const x = scaleBand<string>().domain(data.map(w => w.key)).range([0, iw]).padding(0.4)
	const bw = Math.min(x.bandwidth(), 22)
	const bx = (w: Week) => x(w.key)! + (x.bandwidth() - bw) / 2
	const cx = (w: Week) => x(w.key)! + x.bandwidth() / 2

	move(layer(root, 'vc-y vc-axis'), mode)
		.call(axisLeft(y).tickValues(yTicks).tickFormat(v => fmt(+v)).tickSize(-iw).tickPadding(8))
	const index = new Map(data.map(w => [w.key, w.i]))
	move(layer(root, 'vc-x vc-axis').attr('transform', `translate(0,${ih})`), mode)
		.call(axisBottom(x).tickFormat(k => tickLabel(index.get(k) ?? -1)).tickSize(0).tickPadding(9))

	const bars = layer(root, 'vc-bars').selectAll<SVGPathElement, Week>('path')
		.data(data, w => w.key).join(
			e => e.append('path').attr('d', w => barPath(bx(w), ih, bw, 0, 4)),
			u => u,
			ex => { mode === 'update' ? ex.transition().duration(300).style('opacity', 0).remove() : ex.remove() },
		)
		.style('opacity', null)
		.style('fill', barColor)
	const full = (w: Week) => barPath(bx(w), ih, bw, ih - y(w.total), 4)
	if (enter) {
		bars.attr('d', w => barPath(bx(w), ih, bw, 0, 4)).transition()
			.delay(w => w.i * 40).duration(700).ease(easeBackOut)
			.attr('d', full)
	} else move(bars, mode).attr('d', full)

	const avgPts = data.filter(w => w.avg !== undefined)
	const avg = layer(root, 'vc-lines').selectAll<SVGPathElement, Week[]>('path')
		.data(avgPts.length ? [avgPts] : []).join('path')
		.style('stroke', 'var(--text-secondary)')
		.attr('stroke-width', 2)
	avg.each(function (pts) {
		const path = select(this)
		setPath(path, line<Week>().x(cx).y(w => y(w.avg!)).curve(curveMonotoneX)(pts) ?? '', pts.length, mode)
		if (enter) drawLineIn(path, 300 + data.length * 40)
	})

	hitArea(root, iw, ih, showTip, tip.leave)
		.selectAll('line').data([0]).join('line').attr('y1', 0).attr('y2', ih)
	scales = { x, y, plot: root.node() as SVGGElement }
}

function showTip(ev: PointerEvent) {
	const sc = scales, data = weeks.value
	if (!sc || !data.length) return
	const [mx] = pointer(ev, sc.plot)
	const w = data[Math.max(0, Math.min(data.length - 1, Math.floor(mx / sc.x.step())))]
	const px = sc.x(w.key)! + sc.x.bandwidth() / 2
	const cross = select(sc.plot).select('.vc-cross').style('display', null)
	cross.select('line').attr('x1', px).attr('x2', px)
	cross.selectAll('circle').data(w.avg !== undefined ? [w.avg] : []).join('circle')
		.attr('r', 4).attr('cx', px).attr('cy', v => sc.y(v)).style('fill', 'var(--text-color)')
	tip.show(ev, template(w))
}

useRedraw(svgRef, shown, [width, chartHeight], [weeks, () => props.color], mode => { tip.hide(); draw(mode) })
</script>

<template>
	<div class="wb-chart">
		<p v-if="trend" class="wb-trend" :class="trend.kind">
			<span aria-hidden="true">{{ trend.kind === 'better' ? '↑' : trend.kind === 'down' ? '↓' : '→' }}</span>
			{{ trend.text }}
		</p>
		<span v-if="trend" class="wb-trend-sub">{{ fmt(trend.recent) }} {{ unit }}/wk lately</span>
		<div class="vc-head">
			<span class="vc-unit">{{ unit }} per week</span>
			<ul class="vc-legend">
				<li><span class="vc-sw bar" :style="{ '--c': color }"></span>Week total</li>
				<li><span class="vc-sw bar faded" :style="{ '--c': color }"></span>This week so far</li>
				<li v-if="average.length"><span class="vc-sw line" style="--c: var(--text-secondary)"></span>4-week average</li>
			</ul>
		</div>
		<div ref="box" class="vc-box" :style="{ height: chartHeight + 'px' }">
			<svg ref="svgRef" class="vc-svg" role="img" :aria-label="ariaLabel" />
			<div ref="tipRef" class="vc-tip-box" hidden aria-hidden="true" />
		</div>
	</div>
</template>

<style scoped>
.wb-chart { width: 100%; }
.wb-trend {
	display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; margin: 0 0 10px;
	padding: 5px 12px 5px 10px; border-radius: 999px;
	font-size: 0.86rem; font-weight: 600; color: var(--text-secondary); background: var(--surface-2);
}
.wb-trend.better { color: var(--success-color); background: var(--success-soft); }
.wb-trend-sub { margin-left: 10px; font-size: 0.8rem; color: var(--text-muted); white-space: nowrap; }
</style>
