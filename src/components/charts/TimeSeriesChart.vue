<script setup lang="ts">
/**
 * Lines and dots over a time axis, with a crosshair tooltip and goal lines.
 *
 * Covers every "something over time" chart on the stats pages: training load,
 * freshness, aerobic pace (dots plus a rolling median), the goal estimate, body
 * weight, bike power.
 *
 * Drawn with D3 into the <svg> below. Every point of every series is drawn and
 * the plot is clipped to the visible range, so changing the range only changes
 * the scales: lines and dots slide to their new place instead of redrawing.
 * The first time the chart scrolls into view, lines draw themselves in and the
 * dots follow (unless motion is off).
 */
import { computed, ref, useId } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { pointer, select } from 'd3-selection'
import { scaleLinear, type ScaleLinear } from 'd3-scale'
import { axisBottom, axisLeft } from 'd3-axis'
import { area, curveLinear, curveMonotoneX, line } from 'd3-shape'
import { bisector } from 'd3-array'
import { easeBackOut, easeLinear } from 'd3-ease'
import { format } from 'date-fns'
import { chartTooltip, paddedDomain, progressVerdict, timeTickFormat, timeTickValues, windowProgress, type Direction, type TipRow } from './charts'
import { DRAW_MS, drawLineIn, frame, hitArea, layer, move, setPath, useChartTip, useRedraw, type DrawMode, type Sel } from './draw'
import { useChartWidth, useInView } from './motion'

export interface SeriesPoint {
	x: number
	y: number | null
	/** Extra line under the tooltip, e.g. which run a sample came from. */
	note?: string
	/** Draw this dot larger and ringed (a race among training runs). */
	emphasis?: boolean
}

export interface ChartSeries {
	key: string
	label: string
	color: string
	kind: 'line' | 'dots'
	points: SeriesPoint[]
	width?: number
	dash?: number[]
	/** Bridge missing values instead of breaking the line. */
	connectGaps?: boolean
	/** Leave out of the tooltip and crosshair. */
	quiet?: boolean
	/** Dot radius, px. */
	size?: number
	/** Shade the ground under a line. */
	area?: boolean
	/** Straight segments instead of the smoothed curve, for a plan rather than data. */
	straight?: boolean
}

/**
 * A stretch of time to draw the eye to, e.g. the weeks behind today's fitness:
 * on first sight a soft band sweeps across it, then fades.
 */
export interface Highlight {
	from: number
	to: number
	label: string
}

/** A shaded horizontal stripe, e.g. the healthy range of a value. */
export interface Band {
	from: number
	to: number
	color: string
	label: string
}

export interface GoalLine {
	label: string
	value: number
	color: string
}

/**
 * Which series measures progress and which way is good. The chart then marks
 * where you started in the visible range, shades the distance travelled since,
 * and says it in words: green when better, amber when worse.
 */
export interface ProgressSpec {
	series: string
	better: Direction
	/** Words for [improved, worsened], e.g. ['faster', 'slower']. */
	words: [string, string]
	/** Formats the size of the change; defaults to the axis format. */
	format?: (delta: number) => string
	/** Changes this small read as holding steady. */
	flat?: number
}

const props = withDefaults(defineProps<{
	series: ChartSeries[]
	goals?: GoalLine[]
	height?: number
	yLabel?: string
	/** Formats axis ticks and tooltip values. */
	yFormat?: (v: number) => string
	/** Larger values draw lower — pace, where faster should read as up. */
	reverseY?: boolean
	/** Include zero in the y range (for counts and loads, not pace or weight). */
	zeroBased?: boolean
	dateFormat?: string
	legend?: boolean
	progress?: ProgressSpec | null
	/** Offer the 3M / 6M / 1Y buttons. */
	ranges?: boolean
	bands?: Band[]
	/** Start on this many days instead of everything (the range buttons still offer All). */
	defaultDays?: number | null
	/** Let stray dots fall off the top or bottom so the line keeps the height. */
	robust?: boolean
	/** Swept across once, after the lines draw in. Not shown at all without motion. */
	highlight?: Highlight | null
}>(), {
	goals: () => [],
	height: 230,
	yFormat: (v: number) => String(Math.round(v * 10) / 10),
	reverseY: false,
	zeroBased: false,
	dateFormat: 'EEE d MMM yyyy',
	legend: true,
	progress: null,
	ranges: true,
	bands: () => [],
	defaultDays: null,
	robust: false,
	highlight: null,
})

type Row = { x: number; [k: string]: number | string | boolean | undefined }
type Pt = SeriesPoint & { y: number }
const ok = (p: SeriesPoint): p is Pt => p.y !== null && Number.isFinite(p.y)

const narrow = useMediaQuery('(max-width: 768px)')
const chartHeight = computed(() => (narrow.value ? Math.round(props.height * 0.87) : props.height))

/** Each series with its points in time order. */
const sorted = computed(() => props.series.map(s => ({ ...s, points: [...s.points].sort((a, b) => a.x - b.x) })))

/** Every timestamp with the value of each series there: what the crosshair snaps to. */
const rows = computed<Row[]>(() => {
	const byX = new Map<number, Row>()
	for (const s of props.series) {
		for (const p of s.points) {
			let px = p.x
			// Two runs on one day share a timestamp; nudge the second along by a
			// minute so it gets its own row instead of overwriting the first.
			if (s.kind === 'dots') while (byX.get(px)?.[s.key] !== undefined) px += 60_000
			let row = byX.get(px)
			if (!row) byX.set(px, (row = { x: px }))
			if (p.y !== null && Number.isFinite(p.y)) row[s.key] = p.y
			if (p.note) row[`${s.key}:note`] = p.note
		}
	}
	return [...byX.values()].sort((a, b) => a.x - b.x)
})

// ─── range ────────────────────────────────────────────────────────────────────

const DAY = 86_400_000
const RANGES = [{ label: '3M', days: 91 }, { label: '6M', days: 182 }, { label: '1Y', days: 365 }]
/** null = everything. */
const rangeDays = ref<number | null>(props.defaultDays)
const spanDays = computed(() => {
	const r = rows.value
	return r.length > 1 ? (r[r.length - 1].x - r[0].x) / DAY : 0
})
/** Only the ranges that would actually show less than everything. */
const rangeOptions = computed(() => (props.ranges ? RANGES.filter(r => r.days < spanDays.value * 0.9 || r.days === props.defaultDays) : []))
const cutoff = computed(() => {
	const r = rows.value
	return rangeDays.value && r.length ? r[r.length - 1].x - rangeDays.value * DAY : -Infinity
})
const visible = computed(() => rows.value.filter(r => r.x >= cutoff.value))

// ─── progress ─────────────────────────────────────────────────────────────────

const progressSeries = computed(() => props.progress ? sorted.value.find(s => s.key === props.progress!.series) : undefined)
const change = computed(() => {
	const spec = props.progress, s = progressSeries.value
	if (!spec || !s) return null
	const w = windowProgress(s.points, cutoff.value)
	if (!w) return null
	const verdict = progressVerdict(w.delta, spec.better, spec.flat ?? 0)
	const size = (spec.format ?? props.yFormat)(Math.abs(w.delta))
	const since = format(new Date(w.startX), spanDays.value > 330 ? 'd MMM yyyy' : 'd MMM')
	const text = verdict === 'steady' ? `Holding steady since ${since}`
		: `${size} ${verdict === 'better' ? spec.words[0] : spec.words[1]} since ${since}`
	return { ...w, verdict, text }
})
const changeColor = computed(() =>
	change.value?.verdict === 'better' ? 'var(--success-color)'
		: change.value?.verdict === 'worse' ? 'var(--warning-color)' : 'var(--text-muted)')
/** Up or down on screen, which flips for a reversed axis like pace. */
const arrow = computed(() => {
	const c = change.value
	if (!c || c.verdict === 'steady') return '→'
	return (c.delta > 0) !== props.reverseY ? '↑' : '↓'
})

const loud = computed(() => props.series.filter(s => !s.quiet))

const xDomain = computed<[number, number] | undefined>(() => {
	const r = visible.value
	return r.length ? [r[0].x, r[r.length - 1].x] : undefined
})

const yDomain = computed(() => {
	const inRange = (s: ChartSeries) => s.points.filter(p => p.x >= cutoff.value).map(p => p.y).filter((v): v is number => v !== null)
	const vals = props.series.flatMap(s => {
		const v = inRange(s)
		if (!props.robust || s.kind !== 'dots' || v.length < 10) return v
		// The middle 90%: one heat-wave jog should not flatten everyone else.
		const sorted = [...v].sort((a, b) => a - b)
		return [sorted[Math.floor(v.length * 0.05)], sorted[Math.ceil(v.length * 0.95) - 1]]
	})
	vals.push(...props.goals.map(g => g.value))
	if (props.zeroBased) vals.push(0)
	const d = paddedDomain(vals)
	if (d && props.zeroBased && Math.min(...vals) >= 0) d[0] = 0
	return d
})

const xTick = computed(() => timeTickFormat(xDomain.value ? xDomain.value[1] - xDomain.value[0] : 0))
const xTickValues = computed(() => {
	const d = xDomain.value
	return d ? timeTickValues(d[0], d[1], narrow.value ? 4 : 7) : []
})

/** Rows the tooltip can land on: visible, with a value for at least one named series. */
const tipRows = computed(() => visible.value.filter(r => loud.value.some(s => typeof r[s.key] === 'number')))

function template(d: Row) {
	const out: TipRow[] = []
	let note: string | null = null
	for (const s of loud.value) {
		const v = d[s.key]
		if (typeof v !== 'number') continue
		out.push({ label: s.label, value: props.yFormat(v), color: s.color, line: s.kind === 'line' })
		note ??= (d[`${s.key}:note`] as string | undefined) ?? null
	}
	return out.length ? chartTooltip(format(new Date(d.x), props.dateFormat), out, note) : ''
}

const legendItems = computed(() => [
	...loud.value.map(s => ({ label: s.label, color: s.color, kind: s.kind, dash: !!s.dash })),
	...props.goals.map(g => ({ label: g.label, color: g.color, kind: 'goal' as const, dash: true })),
])

/** What a screen reader hears instead of the picture. */
const ariaLabel = computed(() => {
	const d = xDomain.value
	if (!d) return 'Chart: no data yet'
	const names = loud.value.map(s => s.label).join(', ')
	const latest = loud.value.map(s => {
		const last = [...s.points].reverse().find(ok)
		return last ? `${s.label} ${props.yFormat(last.y)}` : null
	}).filter(Boolean).join(', ')
	return [
		`${names} from ${format(d[0], 'd MMM yyyy')} to ${format(d[1], 'd MMM yyyy')}.`,
		latest && `Latest: ${latest}.`,
		change.value && `${change.value.text}.`,
		...props.goals.map(g => `${g.label}: ${props.yFormat(g.value)}.`),
	].filter(Boolean).join(' ')
})

// ─── drawing ──────────────────────────────────────────────────────────────────

const box = ref<HTMLDivElement>()
const svgRef = ref<SVGSVGElement>()
const tipRef = ref<HTMLDivElement>()
const width = useChartWidth(box)
const shown = useInView(box)
const clipId = `vc-clip-${useId().replace(/[^\w-]/g, '')}`
const tip = useChartTip(box, tipRef)

/** The scales of the last draw, for the pointer handlers. */
let scales: { x: ScaleLinear<number, number>; y: ScaleLinear<number, number>; plot: SVGGElement } | null = null

function draw(mode: DrawMode) {
	const xd = xDomain.value, yd = yDomain.value
	const svg: Sel = select(svgRef.value!)
	const W = width.value, H = chartHeight.value
	if (!W || !xd || !yd) { svg.selectAll('*').remove(); scales = null; return }
	const enter = mode === 'enter'
	/** Fades a layer in on entry; otherwise just sets where it ends up. */
	const appear = (sel: Sel, opacity: number, delay = 0) => enter
		? sel.style('opacity', 0).transition().delay(delay).duration(500).style('opacity', opacity)
		: sel.style('opacity', opacity)

	const yTicks = scaleLinear().domain(yd).ticks(4)
	const { root, iw, ih } = frame(svg, W, H, yTicks.map(props.yFormat))
	const x = scaleLinear().domain(xd).range([0, iw])
	const y = scaleLinear().domain(yd).range(props.reverseY ? [0, ih] : [ih, 0])

	// Clipped to the plot across, with room above and below for a dot on the edge.
	const clip = svg.selectAll('defs').data([0]).join('defs')
		.selectAll('clipPath').data([0]).join('clipPath').attr('id', clipId)
		.selectAll('rect').data([0]).join('rect')
	clip.attr('x', -4).attr('y', -8).attr('width', iw + 8).attr('height', ih + 16)

	move(layer(root, 'vc-y vc-axis'), mode)
		.call(axisLeft(y).tickValues(yTicks).tickFormat(v => props.yFormat(+v)).tickSize(-iw).tickPadding(8))
	move(layer(root, 'vc-x vc-axis').attr('transform', `translate(0,${ih})`), mode)
		.call(axisBottom(x).tickValues(xTickValues.value).tickFormat(v => xTick.value(+v)).tickSize(0).tickPadding(9))

	const plot = layer(root, 'vc-plot').attr('clip-path', `url(#${clipId})`)

	// Bands, clipped to what the chart shows so an open-ended one still fits.
	const bandBox = (b: Band) => {
		const a = y(Math.max(b.from, yd[0])), c = y(Math.min(b.to, yd[1]))
		return { top: Math.min(a, c), h: Math.max(0, Math.abs(a - c)) }
	}
	const bands = layer(plot, 'vc-bands').selectAll<SVGRectElement, Band>('rect')
		.data(props.bands, b => b.label).join('rect')
		.attr('x', 0).attr('width', iw).style('fill', b => b.color)
	move(bands, mode).attr('y', b => bandBox(b).top).attr('height', b => bandBox(b).h)
	appear(bands, 0.13)

	// The highlight sweep, entry only: a band grows across the range behind a thin
	// leading line, holds a moment, and fades. A data update lets a running sweep
	// finish (data often settles just after first sight); a resize clears it.
	const sweep = layer(plot, 'vc-sweep')
	if (mode !== 'update') {
		sweep.interrupt('fade').style('opacity', 1)
		sweep.selectAll('*').remove()
	}
	const hl = props.highlight
	const a = hl ? x(Math.max(hl.from, xd[0])) : 0, b = hl ? x(Math.min(hl.to, xd[1])) : 0
	if (enter && hl && b - a > 4) {
		const start = DRAW_MS + 300, run = 1200
		sweep.append('rect').attr('x', a).attr('width', 0).attr('height', ih)
			.transition().delay(start).duration(run).ease(easeLinear).attr('width', b - a)
		sweep.append('line').attr('x1', a).attr('x2', a).attr('y2', ih)
			.transition().delay(start).duration(run).ease(easeLinear).attr('x1', b).attr('x2', b)
		sweep.append('text').attr('x', a + 6).attr('y', 14).text(hl.label).style('opacity', 0)
			.transition().delay(start).duration(400).style('opacity', 1)
		sweep.transition('fade').delay(start + run + 900).duration(700).style('opacity', 0)
			.on('end', () => sweep.selectAll('*').remove())
	}

	// Ground shaded under a line, from its first point to its last.
	const floor = y(yd[0])
	const areas = layer(plot, 'vc-areas').selectAll<SVGPathElement, ChartSeries>('path')
		.data(sorted.value.filter(s => s.area), s => s.key).join('path')
		.style('fill', s => s.color)
		.each(function (s) {
			const pts = s.points.filter(ok)
			setPath(select(this), area<Pt>().x(p => x(p.x)).y0(floor).y1(p => y(p.y)).curve(curveMonotoneX)(pts) ?? '', pts.length, mode)
		})
	appear(areas, 0.16, DRAW_MS * 0.5)

	// Progress: the distance travelled since the start of the range, and where that started.
	const c = change.value, ps = progressSeries.value
	const progressPts = c && ps && c.verdict !== 'steady'
		? [ps.points.filter(p => ok(p) && p.x >= c.startX && p.x <= c.endX) as Pt[]] : []
	const progress = layer(plot, 'vc-progress').selectAll<SVGPathElement, Pt[]>('path')
		.data(progressPts).join('path')
		.style('fill', changeColor.value)
		.each(function (pts) {
			setPath(select(this), area<Pt>().x(p => x(p.x)).y0(y(c!.start)).y1(p => y(p.y)).curve(curveMonotoneX)(pts) ?? '', pts.length, mode)
		})
	appear(progress, 0.14, DRAW_MS)

	const start = layer(plot, 'vc-start').selectAll<SVGGElement, number>('g')
		.data(c ? [c.start] : []).join(e => {
			const g = e.append('g')
			g.append('line')
			g.append('text').attr('x', 4).attr('dy', 14)
			return g
		})
	start.select('line').attr('x2', iw)
	start.select('text').text(v => `Start ${props.yFormat(v)}`)
	move(start, mode).attr('transform', v => `translate(0,${y(v)})`)
	appear(start, 1, DRAW_MS)

	// Lines.
	const lines = layer(plot, 'vc-lines').selectAll<SVGPathElement, ChartSeries>('path')
		.data(sorted.value.filter(s => s.kind === 'line'), s => s.key).join('path')
		.style('stroke', s => s.color)
		.attr('stroke-width', s => s.width ?? 2)
		.style('stroke-dasharray', s => s.dash?.join(' ') ?? null)
		.style('stroke-dashoffset', null)
		.style('opacity', 1)
	lines.each(function (s) {
		const pts = s.connectGaps ? s.points.filter(ok) : s.points
		const gen = line<SeriesPoint>().x(p => x(p.x)).y(p => y(p.y!)).defined(ok).curve(s.straight ? curveLinear : curveMonotoneX)
		const path = select(this)
		setPath(path, gen(pts) ?? '', pts.length, mode)
		if (enter) s.dash ? appear(path, 1) : drawLineIn(path)
	})

	// Dots, keyed by series and time so they slide when the range changes.
	type Dot = { key: string; p: Pt; s: ChartSeries; i: number; n: number }
	const dots: Dot[] = sorted.value.filter(s => s.kind === 'dots').flatMap(s => {
		const seen = new Map<number, number>()
		const pts = s.points.filter(ok)
		return pts.map((p, i) => {
			const k = seen.get(p.x) ?? 0
			seen.set(p.x, k + 1)
			return { key: `${s.key}|${p.x}|${k}`, p, s, i, n: pts.length }
		})
	})
	const r = (d: Dot) => ((d.s.size ?? 7) * (d.p.emphasis ? 1.8 : 1)) / 2
	const circles = layer(plot, 'vc-dots').selectAll<SVGCircleElement, Dot>('circle')
		.data(dots, d => d.key).join(
			e => e.append('circle').attr('cx', d => x(d.p.x)).attr('cy', d => y(d.p.y)).attr('r', mode === 'update' ? 0 : r),
			u => u,
			ex => { mode === 'update' ? ex.transition().duration(300).style('opacity', 0).remove() : ex.remove() },
		)
		.style('opacity', null)
		.style('fill', d => d.s.color)
		.style('stroke', d => (d.p.emphasis ? 'var(--text-color)' : 'none'))
		.attr('stroke-width', d => (d.p.emphasis ? 2 : 0))
	move(circles, mode).attr('cx', d => x(d.p.x)).attr('cy', d => y(d.p.y)).attr('r', r)
	if (enter) {
		circles.attr('r', 0).transition()
			.delay(d => DRAW_MS * 0.8 + (d.i / d.n) * 400).duration(350).ease(easeBackOut)
			.attr('r', r)
	}

	// The marker on the latest value of the progress line.
	const end = layer(plot, 'vc-end').selectAll<SVGCircleElement, number>('circle')
		.data(c && ps ? [0] : []).join('circle')
		.attr('r', 5.5).style('fill', () => ps?.color ?? null)
	if (c) move(end, mode).attr('cx', x(c.endX)).attr('cy', y(c.end))
	appear(end, 1, DRAW_MS)

	const goals = layer(plot, 'vc-goals').selectAll<SVGGElement, GoalLine>('g')
		.data(props.goals, g => g.label).join(e => {
			const g = e.append('g')
			g.append('line')
			g.append('text').attr('x', 4).attr('dy', -5)
			return g
		})
	goals.select('line').attr('x2', iw).style('stroke', g => g.color)
	goals.select('text').style('fill', g => g.color).text(g => g.label)
	move(goals, mode).attr('transform', g => `translate(0,${y(g.value)})`)
	appear(goals, 1, DRAW_MS * 0.6)

	hitArea(root, iw, ih, showTip, tip.leave)
		.selectAll('line').data([0]).join('line').attr('y1', 0).attr('y2', ih)
	scales = { x, y, plot: root.node() as SVGGElement }
}

function showTip(ev: PointerEvent) {
	const sc = scales, candidates = tipRows.value
	if (!sc || !candidates.length) return
	const [mx] = pointer(ev, sc.plot)
	const row = candidates[bisector<Row, number>(r => r.x).center(candidates, sc.x.invert(mx))]
	const px = sc.x(row.x)
	const cross = select(sc.plot).select('.vc-cross').style('display', null)
	cross.select('line').attr('x1', px).attr('x2', px)
	cross.selectAll<SVGCircleElement, ChartSeries>('circle')
		.data(loud.value.filter(s => typeof row[s.key] === 'number'), s => s.key).join('circle')
		.attr('r', 4).attr('cx', px).attr('cy', s => sc.y(row[s.key] as number)).style('fill', s => s.color)
	tip.show(ev, template(row))
}

useRedraw(svgRef, shown, [width, chartHeight],
	[() => props.series, () => props.goals, () => props.bands, () => props.reverseY, rangeDays],
	mode => { tip.hide(); draw(mode) })
</script>

<template>
	<div class="ts-chart">
		<div v-if="change || rangeOptions.length" class="vc-progress">
			<p v-if="change" class="vc-change" :class="change.verdict">
				<span class="vc-arrow" aria-hidden="true">{{ arrow }}</span>
				{{ change.text }}
			</p>
			<div v-if="rangeOptions.length" class="vc-range" role="group" aria-label="Time range">
				<button v-for="r in rangeOptions" :key="r.label" type="button"
					:aria-pressed="rangeDays === r.days" :class="{ on: rangeDays === r.days }"
					@click="rangeDays = r.days">{{ r.label }}</button>
				<button type="button" :aria-pressed="rangeDays === null" :class="{ on: rangeDays === null }"
					@click="rangeDays = null">All</button>
			</div>
		</div>
		<div v-if="yLabel || (legend && legendItems.length > 1)" class="vc-head">
			<span v-if="yLabel" class="vc-unit">{{ yLabel }}</span>
			<ul v-if="legend && legendItems.length > 1" class="vc-legend">
				<li v-for="item in legendItems" :key="item.label">
					<span class="vc-sw" :class="[item.kind, { dash: item.dash }]" :style="{ '--c': item.color }"></span>
					{{ item.label }}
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
.ts-chart { width: 100%; }

.vc-progress { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 14px; margin-bottom: 10px; }
.vc-change {
	display: inline-flex; align-items: center; gap: 6px; margin: 0;
	padding: 5px 12px 5px 10px; border-radius: 999px;
	font-size: 0.86rem; font-weight: 600; color: var(--text-secondary); background: var(--surface-2);
}
.vc-change.better { color: var(--success-color); background: var(--success-soft); }
.vc-change.worse { color: var(--warning-color); background: var(--warning-soft); }
.vc-arrow { font-size: 1rem; line-height: 1; }
.vc-range { display: inline-flex; margin-left: auto; padding: 2px; border-radius: 999px; background: var(--surface-2); }
.vc-range button {
	border: none; background: none; cursor: pointer; font: inherit;
	font-size: 0.78rem; font-weight: 600; color: var(--text-muted);
	padding: 4px 10px; border-radius: 999px; min-width: 36px;
}
.vc-range button:hover { color: var(--text-color); }
.vc-range button.on { background: var(--surface-color); color: var(--text-color); box-shadow: 0 0 0 1px var(--card-edge); }
</style>
