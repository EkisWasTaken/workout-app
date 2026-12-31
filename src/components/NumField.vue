<script setup lang="ts">
/** A large number field that settles on a value inside its limits when you leave it. */
const model = defineModel<number | null>({ required: true })
const props = defineProps<{ label: string; unit?: string; min: number; max: number; step?: number }>()

function commit(e: Event) {
	const el = e.target as HTMLInputElement
	model.value = el.value === '' || isNaN(+el.value) ? null : Math.min(props.max, Math.max(props.min, +el.value))
	// Vue leaves the box alone when a clamped value equals the one it had.
	el.value = String(model.value ?? '')
}
</script>

<template>
	<label class="form-group">
		<span class="form-legend">{{ label }}</span>
		<span class="num"><input type="number" :inputmode="step && step < 1 ? 'decimal' : 'numeric'" :value="model ?? ''" :min="min" :max="max" :step="step ?? 1" placeholder="0" @change="commit" /><i v-if="unit">{{ unit }}</i></span>
	</label>
</template>
