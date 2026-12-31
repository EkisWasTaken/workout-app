<script setup lang="ts">
/** What a goal asks for, in steps of fitness: solid ones you have, outlined ones are still to climb. */
import { computed } from 'vue'

const props = defineProps<{ now: number; needed: number; /** The hardest goal on the page, so every row shares a scale. */ top: number }>()
const from = computed(() => Math.floor(props.now) - 4)
/** One block per VDOT point, part-filled where today's fitness falls inside it. */
const blocks = computed(() => Array.from({ length: Math.max(1, Math.ceil(Math.max(props.top, props.now)) - from.value) }, (_, i) => {
	const lo = from.value + i
	return { have: Math.max(0, Math.min(1, props.now - lo)), want: lo < props.needed, i }
}))
</script>

<template>
	<div class="steps" role="img" :aria-label="`Fitness ${now} of the ${needed} it takes`">
		<span v-for="b in blocks" :key="b.i" :class="{ want: b.want && b.have < 1, none: !b.want && !b.have }"><i :style="{ width: `${b.have * 100}%` }" /></span>
	</div>
</template>

<style scoped>
.steps { display: flex; gap: 4px; height: 30px; }
.steps span { position: relative; flex: 1; border-radius: 7px; overflow: hidden; }
.steps .want { box-shadow: inset 0 0 0 2px var(--color-running-primary); }
.steps .none { background: var(--surface-2); }
.steps i { display: block; height: 100%; background: var(--color-running-primary); }
</style>
