<script setup lang="ts">
/** This week's sessions as a lane per sport: a block each, as long as the session, solid once it's done. */
import { computed } from 'vue'
import type { Ring } from '@/utils/progressCards'

const props = defineProps<{ w: number; h: number; lanes: (Ring & { sessions: { size: number; done: boolean; name: string }[] })[] }>()
const NAMES = { running: 'Running', gym: 'Gym', bike: 'Cycling' }

const rows = computed(() => props.lanes.map((l, i) => {
	const lh = props.h / props.lanes.length, total = l.sessions.reduce((s, x) => s + x.size, 0) || 1, gap = 4
	const room = props.w - gap * (l.sessions.length - 1), bh = Math.min(34, lh - 34)
	let x = 0
	return {
		...l, y: i * lh + (lh - bh - 28) / 2, bh, c: `var(--color-${l.sport}-primary)`,
		blocks: l.sessions.map(s => { const w = (s.size / total) * room, b = { ...s, x, w }; x += w + gap; return b }),
	}
}))
</script>

<template>
	<svg role="img" :aria-label="lanes.map(r => `${NAMES[r.sport]}: ${r.done} of ${r.target} ${r.unit}`).join('. ')">
		<g v-for="(r, i) in rows" :key="r.sport" :transform="`translate(0,${r.y})`">
			<text class="strong" y="14">{{ NAMES[r.sport] }}</text>
			<text :x="w" y="14" text-anchor="end">{{ r.done }} of {{ r.target }} {{ r.unit }}</text>
			<rect v-for="(b, k) in r.blocks" :key="k" class="pop" :style="{ '--d': `${0.1 + i * 0.12 + k * 0.05}s` }" :x="b.x + (b.done ? 0 : 1)" :y="b.done ? 26 : 27" :width="Math.max(2, b.w - (b.done ? 0 : 2))" :height="r.bh - (b.done ? 0 : 2)" rx="6"
				:fill="b.done ? r.c : 'transparent'" :stroke="b.done ? 'none' : r.c" stroke-width="2" :stroke-dasharray="b.done ? undefined : '4 4'" pointer-events="all" :data-t="b.name" />
		</g>
	</svg>
</template>
