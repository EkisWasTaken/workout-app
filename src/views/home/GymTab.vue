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
import MuscleSets from '@/components/gym/MuscleSets.vue'
import LiftBoard from '@/components/gym/LiftBoard.vue'
import TrendSpark from '@/components/stats/TrendSpark.vue'
import EmptyState from '@/components/stats/EmptyState.vue'
import SectionHead from '@/components/stats/SectionHead.vue'
import WeekBlocks from '@/components/charts/WeekBlocks.vue'
import { stackWeeks } from '@/utils/weekGraphs'
import { gym, gymSessions, sportOf, today, workouts } from '@/stats'
import { useGymTemplates } from '@/gymTemplates'
import { exerciseProgress, weeklySets, WEEKLY_SET_TARGETS, type Muscle } from '@/utils/gym'
import { COMPARE_OFFSET, weekWindows } from '@/utils/progress'
import { endOfWeek, format, parseISO, startOfWeek } from 'date-fns'

/** True when sessions exist but nobody has typed in a load. */
const missingLoad = computed(() =>
	gymSessions.value.length > 0 && gymSessions.value.every(w => !w.totalWeightLifted))

const weeks = computed(() => stackWeeks(weekWindows(12, today.value), gymSessions.value.map(w => ({
	date: parseISO(w.date), size: (w.totalWeightLifted || 0) / 1000,
	title: `${w.name}, ${format(parseISO(w.date), 'EEE d MMM')}: ${(w.totalWeightLifted || 0).toLocaleString()} kg`,
}))))

const { templates, rows } = useGymTemplates()

/** Every muscle this week's sessions touch: sets already lifted, sets with the plan, and what to aim for. */
const muscles = computed(() => {
	const start = format(startOfWeek(today.value, { weekStartsOn: 1 }), 'yyyy-MM-dd')
	const end = format(endOfWeek(today.value, { weekStartsOn: 1 }), 'yyyy-MM-dd')
	const week = workouts.value.filter(w => w.date >= start && w.date <= end && sportOf(w) === 'gym')
	const all = weeklySets(week, templates.value, rows.value)
	const done = weeklySets(week.filter(w => w.isCompleted === 1), templates.value, rows.value)
	const names = new Set([...Object.keys(WEEKLY_SET_TARGETS), ...Object.keys(all)]) as Set<Muscle>
	return [...names].map(muscle => ({
		muscle, done: done[muscle] ?? 0, sets: all[muscle] ?? 0,
		// Muscles without a target get a modest one, for the figure only.
		target: WEEKLY_SET_TARGETS[muscle] ?? ([3, 8] as [number, number]),
	}))
})
const targeted = computed(() => muscles.value.filter(m => m.muscle in WEEKLY_SET_TARGETS))

/** The next gym session not yet done, today included. */
const nextGym = computed(() => workouts.value
	.filter(w => sportOf(w) === 'gym' && w.isCompleted !== 1 && w.date >= format(today.value, 'yyyy-MM-dd'))
	.sort((a, b) => a.date.localeCompare(b.date))[0] ?? null)

const lifts = computed(() => exerciseProgress(workouts.value))
const splitCompare = (trend: (number | null)[]) => (trend.length > COMPARE_OFFSET ? trend.length - 1 - COMPARE_OFFSET : null)
const fmtT = (v: number | null) => (v === null ? null : `${v.toFixed(2)} t`)
const splitSay = (s: typeof gym.value.splits[number]) => {
	const now = s.loadPerSession, was = s.previousLoadPerSession
	if (now === null || was === null) return 'Not trained in both months yet'
	if (s.direction === 'improving') return `Up ${(now - was).toFixed(2)} t on the month before`
	if (s.direction === 'declining') return `Down ${(was - now).toFixed(2)} t on the month before`
	if (s.direction === 'holding') return 'Steady on the month before'
	return `${s.counts[0]} now and ${s.counts[1]} the month before: two of each to compare`
}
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
				<BodyMap :muscles="muscles.map(m => ({ ...m, sets: m.done }))" />
				<MuscleSets :muscles="targeted" />
			</section>

			<SectionHead title="Lifts" note="estimated one-rep max from your logged sets" />
			<section class="stat-panel stat-card">
				<LiftBoard v-if="lifts.length" :lifts="lifts" />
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

			<SectionHead title="Tonnes lifted" note="every session in its week" />
			<section class="stat-panel stat-card">
				<WeekBlocks :weeks="weeks" color="var(--color-gym-primary)" unit="t" noun="session" />
				<HowItWorks>
					<p>
						Total load rises when you train more often as well as when you train harder: read it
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
				<SectionHead title="By split" note="a typical session's load, last 28 days" />
				<section class="stat-panel splits">
					<div v-for="s in gym.splits" :key="s.split" :class="s.direction">
						<span class="sp-name">{{ s.split }}</span>
						<span class="sp-num">{{ s.loadPerSession === null ? '–' : s.loadPerSession.toFixed(2) }}<small v-if="s.loadPerSession !== null">t</small></span>
						<span class="sp-say">{{ splitSay(s) }}</span>
						<TrendSpark class="sp-steps" :values="s.trend" :labels="s.trend.map(fmtT)" :direction="s.direction"
							:compare-index="s.previousLoadPerSession !== null ? splitCompare(s.trend) : null" :height="56" />
					</div>
				</section>
			</template>

		</template>
	</div>
</template>

<style scoped>
.muscle-card { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 34px; align-items: center; }
@media (max-width: 640px) { .muscle-card { grid-template-columns: minmax(0, 1fr); justify-items: center; gap: 22px; } }
.lift-empty { margin-top: 0; }
.next-gym { display: inline-flex; align-items: center; min-height: 44px; font-weight: 600; color: var(--primary-color); }
.splits { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 28px 34px; padding: 22px; }
.splits > div { display: flex; flex-direction: column; min-width: 0; }
.sp-name { font-weight: 700; }
.sp-num { margin-top: 4px; font-size: 2.1rem; font-weight: 800; font-stretch: 112%; letter-spacing: -0.045em; line-height: 1.05; }
.sp-num small { margin-left: 4px; font-size: 1rem; font-weight: 600; font-stretch: 100%; letter-spacing: 0; color: var(--text-secondary); }
.sp-say { margin-top: 5px; min-height: 2.7em; font-size: 0.84rem; line-height: 1.35; color: var(--text-secondary); }
.improving .sp-say { color: var(--success-color); }
.declining .sp-say { color: var(--warning-color); }
.sp-steps { margin-top: 10px; }
</style>
