<script setup lang="ts">
/**
 * Fitness & form — the training-load model, across every sport.
 *
 * It used to sit on the Running tab while being fed by every recording with
 * heart rate, rides included. It belongs to no single sport: a heavy gym week
 * tires you for Saturday's long run all the same. Recordings with heart rate
 * are scored by TRIMP; lifting and hand-logged sessions by duration × effort
 * rating on the same scale (see `sessionRpeLoad`).
 */
import { computed } from 'vue'
import { parseISO } from 'date-fns'
import { TrendingUpOutline } from '@vicons/ionicons5'
import EmptyState from '@/components/stats/EmptyState.vue'
import SectionHead from '@/components/stats/SectionHead.vue'
import HowItWorks from '@/components/stats/HowItWorks.vue'
import TimeSeriesChart, { type Band, type ChartSeries } from '@/components/charts/TimeSeriesChart.vue'
import { load, loaded } from '@/stats'

const t = (d: string) => parseISO(d).getTime()

const loadSeries = computed<ChartSeries[]>(() => {
	const s = load.value?.series ?? []
	return [
		{ key: 'fitness', label: 'Fitness', kind: 'line', color: 'var(--primary-color)', width: 2.5, points: s.map(p => ({ x: t(p.date), y: p.fitness })) },
		{ key: 'fatigue', label: 'Fatigue', kind: 'line', color: 'var(--warning-color)', width: 1.5, dash: [4, 4], points: s.map(p => ({ x: t(p.date), y: p.fatigue })) },
		{ key: 'form', label: 'Form', kind: 'line', color: 'var(--text-muted)', width: 1.25, points: s.map(p => ({ x: t(p.date), y: p.form })) },
	]
})

/** Where form usually sits, and what each stretch means for this week. */
const FORM_BANDS: Band[] = [
	{ from: 5, to: 100, color: 'var(--success-color)', label: 'Fresh' },
	{ from: -10, to: 5, color: 'var(--text-secondary)', label: 'Balanced' },
	{ from: -30, to: -10, color: 'var(--warning-color)', label: 'Building' },
	{ from: -100, to: -30, color: 'var(--danger-color)', label: 'Overreaching' },
]
const formSeries = computed<ChartSeries[]>(() => [{
	key: 'form', label: 'Form', kind: 'line', color: 'var(--primary-color)', width: 2.5,
	points: (load.value?.series ?? []).slice(-91).map(p => ({ x: t(p.date), y: p.form })),
}])
const formWord = computed(() => ({ fresh: 'fresh', neutral: 'balanced', building: 'building' } as Record<string, string>)[load.value?.formLabel ?? ''] ?? 'tired')

const recorded = computed(() => (load.value ? load.value.sessions - load.value.estimated : 0))
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const sourceNote = computed(() => {
	const l = load.value
	if (!l) return ''
	const hr = `${plural(recorded.value, 'recording')} scored by heart rate`
	return l.estimated
		? `From ${plural(l.sessions, 'session')} across every sport: ${hr}, and ${l.estimated} — lifting and sessions without a heart-rate recording — scored by duration × how hard they felt.`
		: `From ${plural(l.sessions, 'session')} across every sport, all ${hr}.`
})
</script>

<template>
	<div class="stat-tab">
		<SectionHead title="Fitness &amp; form" note="every sport — moves every day you train" />
		<section v-if="load" class="stat-panel stat-card">
			<div class="stat-head">
				<h3>Training load</h3>
				<div class="stat-badges">
					<span class="stat-badge"><span class="b-lbl">Fitness</span><span class="mono">{{ Math.round(load.fitness) }}</span></span>
					<span class="stat-badge"><span class="b-lbl">Fatigue</span><span class="mono">{{ Math.round(load.fatigue) }}</span></span>
					<span class="stat-badge" :class="load.formLabel === 'fresh' ? 'good' : load.formLabel === 'neutral' ? '' : 'warn'">
						<span class="b-lbl">Form</span><span class="mono">{{ Math.round(load.form) }}</span>
					</span>
				</div>
			</div>
			<!-- While fitness is still filling up from zero it rises whatever you do,
			     so a "fitter" badge would be flattery; it appears once it means something. -->
			<TimeSeriesChart
				:series="loadSeries"
				:y-format="(v: number) => String(Math.round(v))"
				:progress="load.warmingUp ? null : { series: 'fitness', better: 'up', words: ['fitter', 'less fit'], format: (d: number) => `${Math.round(d)} points`, flat: 2 }"
				date-format="EEE d MMM"
			/>
			<div v-if="load.warmingUp" class="stat-banner info">
				<span>
					Fitness starts from zero at your first session and takes about six weeks to settle, so
					for now it rises whatever you do. Read the trend once you have two months of history.
				</span>
			</div>
			<div class="form-block">
				<div class="stat-head"><h3>Form</h3><span class="form-now" :class="load.formLabel">{{ Math.round(load.form) }}, {{ formWord }}</span></div>
				<TimeSeriesChart :series="formSeries" :bands="FORM_BANDS" :height="170" :legend="false" :ranges="false"
					:y-format="(v: number) => String(Math.round(v))" date-format="EEE d MMM" />
			</div>
			<p class="stat-note form-verdict">
				<template v-if="load.formLabel === 'fresh'">You're rested — a good week to test yourself.</template>
				<template v-else-if="load.formLabel === 'neutral'">You're balanced: training enough to build, recovered enough to absorb it.</template>
				<template v-else-if="load.formLabel === 'building'">You're carrying real fatigue. That's how fitness is built, but don't hold it forever.</template>
				<template v-else>Fatigue is running well ahead of fitness. Take an easy few days.</template>
			</p>
		</section>
		<EmptyState
			v-else-if="loaded"
			:icon="TrendingUpOutline"
			title="No training to measure yet"
			body="Complete a session on your schedule — with a heart-rate recording, or with its duration and how hard it felt — and this becomes the number that moves every day you train."
			action-label="Open schedule"
			action-to="/schedule"
		/>

		<HowItWorks v-if="load">
			<div class="explain">
				<dl>
					<div>
						<dt>Fitness</dt>
						<dd>Your training over roughly the last six weeks, recent days counting most. It rises slowly and falls slowly.</dd>
					</div>
					<div>
						<dt>Fatigue</dt>
						<dd>The same, over roughly the last week. It jumps after a hard day and fades within days.</dd>
					</div>
					<div>
						<dt>Form</dt>
						<dd>Fitness minus fatigue. Above zero you're fresh; well below it you're tired. Somewhere between −10 and −25 is normal while building.</dd>
					</div>
				</dl>
				<p class="stat-note">
					{{ sourceNote }}
					<template v-if="load.estimated">
						Rate each session's effort when you complete it for the most accurate number; unrated ones count
						as moderate (5/10), and gym sessions with no duration as an hour.
					</template>
				</p>
			</div>
		</HowItWorks>
	</div>
</template>

<style scoped>
.form-block { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--border-color); }
.form-now { font-size: 0.82rem; font-weight: 600; padding: 3px 10px; border-radius: 999px; background: var(--surface-2); color: var(--text-secondary); }
.form-now.fresh { background: var(--success-soft); color: var(--success-color); }
.form-now.building { background: var(--warning-soft); color: var(--warning-color); }
.form-verdict { font-size: 0.92rem; color: var(--text-color); }
.explain dl { display: grid; gap: 14px; margin: 8px 0 4px; }
@media (min-width: 900px) { .explain dl { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.explain dt { font-weight: 600; color: var(--text-color); font-size: 0.9rem; margin-bottom: 4px; }
.explain dd { margin: 0; color: var(--text-secondary); font-size: 0.86rem; line-height: 1.5; }
</style>
