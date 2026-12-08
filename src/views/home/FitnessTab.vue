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
import CountUp from '@/components/stats/CountUp.vue'
import SectionHead from '@/components/stats/SectionHead.vue'
import HowItWorks from '@/components/stats/HowItWorks.vue'
import TimeSeriesChart, { type Band, type ChartSeries, type Highlight } from '@/components/charts/TimeSeriesChart.vue'
import { load, loaded } from '@/stats'

const t = (d: string) => parseISO(d).getTime()

const loadSeries = computed<ChartSeries[]>(() => [{
	key: 'fitness', label: 'Fitness', kind: 'line', color: 'var(--primary-color)', width: 3, area: true,
	points: (load.value?.series ?? []).map(p => ({ x: t(p.date), y: p.fitness })),
}])
/** Fitness is an average of about the last six weeks: those are the weeks behind today's number. */
const fitnessWindow = computed<Highlight | null>(() => {
	const s = load.value?.series ?? []
	const last = s[s.length - 1]
	return last ? { from: t(last.date) - 42 * 86_400_000, to: t(last.date), label: 'Last 6 weeks' } : null
})

/** Status in words, and what to do about it this week. */
const STATUS: Record<string, { word: string; advice: string }> = {
	fresh: { word: 'Fresh', advice: 'You are rested. A good week to test yourself or race.' },
	neutral: { word: 'Balanced', advice: 'Training enough to build, recovered enough to absorb it. Keep going.' },
	building: { word: 'Building', advice: 'You are carrying fatigue on purpose. That builds fitness, but plan an easier week soon.' },
	strained: { word: 'Overreaching', advice: 'Fatigue is well ahead of fitness. Take a few easy days before the next hard session.' },
}

/** The last 7 days against the six-week average, as a plain share. */
const weekShare = computed(() => (load.value && load.value.fitness > 0 ? Math.round((load.value.fatigue / load.value.fitness) * 100) : 0))

/** Fitness now against 13 weeks ago, in per cent. */
const fitnessChange = computed(() => {
	const s = load.value?.series ?? []
	const then = s[s.length - 92]?.fitness, now = s[s.length - 1]?.fitness
	return then && now ? Math.round(((now - then) / then) * 100) : null
})

/** Where form usually sits, and what each stretch means for this week. */
const FORM_BANDS: Band[] = [
	{ from: 5, to: 100, color: 'var(--success-color)', label: 'Fresh' },
	{ from: -10, to: 5, color: 'var(--text-secondary)', label: 'Balanced' },
	{ from: -25, to: -10, color: 'var(--warning-color)', label: 'Building' },
	{ from: -100, to: -25, color: 'var(--danger-color)', label: 'Overreaching' },
]
const formSeries = computed<ChartSeries[]>(() => [{
	key: 'form', label: 'Form', kind: 'line', color: 'var(--primary-color)', width: 2.5,
	points: (load.value?.series ?? []).slice(-91).map(p => ({ x: t(p.date), y: p.form })),
}])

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
		<template v-if="load">
			<section class="stat-panel status-card" :class="load.formLabel">
				<div class="status-top">
					<span class="status-dot" aria-hidden="true" />
					<div>
						<span class="status-lbl">Training status</span>
						<h2 class="status-word">{{ STATUS[load.formLabel].word }}</h2>
					</div>
				</div>
				<p class="status-advice">{{ STATUS[load.formLabel].advice }}</p>
				<ul class="status-facts">
					<li>
						<span class="sf-val"><CountUp :value="`${weekShare}%`" /></span>
						<span class="sf-lbl">of your usual training in the last 7 days</span>
					</li>
					<li v-if="fitnessChange !== null">
						<span class="sf-val" :class="{ up: fitnessChange > 0 }"><CountUp :value="`${fitnessChange > 0 ? '+' : ''}${fitnessChange}%`" /></span>
						<span class="sf-lbl">fitness over the last 3 months</span>
					</li>
					<li>
						<span class="sf-val"><CountUp :value="load.sessions" /></span>
						<span class="sf-lbl">sessions counted, every sport</span>
					</li>
				</ul>
			</section>

			<SectionHead title="Fitness" note="your average training over the last six weeks" />
			<section class="stat-panel stat-card">
				<TimeSeriesChart
					:series="loadSeries"
					:highlight="fitnessWindow"
					:legend="false"
					:height="230"
					:default-days="182"
					:y-format="(v: number) => String(Math.round(v))"
					:progress="load.warmingUp ? null : { series: 'fitness', better: 'up', words: ['fitter', 'less fit'], format: (d: number) => `${Math.round(d)} points`, flat: 2 }"
					date-format="EEE d MMM"
				/>
				<div v-if="load.warmingUp" class="stat-banner info">
					<span>Fitness starts from zero at your first session and takes about six weeks to settle. Read the trend once you have two months of history.</span>
				</div>
			</section>

			<SectionHead title="Freshness" note="how rested you are compared with your fitness" />
			<section class="stat-panel stat-card">
				<ul class="band-key">
					<li v-for="b in [...FORM_BANDS].reverse()" :key="b.label" :class="{ on: STATUS[load.formLabel].word === b.label }">
						<i :style="{ background: b.color }" />{{ b.label }}
					</li>
				</ul>
				<TimeSeriesChart :series="formSeries" :bands="FORM_BANDS" :height="190" :legend="false" :ranges="false"
					:y-format="(v: number) => (v > 0 ? '+' : '') + Math.round(v)" date-format="EEE d MMM" />
			</section>
		</template>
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
.status-card { padding: 20px 22px; margin-top: 4px; --s: var(--text-secondary); }
.status-card.fresh { --s: var(--success-color); }
.status-card.building { --s: var(--warning-color); }
.status-card.strained { --s: var(--danger-color); }
.status-top { display: flex; align-items: center; gap: 14px; }
.status-dot { width: 18px; height: 18px; border-radius: 50%; background: var(--s); box-shadow: 0 0 0 6px color-mix(in srgb, var(--s) 22%, transparent); flex-shrink: 0; }
.status-lbl { font-size: 0.78rem; color: var(--text-muted); }
.status-word { margin: 0; font-family: var(--font-display); font-size: 2rem; font-weight: 700; color: var(--s); line-height: 1.1; }
.status-advice { margin: 10px 0 16px; font-size: 0.95rem; color: var(--text-color); max-width: 60ch; }
.status-facts { list-style: none; margin: 0; padding: 14px 0 0; border-top: 1px solid var(--border-color); display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.status-facts li { display: flex; flex-direction: column; gap: 2px; }
.sf-val { font-family: var(--font-display); font-size: 1.35rem; font-weight: 600; color: var(--text-color); }
.sf-val.up { color: var(--success-color); }
.sf-lbl { font-size: 0.78rem; color: var(--text-muted); line-height: 1.35; }
@media (max-width: 560px) { .status-facts { grid-template-columns: 1fr; } .status-word { font-size: 1.6rem; } }
.band-key { list-style: none; margin: 0 0 8px; padding: 0; display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 0.8rem; color: var(--text-muted); }
.band-key li { display: inline-flex; align-items: center; gap: 6px; }
.band-key li.on { color: var(--text-color); font-weight: 600; }
.band-key i { width: 11px; height: 11px; border-radius: 3px; opacity: 0.7; }
.explain dl { display: grid; gap: 14px; margin: 8px 0 4px; }
@media (min-width: 900px) { .explain dl { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.explain dt { font-weight: 600; color: var(--text-color); font-size: 0.9rem; margin-bottom: 4px; }
.explain dd { margin: 0; color: var(--text-secondary); font-size: 0.86rem; line-height: 1.5; }
</style>
