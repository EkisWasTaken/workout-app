<script setup lang="ts">
/**
 * A planned session: drawn as blocks when its notes can be read, then the
 * remaining cues with their numbers in bold. Nothing written is ever dropped:
 * steps that can't be drawn are listed as text instead.
 */
import { computed } from 'vue'
import SessionGraph from '@/components/SessionGraph.vue'
import { currentVdot } from '@/fitness'
import type { Workout } from '@/types'
import { emphasise, sessionPlan } from '@/utils/workouts'
import { sessionGraph } from '@/utils/sessionGraph'
import { parseExercises } from '@/utils/gym'
import { paceMid, paceTable, parsePaceValue } from '@/utils/vdot'

const props = defineProps<{
	workout: Workout
	/** Gym notes start with the exercise list, which GymExerciseList already draws. */
	gym?: boolean
	/** Target pace for the main set ("4:05–4:12" or "4:16/km"). */
	pace?: string | null
	compact?: boolean
}>()

const pace = computed(() => {
	const v = props.pace?.replace(/\s*\/\s*km$/, '').trim()
	return v && /\d:\d\d/.test(v) ? v : null
})

const plan = computed(() => {
	let notes = props.workout.notes
	if (props.gym) {
		const parsed = parseExercises(notes)
		if (parsed.exercises.length >= 3) notes = parsed.notes
	}
	return sessionPlan(notes)
})

const graph = computed(() => {
	const easy = currentVdot.value === null ? 360 : paceMid(paceTable(currentVdot.value).find(z => z.key === 'easy')!)
	return sessionGraph(props.workout, { easy, work: (pace.value && parsePaceValue(pace.value)) || easy * 0.75 })
})

/** What to run, in one sentence. Split so the pace can stand out. */
const lead = computed(() => {
	if (!graph.value || !pace.value || props.compact) return null
	const { main } = plan.value
	if (!main) return { before: 'Run at', after: '.' }
	return { before: 'Hold', after: main.recovery ? `, then ${main.recovery}.` : ' on every rep.' }
})

const cues = computed(() => {
	const p = plan.value
	const steps = graph.value ? [] : [
		p.warmup && `Warm up ${p.warmup}.`,
		p.main && `${p.main.reps} × ${p.main.work}${p.main.recovery ? ` with ${p.main.recovery}` : ''}.`,
		p.finish && `Finish with ${p.finish}.`,
		p.cooldown && `Cool down ${p.cooldown}.`,
	].filter((s): s is string => !!s)
	// The title already says it is a race; a bare "Race." adds nothing.
	return [...steps, ...p.cues.filter(c => !/^race\.?$/i.test(c))]
})
</script>

<template>
	<div v-if="graph || cues.length" class="sp" :class="{ compact }"><div class="sp-in">
		<p v-if="lead" class="sp-lead">{{ lead.before }} <strong>{{ pace }} /km</strong>{{ lead.after }}</p>
		<SessionGraph v-if="graph" :parts="graph" :compact="compact" />
		<ul v-if="cues.length" class="sp-cues">
			<li v-for="(c, i) in cues" :key="i">
				<template v-for="(part, j) in emphasise(c)" :key="j">
					<strong v-if="part.b">{{ part.t }}</strong><template v-else>{{ part.t }}</template>
				</template>
			</li>
		</ul>
	</div></div>
</template>

<style scoped>
.sp { container-type: inline-size; }
.sp-in { display: flex; flex-direction: column; gap: 16px; }
.sp { margin-top: 10px; }
.sp-lead { margin: 0; font-size: 1.05rem; line-height: 1.45; color: var(--text-secondary); }
.sp-lead strong { color: var(--text-color); font-weight: 700; white-space: nowrap; }
.sp-cues { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; max-width: 70ch; }
.sp-cues li { font-size: 0.86rem; color: var(--text-secondary); line-height: 1.5; }
.sp-cues strong { color: var(--text-color); font-weight: 650; }
.compact .sp-in { gap: 10px; }
/* In a wide list row the notes sit beside the graph, so a week stays short. */
@container (min-width: 640px) {
	.compact .sp-in { flex-direction: row; gap: 28px; }
	.compact .sp-in > :first-child { flex: 1.5 1 0; min-width: 0; }
	.compact .sp-cues { flex: 1 1 0; }
}
.compact .sp-cues li { font-size: 0.81rem; }
</style>
