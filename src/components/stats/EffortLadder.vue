<script setup lang="ts">
/**
 * Your best times as lanes. Each lane is the whole distance, and the lit part is
 * how far you had come when the goal's clock stopped, so the gap to the line is
 * the ground still to win.
 */
import { computed, ref } from 'vue'
import { fmtTime } from '@/utils/vdot'
import { useInView } from '@/components/charts/motion'

const props = defineProps<{
	rows: { name: string; secs: number; goalSecs: number; gapSecs: number }[]
	goalName: string
	color: string
}>()
const el = ref<HTMLElement>()
const playing = useInView(el)

const KM: Record<string, number> = { '1 km': 1, '5 km': 5, '10 km': 10, 'Half marathon': 21.1, Marathon: 42.2 }
const lanes = computed(() => props.rows.map(r => {
	const km = KM[r.name] ?? 1, share = Math.min(1, r.goalSecs / r.secs), short = Math.round((1 - share) * km * 1000)
	// The short distance in tenths, the long ones by the kilometre: enough blocks to see the gap.
	const n = km <= 1 ? 10 : Math.round(km)
	return {
		...r, there: r.gapSecs <= 0,
		blocks: Array.from({ length: n }, (_, i) => Math.max(0, Math.min(1, share * n - i))),
		gap: r.gapSecs <= 0 ? `${fmtTime(-r.gapSecs)} faster than the goal needs` : `${fmtTime(r.gapSecs)} to find, ${short.toLocaleString()} m short of the line`,
	}
}))
</script>

<template>
	<ul ref="el" class="lanes" :class="{ playing }" :style="{ '--c': color }">
		<li v-for="(r, k) in lanes" :key="r.name" :style="{ '--k': k }">
			<span class="name">{{ r.name }}</span>
			<span class="time">{{ fmtTime(r.secs) }}</span>
			<span class="lane" role="img" :aria-label="`${r.name}: best ${fmtTime(r.secs)}, ${goalName} needs ${fmtTime(r.goalSecs)}`">
				<i v-for="(b, i) in r.blocks" :key="i" :style="{ '--i': i / r.blocks.length }"><b :style="{ width: `${b * 100}%` }" /></i>
				<span class="line" />
			</span>
			<span class="gap" :class="{ there: r.there }">{{ r.gap }}</span>
			<span class="need">Needs {{ fmtTime(r.goalSecs) }}</span>
		</li>
	</ul>
</template>

<style scoped>
.lanes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 26px; }
.lanes li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; gap: 4px 16px; }
.name { font-size: 1.05rem; font-weight: 700; }
.time { font-size: 1.7rem; font-weight: 800; font-stretch: 110%; letter-spacing: -0.04em; line-height: 1; font-variant-numeric: tabular-nums; }
.lane { grid-column: 1 / -1; position: relative; display: flex; gap: 3px; height: 26px; margin: 6px 14px 4px 0; }
.lane i { flex: 1; min-width: 0; border-radius: 5px; overflow: hidden; background: color-mix(in srgb, var(--c) 18%, var(--graph-soft)); opacity: 0.95; }
.lane b { display: block; height: 100%; background: var(--c); transform-origin: left; animation: run 0.25s calc(var(--k) * 0.12s + var(--i) * 0.9s) linear backwards; }
.lanes:not(.playing) b { animation-play-state: paused; }
@keyframes run { from { transform: scaleX(0); } }
/* The finish line. */
.line { position: absolute; right: -14px; top: -5px; bottom: -5px; width: 8px; border-radius: 2px; background: repeating-conic-gradient(var(--text-color) 0 25%, transparent 0 50%) 0 0 / 8px 8px; }
.gap, .need { font-size: 0.86rem; color: var(--text-secondary); }
.gap.there { color: var(--success-color); font-weight: 650; }
</style>
