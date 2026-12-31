<script setup lang="ts">
/**
 * The app's one tooltip. Write a plain `title` (or `data-t` on a mark in a
 * graph) anywhere and this shows it, styled and at once, in place of the
 * browser's own slow one.
 */
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { formatTip, type Tip } from '@/utils/tip'

const WAIT = 90
const tip = ref<Tip | null>(null)
const box = ref<HTMLElement>()
const pos = ref({ x: 0, y: 0 })

let el: Element | null = null
let timer = 0
/** Puts the browser's own title back once the pointer has left. */
let restore: (() => void) | null = null

/** The words, taken off the element so the browser has nothing to show. */
function take(target: Element): string | null {
	if (target.hasAttribute('data-t')) return target.getAttribute('data-t')
	const own = target.getAttribute('title')
	if (own !== null) {
		// Without its title an icon button would lose its name for a screen reader.
		const named = target.hasAttribute('aria-label') || !!target.textContent?.trim()
		if (!named) target.setAttribute('aria-label', own)
		target.removeAttribute('title')
		restore = () => {
			// Vue may have written a new one in the meantime.
			if (!target.hasAttribute('title')) target.setAttribute('title', own)
			if (!named) target.removeAttribute('aria-label')
		}
		return own
	}
	const svg = target.querySelector(':scope > title')
	const text = svg?.textContent ?? null
	if (svg && text) {
		svg.textContent = ''
		restore = () => { if (!svg.textContent) svg.textContent = text }
	}
	return text
}

function hide() {
	clearTimeout(timer)
	restore?.()
	restore = null
	el = null
	tip.value = null
}

const find = (t: EventTarget | null) => (t instanceof Element ? t.closest('[data-t], [title], svg :has(> title)') : null)

function show(target: Element, x: number, y: number, wait = WAIT) {
	const quick = tip.value !== null
	hide()
	el = target
	const text = take(target)?.trim()
	if (!text || text === target.textContent?.trim()) return
	timer = window.setTimeout(async () => {
		if (!target.isConnected) return hide()
		tip.value = formatTip(text)
		await nextTick()
		const r = target.getBoundingClientRect(), b = box.value?.getBoundingClientRect()
		if (!b) return
		// Over the middle of small things, over the pointer on wide ones.
		const cx = r.width > 220 ? x : r.left + r.width / 2, top = r.height > 160 ? y - 12 : r.top
		pos.value = {
			x: Math.round(Math.max(8, Math.min(innerWidth - b.width - 8, cx - b.width / 2))),
			y: Math.round(top - b.height - 9 >= 8 ? top - b.height - 9 : (r.height > 160 ? y + 20 : r.bottom + 9)),
		}
	}, quick ? 0 : wait)
}

function over(e: PointerEvent) {
	const t = find(e.target)
	if (t === el) return
	// A finger has no hover: only the graphs' own marks explain themselves on a tap.
	if (!t || (e.pointerType === 'touch' && !t.hasAttribute('data-t'))) return hide()
	show(t, e.clientX, e.clientY)
}
function focus(e: FocusEvent) {
	const t = find(e.target)
	if (!t || t !== e.target || !t.matches(':focus-visible')) return
	const r = t.getBoundingClientRect()
	show(t, r.left + r.width / 2, r.top)
}
const key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide() }
const out = (e: PointerEvent) => { if (!e.relatedTarget) hide() }

const on: [string, (e: any) => void][] = [['pointerover', over], ['pointerout', out], ['pointerdown', hide], ['focusin', focus], ['focusout', hide], ['scroll', hide], ['keydown', key]]
onMounted(() => on.forEach(([n, f]) => document.addEventListener(n, f, { capture: true, passive: true })))
onBeforeUnmount(() => { hide(); on.forEach(([n, f]) => document.removeEventListener(n, f, { capture: true })) })
</script>

<template>
	<Teleport to="body">
		<div v-if="tip" ref="box" class="tip" role="tooltip" :style="{ transform: `translate(${pos.x}px, ${pos.y}px)`, visibility: pos.y ? 'visible' : 'hidden' }">
			<strong v-if="tip.head">{{ tip.head }}</strong>
			<span v-for="(l, i) in tip.lines" :key="i">{{ l }}</span>
		</div>
	</Teleport>
</template>

<style scoped>
.tip { position: fixed; z-index: 1300; left: 0; top: 0; display: grid; gap: 2px; width: max-content; max-width: min(300px, calc(100vw - 16px)); box-sizing: border-box; padding: 8px 13px; pointer-events: none; border-radius: 12px; background: var(--text-color); color: var(--background-color); box-shadow: var(--shadow-pop); font: 600 0.88rem/1.4 var(--font-family); animation: tip 0.12s ease-out; }
.tip strong { font-weight: 800; font-size: 0.94rem; }
@keyframes tip { from { opacity: 0; } }
</style>
