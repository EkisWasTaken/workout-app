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
	return last ? `Last ${last.log.map(s => `${s.kg}×${s.reps}`).join(', ')}` : 'First time logged'
}
</script>

<template>
	<div class="gl" @input="touched = true" @click="touched = true">
		<fieldset v-for="(e, i) in model" :key="i + e.name" class="gl-ex">
			<legend>
				<span class="gl-name">{{ e.name }}</span>
				<span class="gl-rx mono">{{ e.sets }}×{{ e.reps }}</span>
			</legend>
			<span class="gl-hint">{{ hint(e) }}</span>
			<div class="gl-sets">
				<div v-for="(s, j) in e.log" :key="j" class="gl-set">
					<span class="gl-no">{{ j + 1 }}</span>
					<input v-model="s.kg" type="number" min="0" step="any" inputmode="decimal" placeholder="kg"
						:aria-label="`${e.name}, set ${j + 1}, weight in kg`" />
					<span>×</span>
					<input v-model="s.reps" type="number" min="0" step="1" inputmode="numeric" placeholder="reps"
						:aria-label="`${e.name}, set ${j + 1}, reps`" />
				</div>
				<button type="button" class="gl-add" @click="addSet(e)">+ set</button>
			</div>
		</fieldset>
	</div>
</template>

<style scoped>
.gl { display: flex; flex-direction: column; gap: 10px; }
.gl-ex { border: 1px solid var(--border-color); border-radius: var(--radius-sm); padding: 6px 10px 10px; margin: 0; min-width: 0; }
.gl-ex legend { padding: 0 4px; display: flex; gap: 8px; align-items: baseline; }
.gl-name { font-weight: 600; font-size: 0.85rem; }
.gl-rx, .gl-hint { font-size: 0.73rem; color: var(--text-muted); }
.gl-sets { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; align-items: center; }
.gl-set { display: flex; align-items: center; gap: 4px; color: var(--text-muted); }
.gl-no { font-size: 0.7rem; width: 10px; }
.gl-set input {
	width: 64px; box-sizing: border-box; padding: 7px 8px; font: inherit; font-size: 0.85rem;
	background: var(--surface-2); color: var(--text-color);
	border: 1px solid var(--border-color); border-radius: var(--radius-sm);
}
.gl-set input:focus { outline: none; border-color: var(--primary-color); box-shadow: 0 0 0 3px var(--primary-soft); }
.gl-add { border: 1px dashed var(--border-color); background: none; color: var(--text-muted); border-radius: var(--radius-sm); padding: 5px 10px; cursor: pointer; font: inherit; font-size: 0.76rem; }
.gl-add:hover { color: var(--primary-color); border-color: var(--primary-color); }
</style>
