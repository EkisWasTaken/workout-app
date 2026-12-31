<script setup lang="ts">
/** Section heading plus a quiet note, used by every stats tab. */
defineProps<{ title: string; note?: string }>()
</script>

<template>
	<div class="section-head">
		<h2>{{ title }}</h2>
		<span v-if="note" class="section-note">{{ note }}</span>
		<slot name="aside" />
	</div>
</template>

<style scoped>
.section-head { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 14px; margin: 38px 0 14px; }
.section-head h2 { margin: 0; font-size: 1.6rem; font-weight: 800; font-stretch: 110%; letter-spacing: -0.04em; line-height: 1.15; }
.section-note { font-size: 0.94rem; color: var(--text-secondary); }
</style>
