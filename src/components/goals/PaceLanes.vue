<script setup lang="ts">
/** Every training pace on one scale, slow to fast, so how far apart they are is something you see. */
import { computed } from 'vue'
import { fmtPace, type PaceRange } from '@/utils/vdot'

const props = defineProps<{ paces: PaceRange[] }>()
const slow = computed(() => Math.max(...props.paces.map(p => p.slowSecPerKm)))
const fast = computed(() => Math.min(...props.paces.map(p => p.fastSecPerKm)))
const at = (s: number) => ((slow.value - s) / Math.max(1, slow.value - fast.value)) * 100
</script>

<template>
	<ol class="lanes">
		<li v-for="(p, i) in paces" :key="p.key">
			<span>{{ p.label }}</span>
			<b>{{ fmtPace(p.fastSecPerKm) }} to {{ fmtPace(p.slowSecPerKm) }}</b>
			<div><i :style="{ left: `${at(p.slowSecPerKm)}%`, width: `max(14px, ${at(p.fastSecPerKm) - at(p.slowSecPerKm)}%)`, background: `color-mix(in srgb, var(--color-running-primary) ${40 + i * 12}%, var(--graph-soft))` }" /></div>
		</li>
	</ol>
</template>

<style scoped>
.lanes { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.lanes li { display: grid; grid-template-columns: 1fr auto; gap: 5px 12px; align-items: baseline; }
.lanes span { font-weight: 600; color: var(--text-secondary); }
.lanes b { font-size: 1.1rem; font-weight: 750; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.lanes div { position: relative; grid-column: 1 / -1; height: 22px; margin-right: 14px; border-radius: 7px; background: linear-gradient(var(--surface-2), var(--surface-2)) center / calc(100% + 14px) 2px repeat-x; }
.lanes i { position: absolute; top: 0; bottom: 0; border-radius: 7px; }
</style>
