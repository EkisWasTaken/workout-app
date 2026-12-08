<script setup lang="ts">
/**
 * An activity's sensor streams as stacked tracks over one time axis.
 *
 * The old chart put heart rate and pace on a single plot with a y-axis on each
 * side, so you had to work out which line belonged to which scale. Here each
 * stream gets its own strip, with its own scale and units, lined up on the same
 * elapsed time — read down the page to see how pace and heart rate moved
 * together. One crosshair runs through every strip, and the tooltip reads all
 * of them at that moment.
 *
 * Drawn with D3 as SVG: imports keep at most 900 samples per stream
 * (MAX_STREAM_POINTS), well within what SVG draws smoothly.
 */
import { computed, ref } from 'vue'
import { pointer, select } from 'd3-selection'
import { scaleLinear, type ScaleLinear } from 'd3-scale'
import { axisBottom, axisLeft } from 'd3-axis'
import { area, curveMonotoneX, line } from 'd3-shape'
import { bisector } from 'd3-array'
import { chartTooltip, paddedDomain, type TipRow } from './charts'
import { DRAW_MS, drawLineIn, frame, hitArea, layer, useChartTip, useRedraw, type DrawMode, type Sel } from './draw'
import { useChartWidth, useInView } from './motion'

export interface StreamTrack {
	key: string
	label: string
	unit: string
	color: string
	/** One value per `time` sample. */
	values: (number | null)[]
	format: (v: number) => string
	/** Smaller values draw higher — pace, where faster should look like up. */
	reverse?: boolean
	/** Fill under the line. */
	area?: boolean
	/** Summary shown in the strip header, e.g. "avg 148". */
	summary?: string
	/**
	 * Bridge missing values instead of breaking the line. On for streams the
	 * device samples sparsely — heart rate especially — where a break means
	 * "nothing logged this second", not "nothing happened".
	 */
	connectGaps?: boolean
}

const props = withDefaults(defineProps<{
	time: number[]
	tracks: StreamTrack[]
	trackHeight?: number
}>(), {
	trackHeight: 120,
})

const ok = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v)

const xDomain = computed<[number, number]>(() => [props.time[0] ?? 0, props.time[props.time.length - 1] ?? 1])

function fmtElapsed(secs: number) {
	const h = Math.floor(secs / 3600)
	const m = Math.floor((secs % 3600) / 60)
	const s = Math.round(secs % 60)
	return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

/** Round minute marks for the time axis, about six of them. */
const timeTicks = computed(() => {
	const [a, b] = xDomain.value
	const span = b - a
	const steps = [60, 120, 300, 600, 900, 1200, 1800, 3600]
	const step = steps.find(s => span / s <= 6) ?? 3600
	const out: number[] = []
	for (let t = Math.ceil(a / step) * step; t <= b; t += step) out.push(t)
	return out
})

function yDomain(tr: StreamTrack): [number, number] {
	const vals = tr.values.filter(ok)
	// Trim the extreme 1% each side so a GPS spike or a stop doesn't flatten the
	// strip — but only once there are enough samples for a percentile to mean
	// something, otherwise a short strip trims away its own real extremes.
	const sorted = [...vals].sort((p, q) => p - q)
	const trim = sorted.length >= 50
	const lo = trim ? sorted[Math.floor(sorted.length * 0.01)] : sorted[0]
	const hi = trim ? sorted[Math.ceil(sorted.length * 0.99) - 1] : sorted[sorted.length - 1]
	return paddedDomain(lo === undefined ? [] : [lo, hi], 0.1) ?? [0, 1]
}

const domains = computed(() => props.tracks.map(yDomain))

function ariaLabel(tr: StreamTrack) {
	const v = tr.values.filter(ok)
	if (!v.length) return `${tr.label}: no data`
	const range = `${tr.format(Math.min(...v))} to ${tr.format(Math.max(...v))} ${tr.unit}`
	return `${tr.label} over ${fmtElapsed(xDomain.value[1] - xDomain.value[0])}: ${range}.${tr.summary ? ` ${tr.summary}.` : ''}`
}

// ─── drawing ──────────────────────────────────────────────────────────────────

const box = ref<HTMLDivElement>()
const tipRef = ref<HTMLDivElement>()
const svgEls: (SVGSVGElement | null)[] = []
const width = useChartWidth(box)
const shown = useInView(box)
const tip = useChartTip(box, tipRef)

type Strip = { x: ScaleLinear<number, number>; y: ScaleLinear<number, number>; plot: SVGGElement }
let strips: Strip[] = []

function draw(mode: DrawMode) {
	const W = width.value
	strips = []
	if (!W || !props.time.length) { svgEls.forEach(s => s && select(s).selectAll('*').remove()); return }
	// Every strip gets the left margin of the widest label anywhere, so they line up.
	const allLabels = props.tracks.flatMap((tr, i) => scaleLinear().domain(domains.value[i]).ticks(3).map(tr.format))
	const lastIndex = props.tracks.length - 1

	props.tracks.forEach((tr, i) => {
		const el = svgEls[i]
		if (!el) return
		const svg: Sel = select(el)
		const { root, iw, ih } = frame(svg, W, props.trackHeight, allLabels)
		const x = scaleLinear().domain(xDomain.value).range([0, iw])
		const y = scaleLinear().domain(domains.value[i]).range(tr.reverse ? [0, ih] : [ih, 0])

		layer(root, 'vc-y vc-axis')
			.call(axisLeft(y).ticks(3).tickFormat(v => tr.format(+v)).tickSize(-iw).tickPadding(8))
		layer(root, 'vc-x vc-axis vc-gx').attr('transform', `translate(0,${ih})`)
			.call(axisBottom(x).tickValues(timeTicks.value).tickFormat(v => (i === lastIndex ? fmtElapsed(+v) : ''))
				.tickSize(-ih).tickPadding(9))

		const clipId = `vc-st-${tr.key}-${i}`
		svg.selectAll('defs').data([0]).join('defs')
			.selectAll('clipPath').data([0]).join('clipPath').attr('id', clipId)
			.selectAll('rect').data([0]).join('rect').attr('width', iw).attr('height', ih)
		const plot = layer(root, 'vc-plot').attr('clip-path', `url(#${clipId})`)

		const pts = props.time.map((t, k) => [t, tr.values[k]] as [number, number | null])
		const drawn = tr.connectGaps ? pts.filter(p => ok(p[1])) : pts
		const defined = (p: [number, number | null]) => ok(p[1])

		const fill = plot.selectAll<SVGPathElement, number>('path.vc-st-area').data(tr.area ? [0] : []).join('path')
			.attr('class', 'vc-st-area').style('fill', tr.color)
			.attr('d', area<[number, number | null]>().x(p => x(p[0])).y0(ih).y1(p => y(p[1]!)).defined(defined).curve(curveMonotoneX)(drawn) ?? '')
		if (mode === 'enter') fill.style('opacity', 0).transition().delay(DRAW_MS * 0.5).duration(500).style('opacity', 0.12)
		else fill.style('opacity', 0.12)

		const path = layer(plot, 'vc-lines').selectAll<SVGPathElement, number>('path').data([0]).join('path')
			.style('stroke', tr.color).attr('stroke-width', 1.6)
			.attr('d', line<[number, number | null]>().x(p => x(p[0])).y(p => y(p[1]!)).defined(defined).curve(curveMonotoneX)(drawn) ?? '')
		if (mode === 'enter') drawLineIn(path)

		hitArea(root, iw, ih, showTip, tip.leave)
			.selectAll('line').data([0]).join('line').attr('y1', 0).attr('y2', ih)
		strips[i] = { x, y, plot: root.node() as SVGGElement }
	})
}

function showTip(ev: PointerEvent) {
	const from = strips.find(s => s.plot.contains(ev.target as Node))
	if (!from || !props.time.length) return
	const [mx] = pointer(ev, from.plot)
	const k = bisector<number, number>(t => t).center(props.time, from.x.invert(mx))
	const t = props.time[k]
	const rows: TipRow[] = []
	props.tracks.forEach((tr, i) => {
		const s = strips[i]
		if (!s) return
		const v = tr.values[k]
		const px = s.x(t)
		const cross = select(s.plot).select('.vc-cross').style('display', null)
		cross.select('line').attr('x1', px).attr('x2', px)
		cross.selectAll('circle').data(ok(v) ? [v] : []).join('circle')
			.attr('r', 3.5).attr('cx', px).attr('cy', d => s.y(d)).style('fill', tr.color)
		if (ok(v)) rows.push({ label: tr.label, value: `${tr.format(v)} ${tr.unit}`, color: tr.color, line: true })
	})
	tip.show(ev, rows.length ? chartTooltip(fmtElapsed(t), rows) : '')
}

useRedraw(box, shown, [width, () => props.trackHeight], [() => props.time, () => props.tracks],
	mode => { tip.hide(); draw(mode === 'update' ? 'instant' : mode) })
</script>

<template>
	<div ref="box" class="stream-tracks vc-box">
		<div v-for="(tr, i) in tracks" :key="tr.key" class="st-track">
			<div class="st-head">
				<span class="st-label"><i :style="{ background: tr.color }"></i>{{ tr.label }}</span>
				<span v-if="tr.summary" class="st-summary mono">{{ tr.summary }}</span>
			</div>
			<svg :ref="el => (svgEls[i] = el as SVGSVGElement | null)" class="vc-svg" role="img" :aria-label="ariaLabel(tr)"
				:style="{ height: trackHeight + 'px' }" />
		</div>
		<div ref="tipRef" class="vc-tip-box" hidden aria-hidden="true" />
	</div>
</template>

<style scoped>
.stream-tracks { display: flex; flex-direction: column; gap: 10px; }
.st-head { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 2px; }
.st-label { display: inline-flex; align-items: center; gap: 7px; font-size: 0.76rem; font-weight: 600; color: var(--text-secondary); }
.st-label i { width: 12px; height: 2px; border-radius: 1px; display: inline-block; }
.st-summary { font-size: 0.72rem; color: var(--text-muted); }
</style>
