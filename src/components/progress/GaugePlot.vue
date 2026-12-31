<script setup lang="ts">
/** Training status as four steps from worn out to rested, with a marker where you stand. */
import { computed } from 'vue'
import { formPosition } from '@/utils/progressCards'
import { FORM_STATUS } from '@/utils/formStatus'
import type { TrainingLoad } from '@/utils/progress'

const props = defineProps<{ w: number; h: number; form: number; status: TrainingLoad['formLabel'] }>()

const STEPS = [['strained', 'var(--danger-color)'], ['building', 'var(--warning-color)'], ['neutral', 'var(--text-color)'], ['fresh', 'var(--success-color)']] as const
const g = computed(() => {
	const top = 86, base = props.h - 22, cw = props.w / 4
	return { base, at: Math.max(8, Math.min(props.w - 8, formPosition(props.form) * props.w)), steps: STEPS.map(([key, color], i) => { const height = (base - top) * (0.34 + i * 0.22); return { key, color, x: i * cw, w: cw - 5, y: base - height, h: height, on: key === props.status } }) }
})
const y = computed(() => g.value.steps[Math.min(3, Math.floor((g.value.at / props.w) * 4))].y - 6)
</script>

<template>
	<svg role="img" :aria-label="`Training status: ${FORM_STATUS[status].word}. ${FORM_STATUS[status].advice}`">
		<text class="word" y="30">{{ FORM_STATUS[status].word }}</text>
		<text y="54">{{ FORM_STATUS[status].short }}</text>
		<rect v-for="(s, i) in g.steps" :key="s.key" class="grow" :style="{ '--d': `${0.1 + i * 0.09}s` }" :x="s.x" :y="s.y" :width="s.w" :height="s.h" rx="8" :fill="s.on ? s.color : 'var(--graph-soft)'" :data-t="FORM_STATUS[s.key].word" />
		<path class="pop" style="--d: .6s" :d="`M${g.at - 7},${y - 11}h14l-7,10z`" fill="var(--text-color)" stroke="var(--text-color)" stroke-width="3" stroke-linejoin="round" />
		<text :y="h - 3">Tired</text><text :x="w - 5" :y="h - 3" text-anchor="end">Rested</text>
	</svg>
</template>

<style scoped>
.word { fill: var(--text-color) !important; font-size: 32px !important; font-weight: 800 !important; font-stretch: 110%; letter-spacing: -0.04em; }
</style>
