<script setup lang="ts">
/**
 * One card on the board: a title, a headline and a plot drawn at its real pixel size,
 * so text and strokes never stretch. Opens to full width, gliding the cards
 * around it to their new places.
 */
import { nextTick, ref } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import type { RouteLocationRaw } from 'vue-router'
import { motionOK, useInView } from '@/components/charts/motion'
import '@/components/charts/plots.css'

defineProps<{
	title: string
	/** Columns of twelve. */
	span?: 4 | 8 | 12
	/** Where the title leads. */
	to?: RouteLocationRaw
}>()

const card = ref<HTMLElement>()
const plot = ref<HTMLElement>()
const inView = useInView(card, 60)
const size = ref({ w: 0, h: 0 })
useResizeObserver(plot, ([e]) => { size.value = { w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) } })

const open = ref(false)
async function toggle() {
	const cards = [...card.value!.parentElement!.children]
	const before = cards.map(c => c.getBoundingClientRect())
	open.value = !open.value
	await nextTick()
	if (motionOK.value) {
		cards.forEach((c, i) => {
			const a = before[i], b = c.getBoundingClientRect()
			if (a.left === b.left && a.top === b.top && a.width === b.width) return
			c.animate([{ transformOrigin: '0 0', transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})` }, { transformOrigin: '0 0', transform: 'none' }],
				{ duration: 520, easing: 'cubic-bezier(.25, 1, .3, 1)' })
		})
	}
	if (open.value) card.value!.scrollIntoView({ block: 'nearest', behavior: motionOK.value ? 'smooth' : 'auto' })
}
</script>

<template>
	<section ref="card" class="glass" :class="[`span-${span ?? 4}`, { open }]" @keydown.esc="open && toggle()">
		<h3>
			<router-link v-if="to" :to="to" :title="`Open ${title.toLowerCase()}`">{{ title }}</router-link>
			<template v-else>{{ title }}</template>
		</h3>
		<div v-if="$slots.head" class="head"><slot name="head" /></div>
		<div ref="plot" class="plot" :class="{ play: inView && motionOK, wait: !inView }">
			<slot v-if="size.w && size.h" :w="size.w" :h="size.h" />
		</div>
		<button type="button" class="expand" :aria-expanded="open" :aria-label="`${open ? 'Shrink' : 'Expand'} ${title}`" :title="open ? 'Make smaller' : 'Make bigger'" @click="toggle">
			<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9.5 2H14v4.5M14 2L9 7M6.5 14H2V9.5M2 14l5-5" /></svg>
		</button>
	</section>
</template>

<style scoped>
.glass { position: relative; grid-column: span 4; grid-row: span 2; display: flex; flex-direction: column; min-width: 0; padding: 18px 20px; overflow: hidden; border-radius: var(--radius); background: var(--surface-color); box-shadow: var(--shadow-card); border: 1px solid var(--card-edge); }
.span-8 { grid-column: span 8; }
.span-12, .glass.open { grid-column: 1 / -1; }
.glass.open { grid-row: span 3; }
h3 { margin: 0; padding-right: 36px; font-size: 1rem; font-weight: 600; color: var(--text-secondary) !important; }
h3 a::after { content: ''; display: inline-block; width: 7px; height: 7px; margin: 0 0 2px 8px; border: solid var(--primary-color); border-width: 2.5px 2.5px 0 0; transform: rotate(45deg); }
h3 a { position: relative; color: inherit; text-decoration: none; }
h3 a:hover { color: var(--text-color); text-decoration: underline; text-underline-offset: 3px; }
.head { position: relative; display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 2px 12px; }
.head :deep(.big) { font-size: 2.6rem; font-weight: 800; font-stretch: 112%; letter-spacing: -0.045em; line-height: 1.12; color: var(--text-color); }
.head :deep(.big small) { margin-left: 5px; font-size: 1.05rem; font-weight: 600; font-stretch: 100%; letter-spacing: 0; color: var(--text-secondary); }
.head :deep(.up) { font-weight: 700; font-size: 0.92rem; color: var(--success-color); }
.head :deep(.flat) { font-weight: 600; font-size: 0.92rem; color: var(--text-secondary); }
.plot { flex: 1; min-height: 0; margin-top: 12px; }
.expand { position: absolute; top: 11px; right: 11px; width: 36px; height: 36px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 50%; background: none; color: var(--text-secondary); cursor: pointer; transition: background 0.2s, transform 0.4s cubic-bezier(0.2, 1.25, 0.35, 1); }
.expand:hover { background: var(--surface-hover); color: var(--text-color); }
.expand svg { width: 16px; }
.open .expand { transform: rotate(180deg); }
@container (max-width: 860px) { .glass { grid-column: span 6; } .span-8, .span-12, .glass.open { grid-column: 1 / -1; } }
@container (max-width: 600px) { .glass { grid-column: 1 / -1; padding: 16px; } .expand { width: 44px; height: 44px; top: 6px; right: 6px; } }
</style>
