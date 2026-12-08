<script setup lang="ts">
import { ref } from 'vue'
import CountUp from '@/components/stats/CountUp.vue'
import { useInView } from '@/components/charts/motion'
/** The week at a glance: each tile is a number and how far along it is, and opens its tab. */
export interface WeekTile {
	key: string
	label: string
	value: string
	note: string
	/** 0–100, or null when there is nothing to measure against. */
	pct: number | null
	color: string
	tab: string
}
defineProps<{ tiles: WeekTile[] }>()

/** The bars fill once the tiles are on screen, not while they're still below the fold. */
const el = ref<HTMLElement>()
const playing = useInView(el)
</script>

<template>
	<div ref="el" class="wt" :class="{ playing }">
		<router-link v-for="t in tiles" :key="t.key" :to="{ query: { tab: t.tab } }" class="wt-tile" :style="{ '--c': t.color }">
			<span class="wt-label">{{ t.label }}</span>
			<span class="wt-value"><CountUp :value="t.value" /></span>
			<span v-if="t.pct !== null" class="wt-track" role="progressbar" :aria-label="t.label" :aria-valuenow="Math.round(t.pct)"
				aria-valuemin="0" aria-valuemax="100"><span class="wt-fill" :style="{ width: Math.min(100, t.pct) + '%' }" /></span>
			<span class="wt-note">{{ t.note }}</span>
		</router-link>
	</div>
</template>

<style scoped>
.wt { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 16px; }
.wt-tile { display: flex; flex-direction: column; gap: 6px; padding: 14px 16px; border-radius: var(--radius); background: color-mix(in srgb, var(--c) 11%, var(--surface-color)); border: 1px solid transparent; color: inherit; min-width: 0; transition: border-color 0.15s; }
.wt-tile:hover { border-color: var(--c); }
.wt-label { font-size: 0.8rem; color: var(--text-secondary); font-weight: 600; }
.wt-value { font-family: var(--font-display); font-size: 1.6rem; font-weight: 600; line-height: 1.15; color: var(--text-color); }
.wt-track { height: 8px; border-radius: 999px; background: color-mix(in srgb, var(--c) 22%, transparent); overflow: hidden; }
.wt-fill { display: block; height: 100%; border-radius: inherit; background: var(--c); animation: wt-grow 0.8s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
@keyframes wt-grow { from { width: 0; } }
.wt:not(.playing) .wt-fill { animation-play-state: paused; }
.wt-note { font-size: 0.76rem; color: var(--text-muted); line-height: 1.35; }
@media (max-width: 900px) { .wt { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; } }
@media (max-width: 520px) { .wt-tile { padding: 12px; } .wt-value { font-size: 1.3rem; } }
@media (prefers-reduced-motion: reduce) { .wt-fill { animation: none; } }
</style>
