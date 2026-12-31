<script setup lang="ts">
/** Add a race, or change anything about one you have, including what you ran. */
import { computed, reactive, ref, watch } from 'vue'
import CustomModal from '@/components/CustomModal.vue'
import { DISTANCE_LABELS, DISTANCES, fmtTime, parseTime, TERRAIN_PRESETS } from '@/utils/vdot'
import type { AddRaceGoalPayload, RaceGoal, RacePriority } from '@/types'

const show = defineModel<boolean>('show', { required: true })
const props = defineProps<{ race: RaceGoal | null; saving: boolean }>()
const emit = defineEmits<{ save: [AddRaceGoalPayload]; remove: [RaceGoal] }>()

const f = reactive({ name: '', date: '', km: '' as number | '', goal: '', result: '', terrain: 1, priority: 'A' as RacePriority })
const confirming = ref(false)
watch(show, open => {
	if (!open) return
	const r = props.race
	confirming.value = false
	Object.assign(f, {
		name: r?.name ?? '', date: r?.date ?? '', km: r?.distance_km ?? '', terrain: r?.terrain_factor ?? 1, priority: r?.priority ?? 'A',
		goal: r?.goal_time_secs ? fmtTime(r.goal_time_secs) : '', result: r?.result_time_secs ? fmtTime(r.result_time_secs) : '',
	})
})

const PRESETS = Object.entries(DISTANCES).map(([k, m]) => ({ label: DISTANCE_LABELS[k as keyof typeof DISTANCES], km: m / 1000 }))
const PRIORITIES: { v: RacePriority; label: string }[] = [{ v: 'A', label: 'Main goal' }, { v: 'B', label: 'Important' }, { v: 'C', label: 'Tune-up' }]
const past = computed(() => !!f.date && f.date <= new Date().toISOString().slice(0, 10))
const bad = (t: string) => t.trim() !== '' && parseTime(t) === null
const ready = computed(() => !!f.name.trim() && !!f.date && !bad(f.goal) && !bad(f.result))
const secs = (t: string) => (t.trim() ? parseTime(t) : null)

function save() {
	if (!ready.value) return
	emit('save', {
		name: f.name.trim(), date: f.date, distance_km: f.km === '' ? null : Number(f.km), goal_time_secs: secs(f.goal), priority: f.priority,
		// Left out unless changed: databases without these columns still take the race.
		...(f.terrain !== (props.race?.terrain_factor ?? 1) ? { terrain_factor: f.terrain } : {}),
		...(props.race || f.result ? { result_time_secs: secs(f.result) } : {}),
	})
}
</script>

<template>
	<CustomModal v-model:show="show" :title="race ? race.name : 'Add a race'">
		<form class="form-container" @submit.prevent="save">
			<div class="form-row">
				<label class="form-group"><span class="form-legend">Race</span><input v-model="f.name" type="text" placeholder="Stockholm Half" required /></label>
				<label class="form-group"><span class="form-legend">Date</span><input v-model="f.date" type="date" required /></label>
			</div>
			<div class="form-group">
				<label class="form-legend" for="rm-km">Distance</label>
				<span class="num"><input id="rm-km" v-model="f.km" type="number" inputmode="decimal" min="0" step="any" placeholder="0" /><i>km</i></span>
				<div class="choices"><button v-for="p in PRESETS" :key="p.km" type="button" :aria-pressed="Number(f.km) === p.km" @click="f.km = p.km">{{ p.label }}</button></div>
			</div>
			<div class="form-row">
				<label class="form-group"><span class="form-legend">Goal time</span><span class="num"><input v-model="f.goal" type="text" placeholder="1:45:00" :aria-invalid="bad(f.goal)" /></span></label>
				<label v-if="past" class="form-group"><span class="form-legend">You ran</span><span class="num"><input v-model="f.result" type="text" placeholder="1:44:30" :aria-invalid="bad(f.result)" /></span></label>
			</div>
			<p v-if="bad(f.goal) || bad(f.result)" class="rm-bad">Write a time as 44:30 or 1:42:00.</p>
			<fieldset class="form-group"><legend class="form-legend rm-l">How much it matters</legend>
				<div class="choices"><button v-for="p in PRIORITIES" :key="p.v" type="button" :aria-pressed="f.priority === p.v" @click="f.priority = p.v">{{ p.label }}</button></div>
			</fieldset>
			<fieldset class="form-group"><legend class="form-legend rm-l">The course</legend>
				<div class="choices"><button v-for="t in TERRAIN_PRESETS" :key="t.factor" type="button" :aria-pressed="f.terrain === t.factor" @click="f.terrain = t.factor">{{ t.label }}</button></div>
				<span v-if="f.terrain !== 1" class="field-hint">Expect about {{ Math.round((f.terrain - 1) * 100) }}% slower than on a flat road.</span>
			</fieldset>
			<div class="modal-actions">
				<button v-if="race" type="button" class="action-button delete-button" @click="confirming ? emit('remove', race) : (confirming = true)">{{ confirming ? 'Tap again to delete' : 'Delete' }}</button>
				<button type="submit" class="action-button primary" :disabled="!ready || saving">{{ saving ? 'Saving' : race ? 'Save changes' : 'Add race' }}</button>
			</div>
		</form>
	</CustomModal>
</template>

<style scoped>
.rm-l { margin-bottom: 7px; }
.rm-bad { margin: -8px 0 0; color: var(--danger-color); font-weight: 600; }
</style>
