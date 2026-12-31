<script setup lang="ts">
/** How hard it felt, from 1 to 10, as ten rising steps. Tap the same one again to clear it. */
import { computed, ref } from 'vue'
import { RPE_WORDS } from '@/utils/workouts'

const rpe = defineModel<number | undefined>()
const over = ref<number | null>(null)
const shown = computed(() => over.value ?? rpe.value ?? 0)
const color = (n: number) => (n <= 4 ? 'var(--success-color)' : n <= 7 ? 'var(--warning-color)' : 'var(--danger-color)')
</script>

<template>
	<fieldset class="form-group">
		<legend class="form-legend">How hard did it feel?</legend>
		<div class="es" role="radiogroup" aria-label="How hard did it feel, 1 to 10" @pointerleave="over = null">
			<button v-for="n in 10" :key="n" type="button" role="radio" :aria-checked="rpe === n" :aria-label="`${n}, ${RPE_WORDS[n]}`"
				@pointerenter="e => { if (e.pointerType === 'mouse') over = n }" @click="rpe = rpe === n ? undefined : n">
				<i :style="{ height: `${16 + n * 8.4}%`, background: n <= shown ? color(shown) : undefined }" /><span :class="{ on: n === shown }">{{ n }}</span>
			</button>
		</div>
		<p class="es-word">{{ shown ? RPE_WORDS[shown] : 'Optional: 1 is very easy, 10 is all-out' }}</p>
	</fieldset>
</template>

<style scoped>
.es { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 4px; }
.es button { display: flex; flex-direction: column; justify-content: flex-end; gap: 6px; height: 108px; padding: 0; border: 0; border-radius: 8px; background: none; cursor: pointer; color: var(--text-secondary); font: 650 0.9rem var(--font-family); }
.es i { display: block; border-radius: 7px; background: var(--graph-soft); transition: background 0.15s; }
.es .on { color: var(--text-color); font-weight: 800; }
.es-word { margin: 0; font-size: 1rem; font-weight: 650; }
</style>
