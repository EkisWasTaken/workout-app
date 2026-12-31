<script setup lang="ts">
/**
 * The brand's mark on every page: a running track whose seven lanes are the
 * week, Monday innermost, each lit in the colour of what was done that day.
 * It holds still; `lap` sends one light round when something has happened.
 */
import { ref } from 'vue'
import { motionOK } from '@/components/charts/motion'

defineProps<{
	/** One colour per day from Monday, or null for a day with nothing done. */
	days?: (string | null)[]
}>()

const runners = ref<{ id: number; lane: number; secs: number; color: string; delay: number }[]>([])
let id = 0
function lap(lane: number, secs: number, color: string, delay = 0) {
	if (motionOK.value) runners.value.push({ id: id++, lane, secs, color, delay })
}
defineExpose({ lap })
</script>

<template>
	<div class="lanes" aria-hidden="true">
		<i v-for="n in 7" :key="n" :class="{ lit: days?.[n - 1] }" :style="{ '--n': n - 1, '--c': days?.[n - 1] ?? undefined }" />
		<b v-for="r in runners" :key="r.id" :style="{ '--n': r.lane, '--c': r.color, animationDuration: `${r.secs}s`, animationDelay: `${r.delay}s` }"
			@animationend="runners = runners.filter(x => x.id !== r.id)" />
	</div>
</template>

<style scoped>
.lanes { --r0: 100px; --st: 22px; --x: 80%; --y: -70px; --w: 3px; position: absolute; inset: 0 0 auto; height: 240px; overflow: hidden; pointer-events: none; }
.lanes > * { --d: calc(2 * (var(--r0) + var(--n) * var(--st))); position: absolute; left: var(--x); top: var(--y); width: var(--d); height: var(--d); margin: calc(var(--d) / -2); border-radius: 50%; box-sizing: border-box; }
i { border: var(--w) solid var(--track); opacity: 0.38; transition: border-color 0.6s, opacity 0.6s; }
.lit { border-color: var(--c); opacity: 0.9; }
b { background: conic-gradient(transparent 76%, var(--c) 99.6%, transparent); -webkit-mask: radial-gradient(closest-side, transparent calc(100% - 6px), #000 calc(100% - 5px)); mask: radial-gradient(closest-side, transparent calc(100% - 6px), #000 calc(100% - 5px)); animation: lap linear both; }
@keyframes lap { from { transform: rotate(-90deg); opacity: 0; } 8%, 88% { opacity: 1; } to { transform: rotate(270deg); opacity: 0; } }
@media (max-width: 720px) { .lanes { --r0: 120px; --st: 9px; --x: 62%; --y: -110px; } }
</style>
