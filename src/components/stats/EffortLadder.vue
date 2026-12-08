<script setup lang="ts">
/** Best times per distance as bars, with a mark for what the goal needs there. */
import { ref } from 'vue'
import { fmtTime } from '@/utils/vdot'
import { useInView } from '@/components/charts/motion'

defineProps<{
	rows: { name: string; secs: number; goalSecs: number; gapSecs: number; fillPct: number }[]
	goalName: string
	color: string
}>()

/** The bars grow once the ladder is on screen, not while it's still below the fold. */
const el = ref<HTMLElement>()
const playing = useInView(el)
</script>

<template>
	<ul ref="el" class="ladder" :class="{ playing }">
		<li v-for="r in rows" :key="r.name" class="rung">
			<span class="r-name">{{ r.name }}</span>
			<span class="r-track" role="img" :aria-label="`${r.name}: best ${fmtTime(r.secs)}, ${goalName} pace needs ${fmtTime(r.goalSecs)}`">
				<span class="r-fill" :style="{ width: r.fillPct + '%', background: color }" />
				<span class="r-goal" :title="`${goalName} needs ${fmtTime(r.goalSecs)}`" />
			</span>
			<span class="r-time">{{ fmtTime(r.secs) }}</span>
			<span class="r-gap" :class="{ ok: r.gapSecs <= 0 }">
				{{ r.gapSecs <= 0 ? 'goal pace reached' : `${fmtTime(r.gapSecs)} to ${fmtTime(r.goalSecs)}` }}
			</span>
		</li>
	</ul>
</template>

<style scoped>
.ladder { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 14px; }
.rung { display: grid; grid-template-columns: 96px minmax(0, 1fr) 74px; grid-template-rows: auto auto; align-items: center; column-gap: 12px; row-gap: 3px; }
.r-name { font-size: 0.86rem; font-weight: 600; color: var(--text-secondary); }
.r-track { position: relative; height: 14px; border-radius: 999px; background: var(--surface-2); }
.r-fill { position: absolute; inset: 0 auto 0 0; border-radius: inherit; animation: r-grow 0.8s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
@keyframes r-grow { from { width: 0; } }
.ladder:not(.playing) .r-fill { animation-play-state: paused; }
.r-goal { position: absolute; left: 85%; top: -4px; bottom: -4px; width: 3px; border-radius: 2px; background: var(--success-color); }
.r-time { font-family: var(--font-display); font-weight: 600; font-size: 1rem; text-align: right; color: var(--text-color); }
.r-gap { grid-column: 2 / 4; font-size: 0.74rem; color: var(--text-muted); }
.r-gap.ok { color: var(--success-color); font-weight: 600; }
@media (max-width: 520px) { .rung { grid-template-columns: 70px minmax(0, 1fr) 62px; column-gap: 8px; } }
@media (prefers-reduced-motion: reduce) { .r-fill { animation: none; } }
</style>
