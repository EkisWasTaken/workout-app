<script setup lang="ts">
/** The explanation under a chart, folded away until asked for. */
withDefaults(defineProps<{ title?: string }>(), { title: 'How it\'s worked out' })
</script>

<template>
	<details class="how">
		<summary>{{ title }}</summary>
		<div class="how-body"><slot /></div>
	</details>
</template>

<style scoped>
.how { margin-top: 10px; }
.how summary { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; cursor: pointer; font-size: 0.8rem; font-weight: 600; color: var(--text-muted); list-style: none; }
.how summary::-webkit-details-marker { display: none; }
.how summary::before { content: '?'; display: grid; place-items: center; width: 17px; height: 17px; border-radius: 50%; border: 1.5px solid currentColor; font-size: 0.7rem; }
.how summary:hover, .how[open] summary { color: var(--text-color); }
.how-body { font-size: 0.84rem; line-height: 1.55; color: var(--text-secondary); max-width: 72ch; }
.how-body :deep(p) { margin: 6px 0 0; }
</style>
