<script setup lang="ts">
/**
 * How hard the running was, week by week: easy time stands above the line, hard
 * time hangs below it, deeper colours for harder zones. Good balance is a tall
 * top and a shallow bottom.
 */
import { computed } from 'vue'
import { format } from 'date-fns'
import ChartHead from './ChartHead.vue'
import PlotBox from './PlotBox.vue'
import { weekTick } from './charts'
import { useScrub } from './scrub'
import { PULSE_ZONES as ZONES } from '@/utils/analysis'

/** Minutes in each of the five zones, one row a week, oldest first. */
const props = withDefaults(defineProps<{ weeks: { label: string; start: Date; mins: number[] }[]; height?: number }>(), { height: 250 })

const sum = (v: number[]) => v.reduce((a, b) => a + b, 0)
const { at, on } = useScrub(() => props.weeks.length)

/** The week pointed at, or all of them together. */
const mins = computed(() => (at.value === null ? ZONES.map((_, z) => sum(props.weeks.map(w => w.mins[z]))) : props.weeks[at.value].mins))
const total = computed(() => sum(mins.value))
const share = (v: number) => (total.value ? Math.round((v / total.value) * 100) : 0)
const time = (m: number) => (m >= 90 ? `${Math.round(m / 6) / 10} hours` : `${Math.round(m)} min`)
const head = computed(() => ({
	value: total.value ? String(share(mins.value[0] + mins.value[1])) : '–',
	note: at.value === null ? `of your running was easy, ${time(total.value)} in ${props.weeks.length} weeks`
		: total.value ? `easy in the week of ${format(props.weeks[at.value].start, 'd MMMM')}, ${time(total.value)} of running` : `No heart rate in the week of ${format(props.weeks[at.value].start, 'd MMMM')}`,
}))

function layout(w: number, h: number) {
	const n = props.weeks.length, cw = w / n, bw = Math.min(cw * 0.74, 64), H = h - 26
	const up = Math.max(1, ...props.weeks.map(k => k.mins[0] + k.mins[1])), down = Math.max(1, ...props.weeks.map(k => sum(k.mins.slice(2))))
	const px = (H - 4) / (up + down), zero = up * px
	return {
		bw, zero,
		cols: props.weeks.map((k, i) => {
			let a = zero - 2, b = zero + 2
			const blocks = k.mins.flatMap((m, z) => {
				if (m <= 0) return []
				const full = m * px, y = z < 2 ? (a -= full) : b
				if (z >= 2) b += full
				return [{ z, y, h: Math.max(1.5, full - 2) }]
			})
			return { i, x: i * cw + (cw - bw) / 2, blocks, tick: weekTick(props.weeks.map(q => q.label), i, cw < 38) }
		}),
	}
}
const aria = computed(() => `Easy running per week: ${props.weeks.map(w => `${format(w.start, 'd MMM')} ${sum(w.mins) ? Math.round(((w.mins[0] + w.mins[1]) / sum(w.mins)) * 100) : 0}%`).join(', ')}`)
</script>

<template>
	<div>
		<ChartHead :value="head.value" unit="%" :note="head.note" />
		<PlotBox v-slot="s" :height="height">
			<svg v-for="g in [layout(s.w, s.h)]" :key="0" role="img" tabindex="0" :aria-label="aria" v-on="on">
				<rect width="100%" height="100%" fill="transparent" />
				<g v-for="c in g.cols" :key="c.i" class="col" :class="{ dim: at !== null && at !== c.i }">
					<rect v-for="b in c.blocks" :key="b.z" :class="b.z < 2 ? 'grow' : 'drop'" :style="{ '--d': `${c.i * 0.035}s` }" :x="c.x" :y="b.y" :width="g.bw" :height="b.h" :rx="Math.min(5, b.h / 2)" :fill="ZONES[b.z].color" />
					<text :x="c.x + g.bw / 2" :y="s.h - 4" text-anchor="middle" :class="{ strong: c.i === weeks.length - 1 }" :style="{ fontSize: '12px' }">{{ c.tick }}</text>
				</g>
				<line x1="0" :x2="s.w" :y1="g.zero" :y2="g.zero" stroke="var(--text-color)" stroke-width="1.5" stroke-opacity=".55" />
			</svg>
		</PlotBox>
		<ul class="zones">
			<li v-for="(z, i) in ZONES" :key="z.name">
				<span class="z-pct">{{ share(mins[i]) }}%</span>
				<span class="z-name"><i :style="{ background: z.color }" />{{ z.name }}</span>
			</li>
		</ul>
	</div>
</template>

<style scoped>
.zones { list-style: none; margin: 18px 0 0; padding: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
.zones li { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.z-pct { font-size: 1.25rem; font-weight: 750; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.z-name { display: flex; align-items: center; gap: 6px; font-size: 0.82rem; color: var(--text-secondary); }
.z-name i { width: 11px; height: 11px; border-radius: 3px; flex-shrink: 0; }
@media (max-width: 520px) { .z-name { flex-direction: column; align-items: flex-start; gap: 4px; font-size: 0.74rem; } .z-name i { width: 100%; height: 6px; } }
</style>
