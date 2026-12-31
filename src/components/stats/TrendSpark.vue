<script setup lang="ts">
/**
 * A metric's own history as a staircase: one step per value, the newest one lit.
 *
 * It draws the same rolling number as the headline, so the last step is what the
 * card says and the outlined one is what it's being compared with. A missing week
 * is a gap, not a zero, and the steps float: their height shows the change, not
 * the amount.
 */
import { computed } from 'vue'
import type { Direction } from '@/utils/progress'
import { useScrub } from '@/components/charts/scrub'

const props = withDefaults(defineProps<{
	values: (number | null)[]
	/** Formatted values for the readout, same length as `values`. */
	labels?: (string | null)[]
	direction?: Direction
	/** Index of the step the headline is compared against, outlined. */
	compareIndex?: number | null
	height?: number
	/** Smaller values draw higher — for pace, where faster should look like up. */
	invert?: boolean
}>(), { labels: () => [], direction: 'unknown', compareIndex: null, height: 34 })

/** More steps than this are too thin to read; the newest ones matter most. */
const MAX = 20
const from = computed(() => Math.max(0, props.values.length - MAX))
const steps = computed(() => {
	const v = props.values.slice(from.value)
	const nums = v.filter((x): x is number => x !== null && Number.isFinite(x))
	if (nums.length < 2) return null
	const lo = Math.min(...nums), hi = Math.max(...nums), mid = (lo + hi) / 2
	// Tiny ranges get a minimum span, so rounding noise doesn't fill the whole height.
	const span = Math.max(hi - lo, Math.abs(hi) * 0.02, 1e-6)
	return v.map(x => {
		if (x === null || !Number.isFinite(x)) return null
		const t = 0.5 + (x - mid) / span
		return (props.invert ? 1 - t : t) * 100
	})
})
const { at, on } = useScrub(() => steps.value?.length ?? 0)
const reading = computed(() => (at.value === null ? null : props.labels[from.value + at.value] ?? null))
</script>

<template>
	<div v-if="steps" class="stairs" :class="direction" role="img" :aria-label="labels.filter(Boolean).join(', ') || 'Trend over the last 12 weeks'" :style="{ height: `${height}px` }" v-on="on">
		<span v-for="(s, i) in steps" :key="i" class="step">
			<i v-if="s !== null" :class="{ last: i === steps.length - 1, was: compareIndex !== null && i === compareIndex - from, on: at === i }" :style="{ bottom: `calc(${s / 100} * (100% - 7px))` }" />
		</span>
		<span v-if="reading && at !== null" class="tip" :style="{ left: `${Math.min(82, Math.max(18, ((at + 0.5) / steps.length) * 100))}%` }">{{ reading }}</span>
	</div>
	<p v-else class="none">The trend appears after two weeks of data</p>
</template>

<style scoped>
.stairs { --s: var(--text-secondary); position: relative; display: flex; gap: 3px; touch-action: pan-y; cursor: crosshair; }
.improving { --s: var(--success-color); }
.declining { --s: var(--warning-color); }
.step { position: relative; flex: 1; min-width: 2px; }
.step i { position: absolute; inset-inline: 0; height: 7px; border-radius: 3.5px; background: color-mix(in srgb, var(--s) 45%, var(--graph-soft)); transition: background 0.15s; }
.step .was { background: transparent; box-shadow: inset 0 0 0 1.5px var(--text-color); }
.step .last { background: var(--s); }
.step .on { background: var(--text-color); }
.tip { position: absolute; bottom: calc(100% + 5px); z-index: 2; transform: translateX(-50%); padding: 3px 9px; border-radius: 99px; background: var(--text-color); color: var(--background-color); font-size: 0.78rem; font-weight: 700; white-space: nowrap; pointer-events: none; }
.none { margin: 0; font-size: 0.8rem; color: var(--text-muted); }
</style>
