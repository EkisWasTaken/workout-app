<script setup lang="ts">
/**
 * Fitness, freshness and the training behind them on one time axis: the ridge
 * is what you have built, the bars under it how rested you were each day, and
 * the blocks at the bottom the week's load by sport.
 */
import { computed, ref } from 'vue'
import { format, parseISO } from 'date-fns'
import PlotBox from './PlotBox.vue'
import RangePicker from './RangePicker.vue'
import { useScrub } from './scrub'
import { monthMarks, weekColumns } from '@/utils/weekGraphs'
import { FORM_STATUS } from '@/utils/formStatus'
import { formLabelOf, type LoadPoint } from '@/utils/progress'
import type { SportType } from '@/utils/workouts'

const props = defineProps<{ series: LoadPoint[]; efforts: { date: Date; effort: number; sport: SportType }[] }>()

const options = computed(() => [{ key: 91, label: '3M' }, { key: 182, label: '6M' }].filter(o => o.key < props.series.length * 0.95).concat({ key: 0, label: 'All' }))
const picked = ref(91)
const range = computed({ get: () => (options.value.some(o => o.key === picked.value) ? picked.value : 0), set: v => { picked.value = v } })
const days = computed(() => (range.value ? props.series.slice(-range.value) : props.series))
const { at, on } = useScrub(() => days.value.length)

const SPORTS = ['running', 'gym', 'bike', 'other'] as const
const NAMES = { running: 'Running', gym: 'Gym', bike: 'Cycling', other: 'Other' }
const kind = (s: SportType) => (SPORTS.find(k => k === s) ?? 'other')
const t = (d: string) => parseISO(d).getTime()
const weeks = computed(() => {
	const d = days.value
	return weekColumns(t(d[0].date), t(d[d.length - 1].date), 60).map(c => {
		const inside = props.efforts.filter(e => e.date.getTime() >= c.start && e.date.getTime() < c.end)
		const by = SPORTS.map(s => ({ s, v: inside.filter(e => kind(e.sport) === s).reduce((a, e) => a + e.effort, 0) })).filter(b => b.v > 0)
		return { ...c, by, total: by.reduce((a, b) => a + b.v, 0) }
	})
})
const used = computed(() => SPORTS.filter(s => weeks.value.some(w => w.by.some(b => b.s === s))))

const day = computed(() => days.value[at.value ?? days.value.length - 1])
const week = computed(() => weeks.value.find(w => t(day.value.date) >= w.start && t(day.value.date) < w.end))
const COLORS = { fresh: 'var(--success-color)', neutral: 'var(--text-secondary)', building: 'var(--warning-color)', strained: 'var(--danger-color)' }
const status = computed(() => formLabelOf(day.value.form))
const signed = (v: number) => `${Math.round(v) > 0 ? '+' : ''}${Math.round(v)}`

function layout(w: number, h: number) {
	const d = days.value, n = d.length, dx = w / n, H = h - 24
	// Three strips, each on its own scale, sharing only the time they stand on.
	const A = { top: 26, bottom: H * 0.5 }, B = { top: H * 0.5 + 34, bottom: H * 0.74 }, C = { top: H * 0.74 + 34, bottom: H }
	const fMax = Math.max(1, ...d.map(p => p.fitness)), fMin = Math.min(...d.map(p => p.fitness)), lo = fMin > fMax * 0.35 ? fMin * 0.8 : 0
	const fy = (v: number) => A.bottom - ((v - lo) / (fMax - lo)) * (A.bottom - A.top)
	const hi = Math.max(5, ...d.map(p => p.form)), low = Math.min(-5, ...d.map(p => p.form)), k = (B.bottom - B.top) / (hi - low), zero = B.top + hi * k
	const wMax = Math.max(1, ...weeks.value.map(c => c.total))
	const start = t(d[0].date), span = t(d[n - 1].date) + 86_400_000 - start
	const line = d.map((p, i) => `${((i + 0.5) * dx).toFixed(1)},${fy(p.fitness).toFixed(1)}`).join('L')
	const x = (time: number) => ((time - start) / span) * w
	return {
		A, B, C, dx, zero, line: `M0,${fy(d[0].fitness)}L${line}L${w},${fy(d[n - 1].fitness)}`,
		form: d.map((p, i) => ({ i, x: i * dx, y: p.form >= 0 ? zero - p.form * k : zero, h: Math.max(1, Math.abs(p.form) * k), up: p.form >= 0, c: COLORS[formLabelOf(p.form)] })),
		load: weeks.value.map((c, i) => {
			const a = Math.max(0, x(c.start)), b = Math.min(w, x(c.end)), gap = Math.min(5, (b - a) * 0.22)
			let y = C.bottom
			return { i, x: a, w: Math.max(1, b - a - gap), blocks: c.by.map(s => { const full = (s.v / wMax) * (C.bottom - C.top); y -= full; return { s: s.s, y, h: Math.max(1, full - 2) } }), c }
		}),
		months: monthMarks(d.map(p => ({ start: t(p.date), end: t(p.date) + 86_400_000 })), dx, 40),
		px: (i: number) => (i + 0.5) * dx, fy,
	}
}
</script>

<template>
	<div>
		<div class="fh">
			<dl aria-live="polite">
				<div><dt>Fitness</dt><dd>{{ Math.round(day.fitness) }}</dd></div>
				<div><dt>Freshness</dt><dd>{{ signed(day.form) }}<small :style="{ color: COLORS[status] }">{{ FORM_STATUS[status].word }}</small></dd></div>
				<div><dt>Load this week</dt><dd>{{ Math.round(week?.total ?? 0) }}</dd></div>
			</dl>
			<div class="fh-side">
				<RangePicker v-if="options.length > 1" v-model="range" :options="options" />
				<span>{{ at === null ? 'Today' : format(parseISO(day.date), 'EEE d MMM') }}</span>
			</div>
		</div>
		<PlotBox v-slot="s" :height="430">
			<svg v-for="g in [layout(s.w, s.h)]" :key="range" role="img" tabindex="0" v-on="on"
				:aria-label="`Fitness ${Math.round(days[0].fitness)} on ${format(parseISO(days[0].date), 'd MMMM')}, ${Math.round(days[days.length - 1].fitness)} today. Freshness ${signed(days[days.length - 1].form)}.`">
				<rect width="100%" height="100%" fill="transparent" />
				<path class="fade" style="--d: .1s" :d="`${g.line}V${g.A.bottom}H0Z`" fill="var(--graph-soft)" />
				<path class="draw" pathLength="1" :d="g.line" fill="none" stroke="var(--primary-color)" stroke-width="5" stroke-linejoin="round" />
				<rect v-for="b in g.form" :key="b.i" :class="b.up ? 'grow' : 'drop'" :style="{ '--d': `${0.2 + (b.i / days.length) * 0.5}s` }" :x="b.x" :y="b.y" :width="Math.max(1, g.dx * 0.74)" :height="b.h" :rx="Math.min(3, g.dx * 0.37)" :fill="b.c" />
				<g v-for="c in g.load" :key="c.i">
					<rect v-for="b in c.blocks" :key="b.s" class="grow" :style="{ '--d': `${0.4 + c.i * 0.03}s` }" :x="c.x" :y="b.y" :width="c.w" :height="b.h" :rx="Math.min(5, b.h / 2, c.w / 3)" :fill="`var(--color-${b.s}-primary)`" :opacity="at === null || c.c === week ? 1 : 0.45" />
				</g>
				<g class="fade">
					<text class="strong" x="0" y="13">Fitness</text>
					<text class="strong" x="0" :y="g.B.top - 14">Freshness<tspan dx="8" class="hint">up is rested, down is tired</tspan></text>
					<text class="strong" x="0" :y="g.C.top - 14">Load each week</text>
					<text v-for="m in g.months" :key="m.i" :x="m.i * g.dx + 1" :y="s.h - 4">{{ format(m.t, 'MMM') }}</text>
				</g>
				<g v-if="at !== null" pointer-events="none">
					<line :x1="g.px(at)" :x2="g.px(at)" :y1="g.A.top - 6" :y2="g.C.bottom" stroke="var(--text-color)" stroke-opacity=".6" stroke-width="1.5" />
					<circle :cx="g.px(at)" :cy="g.fy(day.fitness)" r="7" fill="var(--text-color)" stroke="var(--primary-color)" stroke-width="4" />
				</g>
				<circle v-else class="pop" style="--d: .9s" :cx="g.px(days.length - 1)" :cy="g.fy(day.fitness)" r="7" fill="var(--text-color)" stroke="var(--primary-color)" stroke-width="4" />
			</svg>
		</PlotBox>
		<p class="key"><span v-for="s in used" :key="s"><i :style="{ background: `var(--color-${s}-primary)` }" />{{ NAMES[s] }}</span></p>
	</div>
</template>

<style scoped>
.fh { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 12px 24px; margin-bottom: 20px; }
dl { display: flex; flex-wrap: wrap; gap: 10px 34px; margin: 0; }
dt { font-size: 0.86rem; color: var(--text-secondary); }
dd { margin: 3px 0 0; font-size: clamp(1.9rem, 4vw, 2.6rem); font-weight: 800; font-stretch: 112%; letter-spacing: -0.045em; line-height: 1; font-variant-numeric: tabular-nums; }
dd small { margin-left: 8px; font-size: 0.95rem; font-weight: 700; font-stretch: 100%; letter-spacing: -0.01em; }
.fh-side { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; font-size: 0.88rem; font-weight: 650; color: var(--text-secondary); }
.hint { fill: var(--text-muted); font-weight: 500; font-size: 12.5px; letter-spacing: 0; }
.key { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 14px 0 0; font-size: 0.84rem; color: var(--text-secondary); }
.key span { display: inline-flex; align-items: center; gap: 7px; }
.key i { width: 13px; height: 13px; border-radius: 4px; }
@media (max-width: 520px) { dl { gap: 10px 22px; } .fh-side { flex-direction: row; align-items: center; } dd small { display: block; margin: 4px 0 0; } }
</style>
