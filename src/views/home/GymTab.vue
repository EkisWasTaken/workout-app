<script setup lang="ts">
/**
 * Gym progress.
 *
 * The headline is load *per session*, not total tonnage. Total tonnage mostly
 * tracks how often you turned up: train four times instead of two and it
 * doubles without a single heavier set. Per-session load is the one that
 * answers "am I lifting more than I was", so it leads, with volume and
 * consistency behind it.
 */
import HowItWorks from '@/components/stats/HowItWorks.vue'
import { computed } from 'vue'
import { BarbellOutline } from '@vicons/ionicons5'
import MetricChips from '@/components/stats/MetricChips.vue'
import BodyMap from '@/components/gym/BodyMap.vue'
import GymExerciseList from '@/components/gym/GymExerciseList.vue'
import TrendSpark from '@/components/stats/TrendSpark.vue'
import LongTrendLine from '@/components/stats/LongTrendLine.vue'
import EmptyState from '@/components/stats/EmptyState.vue'
import SectionHead from '@/components/stats/SectionHead.vue'
import WeeklyBarsChart from '@/components/charts/WeeklyBarsChart.vue'
import { gym, gymSessions, sportOf, today, workouts } from '@/stats'
import { useGymTemplates } from '@/gymTemplates'
import { exerciseProgress, weeklySets, WEEKLY_SET_TARGETS, type Muscle } from '@/utils/gym'
import { COMPARE_OFFSET, rollingWeeklyAverage, weeklyTotals, weekWindows } from '@/utils/progress'
import { endOfWeek, format, parseISO, startOfWeek } from 'date-fns'
import type { Workout } from '@/types'

/** True when sessions exist but nobody has typed in a load. */
const missingLoad = computed(() =>
	gymSessions.value.length > 0 && gymSessions.value.every(w => !w.totalWeightLifted))

const dateOf = (w: Workout) => parseISO(w.date)
const tonnes = (w: Workout) => (w.totalWeightLifted || 0) / 1000

const weeks = computed(() => weekWindows(12, today.value))
const weeklyTonnes = computed(() => weeklyTotals(gymSessions.value, dateOf, tonnes, 12, today.value))
const rollingTonnes = computed(() => rollingWeeklyAverage(gymSessions.value, dateOf, tonnes, 12, today.value))

const { templates, rows } = useGymTemplates()

const muscles = computed(() => {
	const start = format(startOfWeek(today.value, { weekStartsOn: 1 }), 'yyyy-MM-dd')
	const end = format(endOfWeek(today.value, { weekStartsOn: 1 }), 'yyyy-MM-dd')
	const week = workouts.value.filter(w => w.date >= start && w.date <= end && sportOf(w) === 'gym')
	const sets = weeklySets(week, templates.value, rows.value)
	return (Object.entries(WEEKLY_SET_TARGETS) as [Muscle, [number, number]][])
		.map(([muscle, target]) => ({ muscle, target, sets: sets[muscle] ?? 0 }))
})

/** Every muscle the week touched, for the map; ones without a target get a modest one. */
const mapMuscles = computed(() => {
	const start = format(startOfWeek(today.value, { weekStartsOn: 1 }), 'yyyy-MM-dd')
	const end = format(endOfWeek(today.value, { weekStartsOn: 1 }), 'yyyy-MM-dd')
	const sets = weeklySets(workouts.value.filter(w => w.date >= start && w.date <= end && sportOf(w) === 'gym'), templates.value, rows.value)
	const names = new Set([...Object.keys(WEEKLY_SET_TARGETS), ...Object.keys(sets)]) as Set<Muscle>
	return [...names].map(muscle => ({ muscle, sets: sets[muscle] ?? 0, target: WEEKLY_SET_TARGETS[muscle] ?? ([3, 8] as [number, number]) }))
})

/** The next gym session not yet done, today included. */
const nextGym = computed(() => workouts.value
	.filter(w => sportOf(w) === 'gym' && w.isCompleted !== 1 && w.date >= format(today.value, 'yyyy-MM-dd'))
	.sort((a, b) => a.date.localeCompare(b.date))[0] ?? null)

const lifts = computed(() => exerciseProgress(workouts.value))
const latest = (v: number[]) => v[v.length - 1]
const signed = (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)} kg`

const splitCompare = (trend: (number | null)[]) => (trend.length > COMPARE_OFFSET ? trend.length - 1 - COMPARE_OFFSET : null)
const fmtT = (v: number | null) => (v === null ? null : `${v.toFixed(2)} t`)
</script>

<template>
	<div class="stat-tab">
		<EmptyState
			v-if="!gym.hasData"
			:icon="BarbellOutline"
			title="No gym sessions yet"
			body="Schedule a gym session and mark it complete. Log the total load you moved and this page starts tracking whether you're lifting more than you were."
			action-label="Go to schedule"
			action-to="/schedule"
		/>

		<template v-else>
			<SectionHead title="This week" note="working sets per muscle, done and planned" />
			<section class="stat-panel stat-card muscle-card">
				<BodyMap :muscles="mapMuscles" />
				<ul class="muscle-list">
					<li v-for="m in muscles" :key="m.muscle" class="muscle-row">
						<span class="muscle-name">{{ m.muscle }}</span>
						<span class="muscle-track" aria-hidden="true">
							<span class="muscle-min" :style="{ left: (m.target[0] / m.target[1]) * 100 + '%' }" />
							<span class="muscle-fill" :class="{ low: m.sets < m.target[0] }"
								:style="{ width: Math.min(100, (m.sets / m.target[1]) * 100) + '%' }" />
						</span>
						<span class="muscle-num mono">{{ m.sets }} / {{ m.target[0] }}–{{ m.target[1] }}</span>
					</li>
				</ul>
			</section>

			<SectionHead title="Lifts" note="estimated one-rep max from your logged sets" />
			<section class="stat-panel stat-card">
				<table v-if="lifts.length" class="lift-table">
					<thead><tr><th>Exercise</th><th>Last top set</th><th>Est. max</th><th>Change</th><th>Trend</th></tr></thead>
					<tbody>
						<tr v-for="l in lifts" :key="l.name">
							<td>{{ l.name }}</td>
							<td class="mono">{{ l.last.kg }} × {{ l.last.reps }}</td>
							<td class="mono">{{ latest(l.trend) }} kg</td>
							<td class="mono" :class="{ up: latest(l.trend) > l.first }">
								{{ l.sessions > 1 ? signed(latest(l.trend) - l.first) : 'first' }}
							</td>
							<td class="lift-spark">
								<TrendSpark v-if="l.trend.length > 1" :values="l.trend" :labels="l.trend.map(v => v + ' kg')"
									:direction="latest(l.trend) > l.first ? 'improving' : 'holding'" :compare-index="null" :height="22" />
							</td>
						</tr>
					</tbody>
				</table>
				<template v-else>
					<p class="stat-note lift-empty">
						Each exercise gets a progress line here once you log its sets. Your next session, ready to log:
					</p>
					<template v-if="nextGym">
						<router-link :to="{ path: '/schedule', query: { open: 'log', id: nextGym.id } }" class="next-gym">
							{{ nextGym.name }}, {{ format(parseISO(nextGym.date), 'EEE d MMM') }}: log sets
						</router-link>
						<GymExerciseList :workout="nextGym" :history="workouts" />
					</template>
				</template>
			</section>

			<SectionHead title="This month" note="last 28 days against the 28 before" />
			<MetricChips :metrics="gym.metrics" />

			<SectionHead title="Volume" note="last 12 weeks" />
			<section class="stat-panel stat-card">
				<div class="stat-head"><h3>Weekly tonnage</h3><span class="hint">total load moved</span></div>
				<WeeklyBarsChart
					:labels="weeks.map(w => w.label)"
					:totals="weeklyTonnes"
					:average="rollingTonnes"
					color="var(--color-gym-primary)"
					unit="t"
					:dp="2"
				/>
				<HowItWorks>
					<p>
						Total load rises when you train more often as well as when you train harder — read it
						next to "load per session" above to tell the two apart.
					</p>
				</HowItWorks>
			</section>


			<div v-if="missingLoad" class="stat-banner info">
				<span>
					You've logged {{ gymSessions.length }} gym session{{ gymSessions.length === 1 ? '' : 's' }} but no
					load. Enter the total kilos moved when you complete a session and the strength
					metrics above start working.
				</span>
			</div>

			<template v-if="gym.splits.length">
				<SectionHead title="By split" note="median load per session, and which way it's going" />
				<section class="split-grid">
					<div v-for="s in gym.splits" :key="s.split" class="stat-panel split-card" :class="s.direction">
						<div class="split-top">
							<span class="split-name">{{ s.split }}</span>
							<span class="split-count">{{ s.sessions }} session{{ s.sessions === 1 ? '' : 's' }}</span>
						</div>
						<div class="split-value mono">
							{{ s.loadPerSession === null ? '—' : s.loadPerSession.toFixed(2)
							}}<span class="split-unit"> t/session</span>
						</div>
						<div v-if="s.loadPerSession !== null && s.previousLoadPerSession !== null" class="split-sub" :class="s.direction">
							<template v-if="s.direction === 'improving'">
								+{{ (s.loadPerSession - s.previousLoadPerSession).toFixed(2) }} t per session vs the 28 days before
							</template>
							<template v-else-if="s.direction === 'declining'">
								−{{ (s.previousLoadPerSession - s.loadPerSession).toFixed(2) }} t per session vs the 28 days before
							</template>
							<template v-else-if="s.direction === 'holding'">Steady — was {{ s.previousLoadPerSession.toFixed(2) }} t</template>
							<template v-else>
								{{ s.counts[0] }} session{{ s.counts[0] === 1 ? '' : 's' }} now vs {{ s.counts[1] }} before — needs 2 of each to call it
							</template>
						</div>
						<div v-else class="split-sub stat-muted">Not trained in both 28-day windows yet</div>
						<LongTrendLine :trend="s.long" :higher-is-better="true" :words="['heavier', 'lighter']" />
						<TrendSpark
							class="split-spark"
							:values="s.trend"
							:labels="s.trend.map(fmtT)"
							:direction="s.direction"
							:compare-index="s.previousLoadPerSession !== null ? splitCompare(s.trend) : null"
							:height="26"
						/>
					</div>
				</section>
			</template>

		</template>
	</div>
</template>

<style scoped>
.split-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(215px, 1fr)); gap: 12px; }

.split-card {
	padding: 13px 15px;
	display: flex;
	flex-direction: column;
	gap: 4px;
	border-left: 2px solid var(--border-color);
}
.split-card.improving { border-left-color: var(--success-color); }
.split-card.declining { border-left-color: var(--warning-color); }

.split-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.split-name { font-weight: 600; font-size: 0.9rem; color: var(--text-color); }
.split-count { font-size: 0.7rem; color: var(--text-muted); }

.split-value { font-size: 1.3rem; font-weight: 600; color: var(--text-color); }
.split-unit { font-size: 0.72rem; font-weight: 500; color: var(--text-muted); }

.split-sub { font-size: 0.73rem; color: var(--text-muted); line-height: 1.4; }
.split-sub.improving { color: var(--success-color); }
.split-sub.declining { color: var(--warning-color); }

.split-spark { margin-top: 6px; }

.muscle-card { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 20px; align-items: center; }
@media (max-width: 640px) { .muscle-card { grid-template-columns: 1fr; justify-items: center; } .muscle-card .muscle-list { width: 100%; } }
.muscle-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 9px; }
.lift-empty { margin-top: 0; }
.next-gym { display: inline-flex; align-items: center; min-height: 44px; font-weight: 600; color: var(--primary-color); }
.muscle-row { display: grid; grid-template-columns: 84px 1fr 74px; align-items: center; gap: 10px; font-size: 0.8rem; }
.muscle-name { text-transform: capitalize; color: var(--text-secondary); }
.muscle-track { position: relative; height: 8px; border-radius: 999px; background: var(--surface-2); }
.muscle-min { position: absolute; top: -3px; bottom: -3px; width: 2px; border-radius: 1px; background: var(--text-muted); }
.muscle-fill { display: block; height: 100%; border-radius: inherit; background: var(--color-gym-primary); }
.muscle-fill.low { background: var(--warning-color); }
.muscle-num { font-size: 0.74rem; color: var(--text-muted); text-align: right; }
.lift-table { width: 100%; border-collapse: collapse; font-size: 0.82rem; }
.lift-table th { text-align: left; font-weight: 600; font-size: 0.72rem; color: var(--text-muted); padding: 0 8px 6px 0; }
.lift-table td { padding: 7px 8px 7px 0; border-top: 1px solid var(--border-color); }
.lift-table td.up { color: var(--success-color); }
.lift-spark { width: 110px; }
@media (max-width: 520px) { .lift-spark, .lift-table th:last-child { display: none; } }
</style>
