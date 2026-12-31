<script setup lang="ts">
/** The board the cards sit on, with the one tooltip they share. */
import { ref } from 'vue'

const tip = ref<{ text: string; x: number; y: number } | null>(null)

/** Any mark with a data-t explains itself, by mouse or by tap. */
function onOver(e: PointerEvent) {
	const text = (e.target as Element).closest?.('[data-t]')?.getAttribute('data-t')
	tip.value = text ? { text, x: Math.min(innerWidth - 90, Math.max(90, e.clientX)), y: Math.max(50, e.clientY) } : null
}
</script>

<template>
	<div class="glass-board" @pointerover="onOver" @pointerleave="tip = null">
		<div class="glass-grid"><slot /></div>
		<Teleport to="body">
			<div v-if="tip" class="glass-tip" :style="{ transform: `translate(${tip.x}px, ${tip.y - 46}px) translateX(-50%)` }">{{ tip.text }}</div>
		</Teleport>
	</div>
</template>

<style>
/* Sized by the board, not the window. */
.glass-board { container-type: inline-size; margin-bottom: 16px; }
.glass-grid { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); grid-auto-rows: 146px; grid-auto-flow: dense; gap: 16px; }
.glass-tip { position: fixed; z-index: 1300; left: 0; top: 0; max-width: 220px; pointer-events: none; padding: 7px 13px; border-radius: 12px; background: var(--surface-elevated); border: 1px solid var(--border-color); box-shadow: var(--shadow-pop); color: var(--text-color); font-size: 0.86rem; font-weight: 700; text-align: center; }
</style>
