<script setup lang="ts">
/**
 * The month in numbers, side by side: the value, which way it moved and a small
 * staircase of its history. The metric's full sentence lives in the tooltip.
 */
import TrendSpark from './TrendSpark.vue'
import CountUp from './CountUp.vue'
import { COMPARE_OFFSET, type Metric } from '@/utils/progress'

export interface ChipExtra { key: string; label: string; value: string; good?: boolean | null; note?: string }

defineProps<{ metrics: Metric[]; extra?: ChipExtra[] }>()

const change = (m: Metric) => {
	if (m.value === null) return 'Not enough data yet'
	if (m.direction === 'holding') return 'Steady'
	if (!m.deltaDisplay || m.direction === 'unknown') return m.previousDisplay ? `Was ${m.previousDisplay}` : 'First month'
	const by = m.deltaDisplay.replace(/^[+−-]/, '')
	// Pace falls when it gets better, so say what that means.
	if (m.invertTrend) return `${by} ${m.direction === 'improving' ? 'faster' : 'slower'} than ${m.previousDisplay}`
	return `${(m.delta ?? 0) > 0 ? 'Up' : 'Down'} ${by} from ${m.previousDisplay}`
}
</script>

<template>
	<ul class="nums">
		<li v-for="m in metrics" :key="m.key" :class="m.direction" :title="m.note">
			<span class="label">{{ m.label }}</span>
			<span class="value"><CountUp :value="m.display" /><small v-if="m.value !== null">{{ m.unit }}</small></span>
			<span class="change">{{ change(m) }}</span>
			<TrendSpark v-if="m.value !== null && m.trend.length > 1" class="steps" :values="m.trend" :labels="m.trendDisplay" :direction="m.direction" :invert="m.invertTrend"
				:compare-index="m.previousDisplay && m.trend.length > COMPARE_OFFSET ? m.trend.length - 1 - COMPARE_OFFSET : null" :height="44" />
		</li>
		<li v-for="x in extra ?? []" :key="x.key" :class="x.good === true ? 'improving' : x.good === false ? 'declining' : ''">
			<span class="label">{{ x.label }}</span>
			<span class="value"><CountUp :value="x.value" /></span>
			<span v-if="x.note" class="note">{{ x.note }}</span>
		</li>
	</ul>
</template>

<style scoped>
/* One panel divided by space, not a row of boxes. */
.nums { list-style: none; margin: 0; padding: 22px; display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 26px 32px; border-radius: var(--radius); background: var(--surface-color); box-shadow: var(--shadow-card); }
.nums li { display: flex; flex-direction: column; min-width: 0; }
.label { font-size: 0.88rem; color: var(--text-secondary); }
.value { margin-top: 5px; font-size: 1.95rem; font-weight: 800; font-stretch: 110%; letter-spacing: -0.04em; line-height: 1.05; }
.value small { margin-left: 4px; font-size: 0.95rem; font-weight: 600; font-stretch: 100%; letter-spacing: 0; color: var(--text-secondary); }
.change, .note { margin-top: 5px; font-size: 0.84rem; font-weight: 600; line-height: 1.35; color: var(--text-secondary); }
.note { font-weight: 500; }
.improving .change { color: var(--success-color); }
.declining .change { color: var(--warning-color); }
.steps { margin-top: 14px; }
@media (max-width: 560px) { .nums { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px 20px; padding: 18px 16px; } .value { font-size: 1.6rem; } }
</style>
