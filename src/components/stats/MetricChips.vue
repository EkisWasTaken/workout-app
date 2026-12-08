<script setup lang="ts">
/**
 * A row of compact numbers: value, which way it moved, and a small line of its
 * history. The full card's sentence lives in the tooltip, so a tab leads with
 * its chart instead of six paragraphs.
 */
import TrendSpark from './TrendSpark.vue'
import CountUp from './CountUp.vue'
import type { Metric } from '@/utils/progress'

export interface ChipExtra { key: string; label: string; value: string; good?: boolean | null; note?: string }

defineProps<{ metrics: Metric[]; extra?: ChipExtra[] }>()

const delta = (m: Metric) => {
	if (m.value === null || !m.deltaDisplay || m.direction === 'unknown' || m.direction === 'holding') return null
	return `${(m.delta ?? 0) > 0 ? '+' : '−'}${m.deltaDisplay}`
}
</script>

<template>
	<ul class="chips">
		<li v-for="m in metrics" :key="m.key" class="chip" :class="m.direction" :title="m.note">
			<span class="c-label">{{ m.label }}</span>
			<span class="c-value"><CountUp :value="m.display" /><small v-if="m.value !== null"> {{ m.unit }}</small></span>
			<span v-if="delta(m)" class="c-delta">{{ delta(m) }}</span>
			<span v-else-if="m.direction === 'holding'" class="c-delta">steady</span>
			<TrendSpark v-if="m.value !== null && m.trend.length > 1" class="c-spark" :values="m.trend" :labels="m.trendDisplay"
				:direction="m.direction" :invert="m.invertTrend" :height="22" />
		</li>
		<li v-for="x in extra ?? []" :key="x.key" class="chip" :class="x.good === true ? 'improving' : x.good === false ? 'declining' : ''" :title="x.note">
			<span class="c-label">{{ x.label }}</span>
			<span class="c-value"><CountUp :value="x.value" /></span>
			<span v-if="x.note" class="c-note">{{ x.note }}</span>
		</li>
	</ul>
</template>

<style scoped>
.chips { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.chip { display: grid; grid-template-columns: 1fr auto; align-items: baseline; gap: 2px 6px; padding: 10px 12px; border-radius: var(--radius-sm); background: var(--surface-color); border: 1px solid var(--card-edge); min-width: 0; }
.c-label { grid-column: 1 / -1; font-size: 0.74rem; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.c-value { font-family: var(--font-display); font-size: 1.2rem; font-weight: 600; color: var(--text-color); }
.c-value small { font-family: var(--font-family); font-size: 0.72rem; font-weight: 500; color: var(--text-muted); }
.c-delta { font-size: 0.74rem; font-weight: 600; color: var(--text-muted); }
.improving .c-delta, .improving .c-value { color: var(--success-color); }
.declining .c-delta { color: var(--warning-color); }
.declining .c-value { color: var(--warning-color); }
.c-spark { grid-column: 1 / -1; margin-top: 2px; }
.c-note { grid-column: 1 / -1; font-size: 0.72rem; color: var(--text-muted); line-height: 1.35; }
@media (max-width: 560px) { .chips { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
