<script setup lang="ts">
/**
 * A recording as rows of columns over one clock: pace, heart rate, climb. Each
 * row has its own scale, and pointing at a moment reads every row at once.
 */
import { computed } from 'vue'
import { fmtSecs } from '@/utils/analysis'
import PlotBox from './PlotBox.vue'
import { useScrub } from './scrub'

export interface StreamTrack {
	key: string
	label: string
	unit: string
	color: string
	/** One value per `time` sample. */
	values: (number | null)[]
	format: (v: number) => string
	/** Smaller values draw taller: pace, where faster should look like more. */
	reverse?: boolean
	/** Said when no moment is pointed at. */
	summary: string
	note?: string
	/** Hold the last value through gaps, for sensors that only write now and then. */
	connectGaps?: boolean
}
const props = defineProps<{ time: number[]; tracks: StreamTrack[] }>()

const COLS = 72
const from = computed(() => props.time[0] ?? 0)
const span = computed(() => Math.max(1, (props.time[props.time.length - 1] ?? 1) - from.value))
const cols = computed(() => Math.max(1, Math.min(COLS, props.time.length)))
const { at, on } = useScrub(() => cols.value)

const rows = computed(() => props.tracks.map(tr => {
	const sum = new Array<number>(cols.value).fill(0), n = new Array<number>(cols.value).fill(0)
	props.time.forEach((t, i) => {
		const v = tr.values[i]
		if (v === null || v === undefined || !Number.isFinite(v)) return
		const k = Math.min(cols.value - 1, Math.floor(((t - from.value) / span.value) * cols.value))
		sum[k] += v; n[k]++
	})
	const v: (number | null)[] = sum.map((s, k) => (n[k] ? s / n[k] : null))
	if (tr.connectGaps) for (let k = 1; k < v.length; k++) v[k] ??= v[k - 1]
	// One stop or satellite slip must not flatten the rest: the outer 2% only sets how tall, never whether.
	const s = v.filter((x): x is number => x !== null).sort((a, b) => a - b), cut = s.length > 30 ? Math.ceil(s.length * 0.02) : 0
	const lo = s[cut] ?? 0, hi = s[s.length - 1 - cut] ?? 1
	const share = (x: number) => Math.max(0, Math.min(1, hi > lo ? (x - lo) / (hi - lo) : 0.5))
	return { tr, v, tall: v.map(x => (x === null ? 0 : 0.16 + 0.84 * (tr.reverse ? 1 - share(x) : share(x)))) }
}))

const moment = computed(() => (at.value === null ? null : fmtSecs(Math.round(((at.value + 0.5) / cols.value) * span.value))))
const reading = (r: (typeof rows.value)[number]) => {
	if (at.value === null) return r.tr.summary
	const v = r.v[at.value]
	return v === null ? 'no reading' : r.tr.format(v)
}
/** Round marks along the clock, about five of them. */
const ticks = computed(() => {
	const step = [60, 120, 300, 600, 900, 1200, 1800, 3600, 7200].find(s => span.value / s <= 6) ?? 10800
	return Array.from({ length: Math.floor(span.value / step) + 1 }, (_, i) => i * step).filter(t => t / span.value < 0.95)
})
</script>

<template>
	<div class="st">
		<section v-for="(r, i) in rows" :key="r.tr.key">
			<header>
				<h3>{{ r.tr.label }}</h3>
				<p><b>{{ reading(r) }}</b> {{ r.tr.unit }}<span>{{ moment ? `at ${moment}` : r.tr.note }}</span></p>
			</header>
			<PlotBox v-slot="s" :height="i ? 92 : 132">
				<svg role="img" :tabindex="i ? undefined : 0" :aria-label="`${r.tr.label}, ${r.tr.summary} ${r.tr.unit}`" v-on="on">
					<rect width="100%" height="100%" fill="transparent" />
					<rect v-for="(h, k) in r.tall" :key="k" class="grow col" :class="{ dim: at !== null && at !== k }" :style="{ '--d': `${k * 0.006}s` }"
						:x="(k / cols) * s.w + 0.75" :width="Math.max(1, s.w / cols - 1.5)" :y="s.h - h * s.h" :height="h * s.h" :rx="Math.min(3, s.w / cols / 3)" :fill="r.tr.color" />
				</svg>
			</PlotBox>
		</section>
		<div class="clock" aria-hidden="true"><span v-for="t in ticks" :key="t" :style="{ left: `${(t / span) * 100}%` }">{{ t ? fmtSecs(t) : 'Start' }}</span></div>
	</div>
</template>

<style scoped>
.st { display: flex; flex-direction: column; gap: 22px; }
header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 2px 16px; margin-bottom: 10px; }
h3 { margin: 0; font-size: 1rem; font-weight: 700; }
header p { margin: 0; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
header b { font-size: 1.6rem; font-weight: 800; font-stretch: 110%; letter-spacing: -0.04em; color: var(--text-color); }
header p span { margin-left: 10px; }
.clock { position: relative; height: 1.3em; margin-top: -14px; font-size: 0.82rem; font-weight: 600; color: var(--text-secondary); }
.clock span { position: absolute; white-space: nowrap; }
</style>
