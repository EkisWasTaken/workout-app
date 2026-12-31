<script setup lang="ts">
/**
 * Log a gym session set by set. Weights come pre-filled from last time (stepped
 * up when you earned it); reps stay blank, so only sets you did are saved.
 */
import { computed, ref, watch } from 'vue'
import { useGymTemplates } from '@/gymTemplates'
import { lastPerformance, loggerList, suggestLoad } from '@/utils/gym'
import type { SessionExercise, Workout } from '@/types'

const props = defineProps<{ workout: Workout; history: Workout[] }>()
const model = defineModel<SessionExercise[]>({ required: true })

const { templates, rows } = useGymTemplates()
const planned = computed(() => loggerList(props.workout, templates.value, rows.value))

const lastFor = (name: string) => lastPerformance(props.history, name, props.workout.date)

function draft(e: SessionExercise): SessionExercise {
	const last = lastFor(e.name)
	const saved = e.log ?? []
	const kg = saved.length ? saved[saved.length - 1].kg
		: last ? suggestLoad(last.log, e.reps).kg : ('' as unknown as number)
	// Saved sets first, then blank rows up to the planned number.
	const blanks = Array.from({ length: Math.max(0, e.sets - saved.length) }, () => ({ kg, reps: '' as unknown as number }))
	return { ...e, log: [...saved.map(s => ({ ...s })), ...blanks] }
}

// A late template fetch may refill the form, but never over something typed here.
const touched = ref(false)
watch(planned, list => {
	if (!touched.value) model.value = list.map(draft)
}, { immediate: true })

const addSet = (e: SessionExercise) =>
	e.log!.push({ kg: e.log![e.log!.length - 1]?.kg ?? ('' as unknown as number), reps: '' as unknown as number })

const hint = (e: SessionExercise) => {
	const last = lastFor(e.name)
	return last ? `Last time ${last.log.map(s => `${s.kg}×${s.reps}`).join(', ')}` : 'First time you log it'
}
</script>

<template>
	<div class="gl" @input="touched = true" @click="touched = true">
		<fieldset v-for="(e, i) in model" :key="i + e.name" class="gl-ex">
			<legend class="gl-name">{{ e.name }}</legend>
			<p class="gl-hint">{{ e.sets }} × {{ e.reps }}. {{ hint(e) }}</p>
			<div class="gl-sets">
				<div v-for="(s, j) in e.log" :key="j" class="gl-set" :class="{ done: Number(s.reps) > 0 }">
					<label><input v-model="s.kg" type="number" min="0" step="any" inputmode="decimal" placeholder="0" :aria-label="`${e.name}, set ${j + 1}, weight in kg`" />kg</label>
					<label><input v-model="s.reps" type="number" min="0" step="1" inputmode="numeric" placeholder="0" :aria-label="`${e.name}, set ${j + 1}, reps`" />reps</label>
				</div>
				<button type="button" class="gl-add" :aria-label="`Add a set of ${e.name}`" @click="addSet(e)">+</button>
			</div>
		</fieldset>
	</div>
</template>

<style scoped>
.gl { display: flex; flex-direction: column; gap: 24px; }
.gl-ex { border: 0; padding: 0; margin: 0; min-width: 0; }
.gl-name { padding: 0; font-size: 1.1rem; font-weight: 750; letter-spacing: -0.02em; }
.gl-hint { margin: 2px 0 10px; font-size: 0.86rem; color: var(--text-secondary); }
/* A block per set, filled in the gym's colour once it has reps. */
.gl-sets { display: grid; grid-template-columns: repeat(auto-fill, minmax(98px, 1fr)); gap: 6px; }
.gl-set { display: flex; flex-direction: column; padding: 8px 12px 10px; border-radius: 14px; background: var(--surface-2); transition: background 0.2s; }
.gl-set.done { background: color-mix(in srgb, var(--color-gym-primary) 30%, var(--surface-elevated)); }
.gl-set label { display: flex; align-items: baseline; gap: 4px; font-size: 0.82rem; font-weight: 600; color: var(--text-secondary); }
.gl-set input { min-height: 40px !important; padding: 0 !important; border-radius: 0 !important; background: none !important; font-size: 1.4rem !important; font-weight: 800 !important; letter-spacing: -0.03em; appearance: textfield; -moz-appearance: textfield; border: 0 !important; border-bottom: 2px solid transparent !important; }
.gl-set input:focus { border-bottom-color: var(--primary-color) !important; }
.gl-set input::-webkit-inner-spin-button { appearance: none; margin: 0; }
.gl-add { min-height: 98px; border: 2px dashed var(--border-strong); border-radius: 14px; background: none; color: var(--text-secondary); font: 700 1.5rem var(--font-family); cursor: pointer; }
.gl-add:hover { background: var(--surface-2); color: var(--text-color); }
</style>
