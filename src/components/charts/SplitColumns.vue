<script setup lang="ts">
/** Every kilometre as a column, taller when faster. Point at one to read it. */
import { computed } from 'vue'
import ChartHead from './ChartHead.vue'
import PlotBox from './PlotBox.vue'
import { useScrub } from './scrub'

export interface Split { km: number; speed: number; value: string; note: string }
const props = defineProps<{ splits: Split[]; color: string; unit: string; average: string }>()
const { at, on } = useScrub(() => props.splits.length)

const range = computed(() => { const v = props.splits.map(s => s.speed).filter(x => x > 0); return [Math.min(...v), Math.max(...v)] })
/** The slowest still stands a third as tall, so the difference shows without pretending it stood still. */
const tall = (v: number) => (v <= 0 ? 0.04 : range.value[1] > range.value[0] ? 0.34 + 0.66 * ((v - range.value[0]) / (range.value[1] - range.value[0])) : 1)
const best = computed(() => props.splits.reduce((b, s, i) => (s.speed > props.splits[b].speed ? i : b), 0))
const head = computed(() => {
	const s = at.value === null ? null : props.splits[at.value]
	return s ? { value: s.value, note: `Kilometre ${s.km}${s.note ? `, ${s.note}` : ''}` }
		: { value: props.average, note: props.splits.every(k => k.value === props.splits[0].value) ? 'The same all the way' : `On average. Fastest was kilometre ${props.splits[best.value].km}, at ${props.splits[best.value].value}` }
})
</script>

<template>
	<div>
		<ChartHead :value="head.value" :unit="unit" :note="head.note" />
		<PlotBox v-slot="s" :height="230">
			<svg v-for="cw in [s.w / splits.length]" :key="0" role="img" tabindex="0" v-on="on"
				:aria-label="`Splits. ${splits.map(k => `Kilometre ${k.km}: ${k.value}`).join(', ')}`">
				<rect width="100%" height="100%" fill="transparent" />
				<g v-for="(k, i) in splits" :key="i" class="col" :class="{ dim: at !== null && at !== i }">
					<rect class="grow" :style="{ '--d': `${i * 0.03}s` }" :x="i * cw + cw * 0.08" :width="cw * 0.84" :y="s.h - 24 - tall(k.speed) * (s.h - 48)" :height="tall(k.speed) * (s.h - 48)"
						:rx="Math.min(8, cw / 5)" :fill="i === best ? color : `color-mix(in srgb, ${color} 62%, var(--graph-soft))`" />
					<text v-if="cw >= 38 || i === (at ?? best)" class="fade" :class="{ strong: i === (at ?? best) }" :x="Math.max(18, Math.min(s.w - 18, (i + 0.5) * cw))" :y="s.h - 31 - tall(k.speed) * (s.h - 48)" text-anchor="middle">{{ k.value }}</text>
					<text v-if="cw >= 20 || k.km % 5 === 0" :x="(i + 0.5) * cw" :y="s.h - 5" text-anchor="middle">{{ k.km }}</text>
				</g>
			</svg>
		</PlotBox>
	</div>
</template>
