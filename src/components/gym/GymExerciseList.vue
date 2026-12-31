<script setup lang="ts">
/** A gym session as its exercises: what to do, what you did last time, what to try now. */
import { computed, ref } from 'vue'
import { useGymTemplates } from '@/gymTemplates'
import { lastPerformance, muscleOf, sessionExercises, suggestLoad } from '@/utils/gym'
import type { LoggedSet, Workout } from '@/types'

const props = defineProps<{
	workout: Workout
	/** All sessions, for "last time". */
	history: Workout[]
	/** Today's card: what to lift now, the first few exercises, the rest one tap away. */
	brief?: boolean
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

const BRIEF = 5
const all = ref(false)
/** Never folds away a single exercise: the button would take the same room. */
const folded = computed(() => !!props.brief && !all.value && items.value.length > BRIEF + 1)
const shown = computed(() => (folded.value ? items.value.slice(0, BRIEF) : items.value))

const totalSets = computed(() => items.value.reduce((n, e) => n + (e.log?.length || e.sets), 0))

const SOURCE_NOTE = { logged: null, planned: null, template: 'From your template', program: 'From the built-in program' } as const
const note = computed(() => (session.value.source ? SOURCE_NOTE[session.value.source] : null))
</script>

<template>
	<div v-if="items.length" class="gx">
		<div class="gx-head">
			<span>{{ items.length }} exercise{{ items.length === 1 ? '' : 's' }}, {{ totalSets }} set{{ totalSets === 1 ? '' : 's' }}</span>
			<span v-if="note" class="gx-source">{{ note }}</span>
		</div>
		<ol class="gx-list">
			<li v-for="(e, i) in shown" :key="i + e.name" class="gx-row">
				<span class="gx-name">
					{{ e.name }}
					<span v-if="e.muscle && !brief" class="gx-muscle">{{ e.muscle }}</span>
				</span>
				<span class="gx-rx mono">{{ e.sets }}×{{ e.reps }}</span>
				<span v-if="e.done" class="gx-sub gx-done mono">{{ e.done }}</span>
				<span v-else-if="e.last" class="gx-sub">
					<template v-if="!brief">Last <span class="mono">{{ e.last }}</span>, now </template><strong>{{ e.next }}</strong>
				</span>
			</li>
		</ol>
		<button v-if="folded" type="button" class="gx-more" @click="all = true">Show all {{ items.length }}</button>
	</div>
</template>

<style scoped>
.gx { margin-top: 10px; }
.gx-head { display: flex; gap: 10px; justify-content: space-between; flex-wrap: wrap; font-size: 0.92rem; color: var(--text-secondary); margin-bottom: 6px; }
.gx-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(260px, 100%), 1fr)); column-gap: 28px; }
.gx-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: baseline; column-gap: 8px; padding: 5px 0; border-top: 1px solid var(--border-color); }
.gx-name { font-size: 0.95rem; font-weight: 600; color: var(--text-color); min-width: 0; }
.gx-muscle { font-size: 0.82rem; font-weight: 500; color: var(--text-muted); margin-left: 4px; }
.gx-rx { font-size: 0.95rem; font-weight: 700; color: var(--text-color); white-space: nowrap; }
.gx-sub { grid-column: 1 / -1; font-size: 0.85rem; color: var(--text-muted); }
.gx-sub strong { color: var(--primary-color); font-weight: 600; }
.gx-more { min-height: 40px; padding: 0; border: 0; background: none; color: var(--primary-color); font: 650 0.9rem var(--font-family); cursor: pointer; }
.gx-more:hover { text-decoration: underline; }
.gx-done { color: var(--text-secondary); }
</style>
