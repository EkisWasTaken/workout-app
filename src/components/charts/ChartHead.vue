<script setup lang="ts">
/** A graph's headline: the number, what it is, and on the right how it is moving. */
defineProps<{
	value: string
	unit?: string
	note: string
	/** How it is moving, said in words. */
	trend?: string | null
	tone?: 'good' | 'warn' | ''
}>()
</script>

<template>
	<div class="ch">
		<div class="ch-main" aria-live="polite">
			<p class="ch-value">{{ value }}<small v-if="unit">{{ unit }}</small></p>
			<p class="ch-note">{{ note }}</p>
		</div>
		<div class="ch-side">
			<p v-if="trend" class="ch-trend" :class="tone">{{ trend }}</p>
			<slot />
		</div>
	</div>
</template>

<style scoped>
.ch { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px 20px; margin-bottom: 16px; }
.ch p { margin: 0; }
.ch-main { min-width: 0; }
.ch-value { font-size: clamp(2.3rem, 5vw, 3.2rem); font-weight: 800; font-stretch: 112%; letter-spacing: -0.045em; line-height: 1; font-variant-numeric: tabular-nums; color: var(--text-color); }
.ch-value small { margin-left: 0.18em; font-size: 0.4em; font-weight: 650; font-stretch: 100%; letter-spacing: -0.01em; color: var(--text-secondary); }
.ch-note { margin-top: 7px !important; min-height: 2.8em; font-size: 0.92rem; line-height: 1.4; color: var(--text-secondary); }
.ch-side { display: flex; flex-direction: column; align-items: flex-end; gap: 10px; flex-shrink: 0; max-width: 46%; }
.ch-trend { font-size: 0.95rem; font-weight: 700; line-height: 1.3; text-align: right; color: var(--text-secondary); }
.ch-trend.good { color: var(--success-color); }
.ch-trend.warn { color: var(--warning-color); }
</style>
