<script setup lang="ts">
/** A block for every day trained: coloured by sport, as tall as the day was hard. */
import { computed } from 'vue'
import { format, parseISO } from 'date-fns'
import { completed, effortPoints, sportOf, today } from '@/stats'
import { dayMarks } from '@/utils/progressCards'
import type { SportType } from '@/utils/workouts'

const props = defineProps<{ w: number; h: number }>()

const NAMES: Partial<Record<SportType, string>> = { running: 'Running', gym: 'Gym', bike: 'Cycling' }
const color = (s: SportType) => `var(--color-${NAMES[s] ? s : 'other'}-primary)`
const LEFT = 38

const sessions = computed(() => completed.value.map(w => ({ date: w.date.slice(0, 10), sport: sportOf(w) })))
/** As many weeks as fit at a readable size, up to half a year. */
const weeks = computed(() => Math.max(8, Math.min(26, Math.floor((props.w - LEFT) / 30))))
const g = computed(() => {
	const cw = (props.w - LEFT) / weeks.value, ch = (props.h - 22) / 7, bw = Math.min(cw - 4, 40)
	const marks = dayMarks(sessions.value, effortPoints.value, today.value, weeks.value).map(d => {
		const h = (ch - 4) * (0.28 + 0.72 * d.size), n = Math.min(2, d.sports.length), w = (bw - (n - 1) * 2) / Math.max(1, n)
		return {
			...d, x: LEFT + d.col * cw, y: (d.row + 1) * ch - 2, h,
			blocks: d.sports.slice(0, 2).map((s, k) => ({ x: LEFT + d.col * cw + k * (w + 2), w, c: color(s) })),
			tip: `${format(parseISO(d.date), 'EEE d MMM')}: ${d.sports.map(s => NAMES[s] ?? 'Other').join(' and ') || 'rest'}${d.load ? `, load ${Math.round(d.load)}` : ''}`,
		}
	})
	const months = marks.filter(d => d.row === 0 && +d.date.slice(8) <= 7).map(d => ({ x: d.x, text: format(parseISO(d.date), 'MMM') }))
	return { ch, bw, marks, months }
})
const trained = computed(() => g.value.marks.filter(d => d.sports.length).length)
</script>

<template>
	<svg role="img" :aria-label="`Trained on ${trained} of the last ${g.marks.length} days`">
		<text v-for="(d, i) in ['Mon', '', 'Wed', '', 'Fri', '', 'Sun']" :key="i" :y="(i + 1) * g.ch - 4">{{ d }}</text>
		<g v-for="d in g.marks" :key="d.date" class="grow" :style="{ '--d': `${0.05 + d.col * 0.03 + d.row * 0.015}s` }" :data-t="d.tip">
			<rect v-if="!d.sports.length" :x="d.x" :y="d.y - 2" :width="g.bw" height="2" rx="1" fill="var(--text-muted)" opacity=".5" />
			<rect v-for="(b, k) in d.blocks" :key="k" :x="b.x" :y="d.y - d.h" :width="b.w" :height="d.h" :rx="Math.min(4, d.h / 2.5, b.w / 3)" :fill="b.c" />
		</g>
		<text v-for="m in g.months" :key="m.text" :x="m.x" :y="h - 3">{{ m.text }}</text>
	</svg>
</template>
