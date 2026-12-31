<script setup lang="ts">
/** A gym session as its exercises: what to do, what you did last time, what to try now. */
import { computed } from 'vue'
import SessionGraph from '@/components/SessionGraph.vue'
import { useGymTemplates } from '@/gymTemplates'
import { lastPerformance, muscleOf, sessionExercises, suggestLoad } from '@/utils/gym'
import { gymGraph } from '@/utils/sessionGraph'
import type { LoggedSet, Workout } from '@/types'

const props = defineProps<{
	workout: Workout
	/** All sessions, for "last time". */
	history: Workout[]
	/** Shorter bars, for lists. */
	compact?: boolean
}>()

const { templates, rows } = useGymTemplates()
const session = computed(() => sessionExercises(props.workout, templates.value, rows.value))

const setsText = (log: LoggedSet[]) => log.map(s => `${s.kg}×${s.reps}`).join('  ')

const items = computed(() => session.value.list.map(e => {
	const done = e.log?.length ? e.log : null
	const last = done || props.workout.isCompleted === 1 ? null : lastPerformance(props.history, e.name, props.workout.date)
	return {
		...e,
		muscle: muscleOf(e.name),
		done: done && setsText(done),
		last: last && setsText(last.log),
		next: last && suggestLoad(last.log, e.reps).text,
	}
}))

const totalSets = computed(() => items.value.reduce((n, e) => n + (e.log?.length || e.sets), 0))

const SOURCE_NOTE = { logged: null, planned: null, template: 'From your template', program: 'From the built-in program' } as const
const bars = computed(() => gymGraph(session.value.list))
const note = computed(() => (session.value.source ? SOURCE_NOTE[session.value.source] : null))
</script>

<template>
	<div v-if="items.length" class="gx">
		<SessionGraph class="gx-graph" :parts="bars" :compact="compact" bare />
		<div class="gx-head">
			<span>{{ items.length }} exercise{{ items.length === 1 ? '' : 's' }}, {{ totalSets }} set{{ totalSets === 1 ? '' : 's' }}. A bar per set, taller for heavier work.</span>
			<span v-if="note" class="gx-source">{{ note }}</span>
		</div>
		<ol class="gx-list">
			<li v-for="(e, i) in items" :key="i + e.name" class="gx-row">
				<span class="gx-name">
					{{ e.name }}
					<span v-if="e.muscle" class="gx-muscle">{{ e.muscle }}</span>
				</span>
				<span class="gx-rx mono">{{ e.sets }}×{{ e.reps }}</span>
				<span v-if="e.done" class="gx-sub gx-done mono">{{ e.done }}</span>
				<span v-else-if="e.last" class="gx-sub">
					Last <span class="mono">{{ e.last }}</span>, now <strong>{{ e.next }}</strong>
				</span>
			</li>
		</ol>
	</div>
</template>

<style scoped>
.gx { margin-top: 10px; }
.gx-graph { --c: var(--color-gym-primary); --h: 96px; margin-bottom: 10px; }
.gx-graph.compact { --h: 52px; }
.gx-head { display: flex; gap: 10px; justify-content: space-between; flex-wrap: wrap; font-size: 0.74rem; color: var(--text-muted); margin-bottom: 2px; }
.gx-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr)); column-gap: 18px; }
.gx-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; column-gap: 8px; padding: 5px 0; border-top: 1px solid var(--border-color); }
.gx-name { font-size: 0.83rem; color: var(--text-color); min-width: 0; }
.gx-muscle { font-size: 0.7rem; color: var(--text-muted); margin-left: 4px; }
.gx-rx { font-size: 0.8rem; font-weight: 600; color: var(--text-secondary); white-space: nowrap; }
.gx-sub { grid-column: 1 / -1; font-size: 0.73rem; color: var(--text-muted); }
.gx-sub strong { color: var(--primary-color); font-weight: 600; }
.gx-done { color: var(--text-secondary); }
</style>
