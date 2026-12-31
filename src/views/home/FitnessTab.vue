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
import { TrendingUpOutline } from '@vicons/ionicons5'
import EmptyState from '@/components/stats/EmptyState.vue'
import GlassGrid from '@/components/progress/GlassGrid.vue'
import GlassCard from '@/components/progress/GlassCard.vue'
import GaugePlot from '@/components/progress/GaugePlot.vue'
import DaysPlot from '@/components/progress/DaysPlot.vue'
import CountUp from '@/components/stats/CountUp.vue'
import SectionHead from '@/components/stats/SectionHead.vue'
import HowItWorks from '@/components/stats/HowItWorks.vue'
import FitnessChart from '@/components/charts/FitnessChart.vue'
import { effortPoints, load, loaded } from '@/stats'
import { FORM_STATUS } from '@/utils/formStatus'

/** The last 7 days against the six-week average, as a plain share. */
const weekShare = computed(() => (load.value && load.value.fitness > 0 ? Math.round((load.value.fatigue / load.value.fitness) * 100) : 0))

/** Fitness now against 13 weeks ago, in per cent. */
const fitnessChange = computed(() => {
	const s = load.value?.series ?? []
	const then = s[s.length - 92]?.fitness, now = s[s.length - 1]?.fitness
	return then && now ? Math.round(((now - then) / then) * 100) : null
})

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
			<GlassGrid>
				<GlassCard title="Training status" v-slot="s"><GaugePlot v-bind="s" :form="load.form" :status="load.formLabel" /></GlassCard>
				<GlassCard title="Every training day" :span="8" v-slot="s"><DaysPlot v-bind="s" /></GlassCard>
			</GlassGrid>
			<section class="stat-panel status-card">
				<p class="status-advice">{{ FORM_STATUS[load.formLabel].advice }}</p>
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

			<SectionHead title="Fitness and freshness" note="what you have built, how rested you are, and the training behind it" />
			<section class="stat-panel stat-card">
				<FitnessChart :series="load.series" :efforts="effortPoints" />
				<div v-if="load.warmingUp" class="stat-banner info">
					<span>Fitness starts from zero at your first session and takes about six weeks to settle. Read the trend once you have two months of history.</span>
				</div>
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
						<dt>Freshness</dt>
						<dd>Fitness minus fatigue. Above zero you're rested; well below it you're tired. Somewhere between −10 and −25 is normal while building.</dd>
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
.status-card { padding: 20px 22px; margin-top: 4px; }
.status-advice { margin: 10px 0 16px; font-size: 0.95rem; color: var(--text-color); max-width: 60ch; }
.status-facts { list-style: none; margin: 0; padding: 14px 0 0; border-top: 1px solid var(--border-color); display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.status-facts li { display: flex; flex-direction: column; gap: 2px; }
.sf-val { font-family: var(--font-display); font-size: 1.35rem; font-weight: 600; color: var(--text-color); }
.sf-val.up { color: var(--success-color); }
.sf-lbl { font-size: 0.78rem; color: var(--text-muted); line-height: 1.35; }
@media (max-width: 560px) { .status-facts { grid-template-columns: 1fr; } }
.explain dl { display: grid; gap: 14px; margin: 8px 0 4px; }
@media (min-width: 900px) { .explain dl { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.explain dt { font-weight: 600; color: var(--text-color); font-size: 0.9rem; margin-bottom: 4px; }
.explain dd { margin: 0; color: var(--text-secondary); font-size: 0.86rem; line-height: 1.5; }
</style>
