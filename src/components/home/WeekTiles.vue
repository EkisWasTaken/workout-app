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
		<router-link v-for="t in tiles" :key="t.key" :to="{ query: { tab: t.tab } }" class="wt-tile" :title="`Open ${t.label.toLowerCase()} progress`" :style="{ '--c': t.color }">
			<span class="wt-label">{{ t.label }}</span>
			<span class="wt-value"><CountUp :value="t.value" /></span>
			<span v-if="t.pct !== null" class="wt-track" role="progressbar" :aria-label="t.label" :aria-valuenow="Math.round(t.pct)"
				aria-valuemin="0" aria-valuemax="100"><span class="wt-fill" :style="{ width: Math.min(100, t.pct) + '%' }" /></span>
			<span class="wt-note">{{ t.note }}</span>
		</router-link>
	</div>
</template>

<style scoped>
.wt { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; margin-bottom: 16px; }
.wt-tile { display: flex; flex-direction: column; min-width: 0; padding: 14px 18px; border-radius: var(--radius); background: var(--surface-color); box-shadow: var(--shadow-card); color: inherit; text-decoration: none; transition: background 0.15s; }
.wt-tile:hover { background: var(--surface-elevated); }
.wt-label { display: flex; align-items: center; justify-content: space-between; }
.wt-label::after { content: ''; width: 8px; height: 8px; box-sizing: border-box; border: solid var(--primary-color); border-width: 2.5px 2.5px 0 0; transform: rotate(45deg); transition: transform 0.2s; }
.wt-tile:hover .wt-label::after { transform: translateX(3px) rotate(45deg); }
.wt-label { font-weight: 650; color: var(--text-secondary); }
.wt-value { margin: 2px 0 8px; font-size: 1.75rem; font-weight: 800; font-stretch: 112%; letter-spacing: -0.05em; line-height: 1.1; white-space: nowrap; }
.wt-track { height: 14px; border-radius: 5px; box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--c) 45%, transparent); overflow: hidden; }
.wt-fill { display: block; height: 100%; border-radius: 5px; background: var(--c); animation: wt-grow 0.8s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
@keyframes wt-grow { from { width: 0; } }
.wt:not(.playing) .wt-fill { animation-play-state: paused; }
.wt-note { margin-top: 7px; font-size: 0.86rem; line-height: 1.35; color: var(--text-secondary); }
@media (max-width: 520px) { .wt { grid-template-columns: repeat(2, minmax(0, 1fr)); } .wt-tile { padding: 12px 14px; } .wt-value { font-size: 1.5rem; } }
@media (prefers-reduced-motion: reduce) { .wt-fill { animation: none; } }
</style>
