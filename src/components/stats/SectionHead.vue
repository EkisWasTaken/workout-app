<script setup lang="ts">
/**
 * Section heading plus a quiet note, used by every stats tab. The heading
 * glows once, softly, the first time it scrolls into view.
 */
import { ref } from 'vue'
import { useInView } from '@/components/charts/motion'

defineProps<{ title: string; note?: string }>()
const el = ref<HTMLElement>()
const seen = useInView(el, 0)
</script>

<template>
	<div ref="el" class="section-head" :class="{ seen }">
		<h2>{{ title }}</h2>
		<span v-if="note" class="section-note">{{ note }}</span>
		<slot name="aside" />
	</div>
</template>

<style scoped>
.section-head {
	display: flex;
	align-items: baseline;
	gap: 10px;
	flex-wrap: wrap;
	margin: 22px 0 11px;
}
.section-head h2 {
	font-size: 1.02rem;
	font-weight: 600;
	font-family: var(--font-family);
	margin: 0;
}
.section-head.seen h2 { animation: sh-glow 1.4s ease-out; }
@keyframes sh-glow {
	from { text-shadow: 0 0 14px color-mix(in srgb, var(--primary-color) 55%, transparent); }
	to { text-shadow: 0 0 14px transparent; }
}
.section-note {
	font-size: 0.78rem;
	color: var(--text-muted);
}
</style>
