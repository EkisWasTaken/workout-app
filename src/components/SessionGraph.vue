<script setup lang="ts">
/** A session drawn as blocks: width is time, height is effort. */
import { computed, ref } from 'vue'
import { useInView } from '@/components/charts/motion'
import type { SessionPart } from '@/utils/sessionGraph'

const props = defineProps<{
	parts: SessionPart[]
	/** A short one for lists. */
	compact?: boolean
	/** Bars only: whatever sits next to the graph names the parts. */
	bare?: boolean
}>()

const el = ref<HTMLElement>()
const playing = useInView(el, 0)

const drawn = computed(() => {
	let i = 0
	return props.parts.map(p => ({
		...p,
		size: p.blocks.reduce((s, b) => s + b.size, 0),
		blocks: p.blocks.map(b => ({ ...b, delay: Math.min(i++ * 28, 700) })),
	}))
})
</script>

<template>
	<div ref="el" class="sg" :class="{ compact, bare, playing }">
		<div v-for="p in drawn" :key="p.key" class="sg-part" :class="`sg-${p.key}`" :style="{ flexGrow: p.size }">
			<div class="sg-bars" :aria-hidden="!bare" :role="bare ? 'img' : undefined" :aria-label="bare ? p.label : undefined">
				<span v-for="(b, i) in p.blocks" :key="i" class="sg-b" :class="b.kind" :title="b.title"
					:style="{ flexGrow: b.size, height: b.effort + '%', animationDelay: b.delay + 'ms' }" />
			</div>
			<p v-if="!bare" class="sg-label">
				<strong>{{ p.label }}</strong><span v-if="p.note">{{ p.note }}</span>
			</p>
		</div>
	</div>
</template>

<style scoped>
.sg { --c: var(--tag-color, var(--color-running-primary)); --h: 148px; --gap: 4px; display: flex; gap: var(--gap); }
.sg.compact { --h: 76px; --gap: 3px; }
.sg-part { flex: 1 1 0; min-width: 58px; }
.sg-bars { display: flex; align-items: flex-end; gap: var(--gap); height: var(--h); }
.sg-b { flex: 1 1 0; min-width: 2px; border-radius: 6px; transform-origin: bottom; animation: sg-rise 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.1) both; transition: filter 0.15s; }
.sg:not(.playing) .sg-b { animation-play-state: paused; }
.sg-b:hover { filter: brightness(1.18); }
@keyframes sg-rise { from { transform: scaleY(0); } }
.work, .stride { background: linear-gradient(to bottom, var(--c), color-mix(in srgb, var(--c) 78%, var(--graph-soft))); }
.easy, .jog { background: color-mix(in srgb, var(--c) 42%, var(--graph-soft)); }
.jog { opacity: 0.7; }
.sg-finish .sg-bars { gap: 2px; }
.sg-finish .sg-b { border-radius: 3px; }
.sg-label { margin: 9px 0 0; padding-right: 6px; font-size: 0.82rem; line-height: 1.35; color: var(--text-secondary); }
.sg-label strong { display: block; font-weight: 650; color: var(--text-color); }
.compact .sg-b { border-radius: 4px; }
.compact .sg-label { margin-top: 6px; font-size: 0.76rem; }
.bare { gap: calc(var(--gap) * 3); }
.bare .sg-part { min-width: 0; }
@media (max-width: 520px) {
	.sg { --h: 120px; --gap: 3px; }
	.sg-b { border-radius: 4px; }
	.sg-label { font-size: 0.76rem; }
}
@media (prefers-reduced-motion: reduce) { .sg-b { animation: none; } }
</style>
