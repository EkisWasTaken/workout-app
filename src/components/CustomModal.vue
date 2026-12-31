<script setup lang="ts">
/**
 * The app's one dialog: centred on a computer, a sheet from the bottom on a
 * phone that can be pulled down to close. While it is open the page behind it
 * can't be reached, and closing puts focus back where it was.
 */
import { nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'

const props = defineProps<{
	show: boolean
	title: string
	/** Paints the heading in this colour, for a dialog about one session. */
	accent?: string
}>()
const emit = defineEmits<{ 'update:show': [show: boolean] }>()
const close = () => emit('update:show', false)

const panel = ref<HTMLElement>()
let held = false
let from: HTMLElement | null = null
/** Teleported menus and date pickers live beside #app, so they stay usable. */
function hold(on: boolean) {
	if (held === on) return
	held = on
	const app = document.getElementById('app')
	if (app) {
		const n = Number(app.dataset.dialogs || 0) + (on ? 1 : -1)
		app.dataset.dialogs = String(n)
		app.toggleAttribute('inert', n > 0)
	}
	;(on ? window.addEventListener : window.removeEventListener)('keydown', onKey as EventListener)
}
function onKey(e: KeyboardEvent) { if (e.key === 'Escape' && !e.defaultPrevented) close() }

watch(() => props.show, async open => {
	if (open) from = document.activeElement as HTMLElement | null
	hold(open)
	await nextTick()
	if (open) panel.value?.focus({ preventScroll: true })
	else from?.focus?.({ preventScroll: true })
}, { immediate: true })
onActivated(() => hold(props.show))
onDeactivated(() => hold(false))
onBeforeUnmount(() => hold(false))

// ─── pulling the sheet down ───────────────────────────────────────────────────
const pulled = ref(0)
let start: number | null = null
function grab(e: PointerEvent) {
	if (e.pointerType === 'mouse' || (e.target as Element).closest('button, a, input')) return
	start = e.clientY
	;(e.currentTarget as Element).setPointerCapture(e.pointerId)
}
function pull(e: PointerEvent) { if (start !== null) pulled.value = Math.max(0, e.clientY - start) }
function release() {
	if (pulled.value > 110) close()
	start = null
	pulled.value = 0
}
</script>

<template>
	<Teleport to="body">
		<Transition name="dlg">
			<div v-if="show" class="dlg" @pointerdown.self="close">
				<div ref="panel" class="dlg-panel" :class="{ accent }" role="dialog" aria-modal="true" :aria-label="title" tabindex="-1"
					:style="{ '--accent': accent, transform: pulled ? `translateY(${pulled}px)` : undefined, transition: pulled ? 'none' : undefined }">
					<header class="dlg-head" @pointerdown="grab" @pointermove="pull" @pointerup="release" @pointercancel="release">
						<h2>{{ title }}</h2>
						<button type="button" class="dlg-x" aria-label="Close" @click="close">
							<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
						</button>
						<slot name="head" />
					</header>
					<div class="dlg-body"><slot /></div>
				</div>
			</div>
		</Transition>
	</Teleport>
</template>

<style scoped>
.dlg { position: fixed; inset: 0; z-index: var(--z-modal); display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(4, 8, 20, 0.66); }
.dlg-panel { --x: 26px; --y: 24px; display: flex; flex-direction: column; width: 100%; max-width: 600px; max-height: min(90dvh, 920px); overflow: hidden; border-radius: 28px; background: var(--surface-elevated); color: var(--text-color); box-shadow: 0 30px 80px rgba(0, 0, 0, 0.45); outline: none; transition: transform 0.25s; }
.dlg-head { position: relative; flex-shrink: 0; padding: 24px 76px 0 var(--x); }
.dlg-head h2 { margin: 0; font-size: clamp(1.55rem, 4vw, 1.95rem); font-weight: 800; font-stretch: 112%; letter-spacing: -0.04em; line-height: 1.12; overflow-wrap: anywhere; }
.dlg-x { position: absolute; top: 18px; right: 18px; width: 44px; height: 44px; display: grid; place-items: center; padding: 0; border: 0; border-radius: 50%; background: var(--surface-2); color: inherit; cursor: pointer; transition: background 0.15s; }
.dlg-x:hover { background: var(--surface-hover); }
.dlg-x svg { width: 15px; }
.dlg-body { flex: 1; min-height: 0; padding: 20px var(--x) var(--y); overflow-y: auto; overscroll-behavior: contain; }

/* A session's dialog wears its sport, with the ground's own colour as ink. */
.accent .dlg-head { padding-bottom: 20px; background: var(--accent); color: var(--background-color); }
.accent h2 { color: inherit; }
.accent .dlg-x { background: color-mix(in srgb, var(--background-color) 16%, transparent); }
.accent .dlg-x:hover { background: color-mix(in srgb, var(--background-color) 28%, transparent); }

.dlg-enter-active { transition: opacity 0.2s; }
.dlg-leave-active { transition: opacity 0.16s; }
.dlg-enter-active .dlg-panel { transition: transform 0.38s cubic-bezier(0.2, 1, 0.3, 1); }
.dlg-enter-from, .dlg-leave-to { opacity: 0; }
.dlg-enter-from .dlg-panel { transform: translateY(34px) scale(0.98); }

@media (max-width: 640px) {
	.dlg { align-items: flex-end; padding: 0; }
	.dlg-panel { --x: 18px; max-height: 93dvh; border-radius: 26px 26px 0 0; }
	.dlg-head { padding-top: 28px; touch-action: none; }
	.dlg-head::before { content: ''; position: absolute; top: 9px; left: 50%; width: 42px; height: 5px; margin-left: -21px; border-radius: 3px; background: currentColor; opacity: 0.35; }
	.dlg-body { padding-bottom: calc(var(--y) + env(safe-area-inset-bottom, 0px)); }
	.dlg-enter-from .dlg-panel, .dlg-leave-to .dlg-panel { transform: translateY(100%); }
	.dlg-leave-active .dlg-panel { transition: transform 0.2s ease-in; }
}
</style>
