<script setup lang="ts">
/** Today's macros as columns of ten blocks that fill as you log food. */
import { computed } from 'vue'
import type { Macros } from '@/utils/energy'

const props = defineProps<{ w: number; h: number; eaten: Macros; target: Macros }>()
const N = 10
const cols = computed(() => ([['Protein', 'proteinG', 'var(--success-color)'], ['Carbs', 'carbsG', 'var(--warning-color)'], ['Fat', 'fatG', '#a893f0']] as const).map(([name, key, color], i) => {
	const eaten = Math.round(props.eaten[key]), target = Math.round(props.target[key]), left = target - eaten, share = target ? Math.min(1, eaten / target) * N : 0
	const cw = props.w / 3, step = (props.h - 48) / N
	return {
		name, color, eaten, target, x: i * cw, w: cw - 14, tip: `${name}: ${left > 0 ? `${left} g left` : `${-left} g over`}`,
		blocks: Array.from({ length: N }, (_, k) => ({ y: (N - 1 - k) * step, h: step - 3, fill: Math.max(0, Math.min(1, share - k)), d: `${0.1 + i * 0.1 + k * 0.05}s` })),
	}
}))
</script>

<template>
	<svg role="img" :aria-label="cols.map(r => `${r.name} ${r.eaten} of ${r.target} grams`).join(', ')">
		<g v-for="c in cols" :key="c.name" :transform="`translate(${c.x},0)`" :data-t="c.tip">
			<template v-for="(b, k) in c.blocks" :key="k">
				<rect :y="b.y" :width="c.w" :height="b.h" rx="4" fill="var(--graph-soft)" />
				<rect v-if="b.fill" class="pop" :style="{ '--d': b.d }" :y="b.y" :width="c.w * b.fill" :height="b.h" rx="4" :fill="c.color" />
			</template>
			<text class="strong" :y="h - 25">{{ c.name }}</text>
			<text :y="h - 5">{{ c.eaten }} of {{ c.target }} g</text>
		</g>
	</svg>
</template>
