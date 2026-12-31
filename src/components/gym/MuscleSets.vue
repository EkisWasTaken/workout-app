<script setup lang="ts">
/** The week's working sets as blocks, one a set: filled when lifted, outlined when still planned, faint up to the top of the target. */
import { computed, ref } from 'vue'
import type { Muscle } from '@/utils/gym'
import { useInView } from '@/components/charts/motion'

const props = defineProps<{ muscles: { muscle: Muscle; done: number; sets: number; target: [number, number] }[] }>()
const el = ref<HTMLElement>()
const playing = useInView(el)

const rows = computed(() => props.muscles.map(m => {
	const [lo, hi] = m.target, n = Math.max(hi, m.sets)
	return {
		...m, lo, blocks: Array.from({ length: n }, (_, i) => (i < m.done ? 'done' : i < m.sets ? 'plan' : 'open')),
		say: m.done >= lo ? 'Enough for the week' : m.sets >= lo ? `${lo - m.done} more, and planned` : `${lo - m.sets} short, even with the plan`,
		state: m.done >= lo ? 'ok' : m.sets >= lo ? '' : 'low',
	}
}))
/** One scale for all rows, so a block is the same size everywhere. */
const most = computed(() => Math.max(1, ...rows.value.map(r => r.blocks.length)))
</script>

<template>
	<ul ref="el" class="ms" :class="{ playing }">
		<li v-for="r in rows" :key="r.muscle">
			<span class="name">{{ r.muscle }}</span>
			<span class="say" :class="r.state">{{ r.say }}</span>
			<span class="blocks" role="img" :aria-label="`${r.muscle}: ${r.done} sets done, ${r.sets} with the plan, aim for ${r.target[0]} to ${r.target[1]}`" :style="{ '--n': most }">
				<i v-for="(b, i) in r.blocks" :key="i" :class="[b, { min: i === r.lo - 1 }]" :style="{ '--i': i }" />
			</span>
			<span class="num"><strong>{{ r.done }}</strong> of {{ r.target[0] }}–{{ r.target[1] }}</span>
		</li>
	</ul>
</template>

<style scoped>
.ms { --c: var(--color-gym-primary); list-style: none; margin: 0; padding: 0; width: 100%; display: grid; gap: 15px; }
.ms li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 5px 14px; }
.name { font-weight: 700; text-transform: capitalize; }
.say { font-size: 0.82rem; color: var(--text-secondary); text-align: right; }
.say.ok { color: var(--success-color); }
.say.low { color: var(--warning-color); }
.blocks { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: 3px; height: 20px; }
.blocks i { position: relative; border-radius: 4px; }
.done { background: var(--c); animation: in 0.3s calc(var(--i) * 0.05s) cubic-bezier(0.2, 1.1, 0.35, 1) backwards; }
.plan { box-shadow: inset 0 0 0 1.8px var(--c); }
.open { background: var(--surface-2); }
/* Where the target starts. */
.min::after { content: ''; position: absolute; right: -2.5px; top: -4px; bottom: -4px; width: 2px; border-radius: 1px; background: var(--text-color); }
.ms:not(.playing) .done { animation-play-state: paused; }
@keyframes in { from { transform: scale(0); } }
.num { min-width: 66px; font-size: 0.84rem; color: var(--text-secondary); text-align: right; font-variant-numeric: tabular-nums; }
.num strong { font-size: 1.05rem; color: var(--text-color); }
</style>
