<script setup lang="ts" generic="T extends string | number">
/** The few periods a graph can show, as one small switch. */
defineProps<{ options: { key: T; label: string }[] }>()
const picked = defineModel<T>({ required: true })
</script>

<template>
	<div class="rp" role="group" aria-label="Period">
		<button v-for="o in options" :key="o.key" type="button" :aria-pressed="picked === o.key" @click="picked = o.key">{{ o.label }}</button>
	</div>
</template>

<style scoped>
.rp { display: flex; gap: 2px; padding: 3px; border-radius: 99px; background: var(--surface-2); }
.rp button { min-height: 30px; min-width: 38px; padding: 0 11px; border: 0; border-radius: 99px; background: none; color: var(--text-secondary); font: inherit; font-size: 0.82rem; font-weight: 650; cursor: pointer; transition: background 0.2s, color 0.2s; }
.rp button:hover { color: var(--text-color); }
.rp [aria-pressed='true'] { background: var(--text-color); color: var(--background-color); }
@media (pointer: coarse) { .rp button { min-height: 40px; min-width: 44px; } }
</style>
