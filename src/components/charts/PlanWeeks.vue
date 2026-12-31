<script setup lang="ts">
/** The weeks of a plan as columns you tap: the one picked is spelled out underneath. */
import { computed } from 'vue'

export interface PlanWeek { id: number; label: string; tick: string; value: string; blocks: { size: number; color: string }[] }
const props = defineProps<{ weeks: PlanWeek[]; /** Size the columns start from, for things that never reach zero. */ floor?: number }>()
const picked = defineModel<number>({ required: true })

const total = (w: PlanWeek) => w.blocks.reduce((s, b) => s + b.size, 0)
const span = computed(() => Math.max(0.001, ...props.weeks.map(total).map(t => t - (props.floor ?? 0))))
// The floor comes off the bottom block, the only one there is when a floor is used.
const share = (w: PlanWeek, i: number) => ((w.blocks[i].size - (i ? 0 : props.floor ?? 0)) / span.value) * 100

function step(e: KeyboardEvent, by: number) {
	const i = props.weeks.findIndex(w => w.id === picked.value) + by
	if (!props.weeks[i]) return
	picked.value = props.weeks[i].id
	;((e.currentTarget as HTMLElement).children[i] as HTMLElement).focus()
}
</script>

<template>
	<div class="pw" role="radiogroup" aria-label="Week" @keydown.left.prevent="step($event, -1)" @keydown.right.prevent="step($event, 1)">
		<button v-for="w in weeks" :key="w.id" type="button" role="radio" :aria-checked="w.id === picked" :tabindex="w.id === picked ? 0 : -1"
			:aria-label="`${w.label}, ${w.value}`" @click="picked = w.id">
			<b v-if="w.id === picked">{{ w.value }}</b>
			<span class="bar"><i v-for="(b, i) in w.blocks" :key="i" :style="{ height: `${share(w, i)}%`, background: b.color }" /></span>
			<span class="tick">{{ w.tick }}</span>
		</button>
	</div>
</template>

<style scoped>
.pw { display: flex; height: 210px; padding-top: 26px; }
.pw button { position: relative; flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; padding: 0 1.5px; border: 0; background: none; color: var(--text-secondary); cursor: pointer; font: 600 0.78rem var(--font-family); }
.bar { flex: 1; min-height: 0; display: flex; flex-direction: column-reverse; opacity: 0.62; transition: opacity 0.15s; }
.bar i { flex: none; border-radius: 5px; background-clip: padding-box !important; border-top: 2px solid transparent; box-sizing: border-box; }
button:hover .bar { opacity: 0.85; }
[aria-checked='true'] .bar { opacity: 1; }
[aria-checked='true'] .tick { color: var(--text-color); font-weight: 750; }
.pw b { position: absolute; left: 50%; bottom: 100%; transform: translateX(-50%); margin-bottom: 4px; white-space: nowrap; font-size: 1rem; font-weight: 800; letter-spacing: -0.02em; color: var(--text-color); }
/* Kept off the edges, where a centred label would be cut. */
.pw button:first-child b { left: 0; transform: none; }
.pw button:last-child b { left: auto; right: 0; transform: none; }
.tick { height: 1.2em; white-space: nowrap; overflow: visible; text-align: left; }
</style>
