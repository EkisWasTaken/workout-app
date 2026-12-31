<script setup lang="ts">
/** Fitness as steps, one a week: solid up to now, outlined for the ones still to climb, with the race at the top. */
import { computed, watch } from 'vue'
import { format } from 'date-fns'
import { monthMarks, roadSteps, type RoadStep } from '@/utils/weekGraphs'
import { useScrub } from './scrub'

const props = defineProps<{
	w: number; h: number
	/** Fitness so far, oldest first. */
	line: { x: number; y: number }[]
	now: { x: number; y: number }
	race: { x: number; y: number }
	/** Fitness as a finish time in this race. */
	fmt: (y: number) => string
	goalLabel: string
	/** Hard efforts the estimate stands on, and other races on the way. */
	efforts?: { x: number; note?: string }[]
	races?: { x: number; note: string }[]
}>()
const emit = defineEmits<{ read: [s: RoadStep | null] }>()

const steps = computed(() => roadSteps(props.line, props.now, props.race, Math.floor(props.w / 11)))
const { at, on } = useScrub(() => steps.value.length)
watch(at, i => emit('read', i === null ? null : steps.value[i]))

const TOP = 46, BOTTOM = 24
const g = computed(() => {
	const s = steps.value, cw = props.w / s.length, bw = cw * (cw > 18 ? 0.8 : 0.74), base = props.h - BOTTOM
	const ys = s.map(k => k.y), lo = Math.min(...ys), span = Math.max(0.5, Math.max(...ys) - lo)
	const inside = <T extends { x: number }>(l: T[] | undefined, c: RoadStep) => l?.find(p => p.x >= c.start && p.x < c.end)
	const cols = s.map((k, i) => {
		// Steps, not amounts: even the lowest one is a step to stand on.
		const height = (0.16 + 0.84 * ((k.y - lo) / span)) * (base - TOP)
		// `y` becomes a place on the screen here, so the fitness itself moves to `fit`.
		return { ...k, fit: k.y, i, x: i * cw + (cw - bw) / 2, y: base - height, height, effort: k.kind === 'race' ? undefined : inside(props.efforts, k), other: k.kind === 'ahead' ? inside(props.races, k) : undefined }
	})
	const nowCol = cols.find(c => c.kind === 'now') ?? cols[cols.length - 1], taper = cols.filter(c => c.taper)
	return { cw, bw, base, cols, nowCol, raceCol: cols[cols.length - 1], taper, months: monthMarks(s, cw, 38), rx: Math.min(6, bw / 3) }
})
const mid = (c: { x: number }) => c.x + g.value.bw / 2
const labels = computed(() => {
	const { cols, nowCol, raceCol } = g.value, on = at.value === null ? null : cols[at.value]
	const place = (c: typeof cols[number], text: string, pad = 34) => {
		const x = Math.max(pad, Math.min(props.w - pad, mid(c)))
		// Clear of every step and dot the text reaches over, not only its own.
		const under = cols.filter(k => k.kind !== 'race' && Math.abs(mid(k) - x) < 28 + g.value.bw / 2)
		return { key: c.i, x, y: Math.min(...under.map(k => k.y - (k.effort ? 20 : 9))), text }
	}
	if (on && on.kind !== 'race') return [place(on, props.fmt(on.fit))]
	const out = nowCol.kind === 'race' ? [] : [place(nowCol, props.fmt(props.now.y))]
	// The start is only named when there is room for it beside today.
	if (cols[0].kind === 'past' && mid(nowCol) - mid(cols[0]) > 110) out.unshift(place(cols[0], props.fmt(cols[0].fit)))
	return raceCol.i > 0 ? out : []
})
</script>

<template>
	<svg role="img" tabindex="0" :aria-label="`From ${fmt(g.cols[0].fit)} in ${format(g.cols[0].start, 'MMMM')}, ${fmt(now.y)} today, towards ${goalLabel} on ${format(race.x, 'd MMMM')}`" v-on="on">
		<rect width="100%" height="100%" fill="transparent" />
		<g v-for="c in g.cols" :key="c.i" class="col" :class="{ dim: at !== null && at !== c.i }">
			<rect v-if="c.kind === 'ahead'" class="grow" :style="{ '--d': `${c.i * 0.02}s` }" :x="c.x + 1" :y="c.y + 1" :width="Math.max(1, g.bw - 2)" :height="c.height - 1" :rx="g.rx"
				:fill="c.taper ? 'var(--primary-soft)' : 'transparent'" stroke="var(--primary-color)" stroke-width="1.8" stroke-opacity=".75" :stroke-dasharray="c.taper ? undefined : '3 4'" />
			<rect v-else class="grow" :style="{ '--d': `${c.i * 0.02}s` }" :x="c.x" :y="c.y" :width="g.bw" :height="c.height" :rx="g.rx"
				:fill="c.kind === 'race' ? 'var(--primary-fill)' : c.kind === 'now' ? 'var(--text-color)' : 'var(--color-running-primary)'" />
			<circle v-if="c.effort" class="pop" style="--d: .9s" :cx="mid(c)" :cy="c.y - 9" r="5" fill="var(--primary-color)"><title>{{ c.effort.note }}</title></circle>
			<path v-if="c.other" class="pop" style="--d: .9s" :d="`M${mid(c)},${c.y - 4}v-16l12,5l-12,5`" fill="var(--text-color)" stroke="var(--text-color)" stroke-width="2" stroke-linejoin="round"><title>{{ c.other.note }}</title></path>
		</g>
		<g class="pop" style="--d: .8s"><path :d="`M${mid(g.raceCol)},${g.raceCol.y - 2}v-34l-24,9l24,9`" fill="var(--primary-color)" stroke="var(--primary-color)" stroke-width="3" stroke-linejoin="round" /></g>
		<g class="fade">
			<text class="strong" :x="mid(g.raceCol) - 32" :y="g.raceCol.y - 22" text-anchor="end">{{ goalLabel }}</text>
			<text v-for="l in labels" :key="l.key" class="strong" :x="l.x" :y="l.y" text-anchor="middle">{{ l.text }}</text>
			<text v-if="g.taper.length > 1 && g.taper.length * g.cw > 44" :x="g.taper[0].x + 1" :y="g.base - 9" style="fill: var(--primary-color)">Taper</text>
			<text v-for="m in g.months" :key="m.i" :x="m.i * g.cw + 1" :y="h - 4">{{ format(m.t, 'MMM') }}</text>
		</g>
	</svg>
</template>
