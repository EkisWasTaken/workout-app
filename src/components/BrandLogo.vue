<template>
	<!-- The app mark: a T made of two track lanes. public/favicon.svg is the same drawing: change both together. -->
	<svg class="brand-logo" :width="size" :height="size" viewBox="0 0 24 24" role="img" aria-label="Trainlog">
		<path d="M1 4h6a3 3 0 0 1 3 3v15M23 4h-6a3 3 0 0 0-3 3v15M1 9.5h3a2 2 0 0 1 2 2V22M23 9.5h-3a2 2 0 0 0-2 2V22" />
	</svg>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 32 })
</script>

<style scoped>
.brand-logo { display: block; flex-shrink: 0; fill: none; stroke: var(--primary-color); stroke-width: 2.3; stroke-linecap: round; overflow: visible; }
</style>
