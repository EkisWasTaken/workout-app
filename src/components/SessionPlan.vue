<script setup lang="ts">
/**
 * A session's written notes laid out as a plan: warm-up → main set → cool-down
 * on a rail, the reps and pace up front, and the remaining cues underneath
 * with their numbers in bold. Text that isn't a recognised step is kept word for word.
 */
import { computed } from 'vue'
import type { Workout } from '@/types'
import { emphasise, sessionPlan } from '@/utils/workouts'
import { parseExercises } from '@/utils/gym'

const props = defineProps<{
	workout: Workout
	/** Gym notes start with the exercise list, which GymExerciseList already draws. */
	gym?: boolean
	/** Target pace for the main set ("4:05–4:12" or "4:16/km"). */
	pace?: string | null
	compact?: boolean
}>()

const plan = computed(() => {
	let notes = props.workout.notes
	if (props.gym) {
		const parsed = parseExercises(notes)
		if (parsed.exercises.length >= 3) notes = parsed.notes
	}
	const p = sessionPlan(notes)
	// The 🏁 title already says it is a race; a bare "Race." bullet adds nothing.
	return { ...p, cues: p.cues.filter(c => !/^race\.?$/i.test(c)) }
})

const steps = computed(() => {
	const p = plan.value
	return [
		p.warmup && { key: 'warmup', label: 'Warm up', text: p.warmup },
		p.main && { key: 'main', label: 'Main set', text: '' },
		p.finish && { key: 'finish', label: 'Finish', text: p.finish },
		p.cooldown && { key: 'cooldown', label: 'Cool down', text: p.cooldown },
	].filter(Boolean) as { key: string; label: string; text: string }[]
})

const paceText = computed(() => {
	const v = props.pace?.trim()
	if (!v || !/\d:\d\d/.test(v)) return null
	return /km/.test(v) ? v : `${v}/km`
})
</script>

<template>
	<div v-if="steps.length || plan.cues.length" class="sp" :class="{ compact, 'cues-first': !plan.main }">
		<ol v-if="steps.length" class="sp-flow">
			<li v-for="s in steps" :key="s.key" class="sp-step" :class="'sp-' + s.key">
				<span class="sp-k">{{ s.label }}</span>
				<template v-if="s.key === 'main' && plan.main">
					<span class="sp-main-line">
						<span class="sp-reps mono">{{ plan.main.reps }} × {{ plan.main.work }}</span>
						<span v-if="paceText" class="sp-pace mono">@ {{ paceText }}</span>
					</span>
					<span v-if="plan.main.recovery" class="sp-rec">{{ plan.main.recovery }} between reps</span>
				</template>
				<span v-else class="sp-v">{{ s.text }}</span>
			</li>
		</ol>
		<ul v-if="plan.cues.length" class="sp-cues">
			<li v-for="(c, i) in plan.cues" :key="i">
				<template v-for="(part, j) in emphasise(c)" :key="j">
					<strong v-if="part.b">{{ part.t }}</strong><template v-else>{{ part.t }}</template>
				</template>
			</li>
		</ul>
	</div>
</template>

<style scoped>
.sp { --sp-accent: var(--tag-color, var(--primary-color)); display: flex; flex-direction: column; gap: 10px; margin-top: 10px; }

.sp-flow { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.sp-step {
	position: relative; display: grid; grid-template-columns: 78px 1fr; column-gap: 10px; row-gap: 2px;
	padding: 5px 0 5px 16px; align-items: baseline;
}
/* The rail joining the steps, and a dot per step. */
.sp-step::before {
	content: ''; position: absolute; left: 4px; top: 0; bottom: 0; width: 2px;
	background: color-mix(in srgb, var(--sp-accent) 25%, var(--border-color));
}
.sp-step:first-child::before { top: 50%; }
.sp-step:last-child::before { bottom: 50%; }
.sp-step:only-child::before { display: none; }
.sp-step::after {
	content: ''; position: absolute; left: 1px; top: calc(50% - 4px); width: 8px; height: 8px; border-radius: 50%;
	background: var(--surface-2, var(--card-color)); border: 2px solid color-mix(in srgb, var(--sp-accent) 55%, var(--border-color));
	box-sizing: border-box;
}
.sp-k { font-size: 0.68rem; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: var(--text-muted); }
.sp-v { font-size: 0.84rem; color: var(--text-secondary); line-height: 1.4; }

.sp-main {
	margin: 3px 0; padding-top: 8px; padding-bottom: 8px; border-radius: 8px;
	background: color-mix(in srgb, var(--sp-accent) 10%, transparent);
}
.sp-main::after { background: var(--sp-accent); border-color: var(--sp-accent); }
.sp-main .sp-k { color: var(--sp-accent); }
.sp-main-line { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.sp-reps { font-size: 1.02rem; font-weight: 700; color: var(--text-color); }
.sp-pace { font-size: 0.9rem; font-weight: 600; color: var(--sp-accent); }
.sp-rec { grid-column: 2; font-size: 0.78rem; color: var(--text-muted); }

.sp-cues { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; }
.sp-cues li { position: relative; padding-left: 14px; font-size: 0.81rem; color: var(--text-secondary); line-height: 1.45; }
.sp-cues li::before {
	content: ''; position: absolute; left: 3px; top: 0.6em; width: 5px; height: 5px; border-radius: 50%;
	background: var(--text-muted); opacity: 0.6;
}
.sp-cues strong { color: var(--text-color); font-weight: 600; }

/* With no main set (easy runs, races) the cues are the session, so they lead. */
.cues-first .sp-cues { order: -1; }
.compact { gap: 8px; margin-top: 8px; }
.compact .sp-step { grid-template-columns: 68px 1fr; padding-top: 3px; padding-bottom: 3px; }
.compact .sp-main { padding-top: 6px; padding-bottom: 6px; }
.compact .sp-reps { font-size: 0.94rem; }

@media (max-width: 420px) {
	.sp-step { grid-template-columns: 1fr; }
	.sp-rec { grid-column: 1; }
}
</style>
