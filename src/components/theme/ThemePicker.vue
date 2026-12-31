<script setup lang="ts">
/** Every theme as a small window onto itself. Picking one applies it at once. */
import TrackLanes from './TrackLanes.vue'
import { setTheme, theme, THEMES } from '@/theme'

const week = ['var(--color-gym-primary)', 'var(--color-running-primary)', null, 'var(--color-running-primary)', null, null, null]
</script>

<template>
	<div class="picker" role="group" aria-label="Theme">
		<!-- data-theme on the button gives it that theme's own tokens. -->
		<button v-for="t in THEMES" :key="t.value" type="button" class="swatch" :data-theme="t.value"
			:aria-pressed="theme === t.value" @click="setTheme(t.value, $event)">
			<TrackLanes class="mini" :days="week" />
			<span class="name">{{ t.label }}</span>
		</button>
	</div>
</template>

<style scoped>
.picker { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 10px; width: 100%; }
.swatch { position: relative; height: 92px; padding: 0; overflow: hidden; border: 0; border-radius: 16px; background: var(--background-color); box-shadow: 0 0 0 1px var(--border-strong); cursor: pointer; }
.swatch[aria-pressed='true'] { box-shadow: 0 0 0 3px var(--primary-color); }
.swatch:focus-visible { outline: 3px solid var(--text-color); outline-offset: 3px; }
.mini { --r0: 26px; --st: 7px; --x: 72%; --y: -6px; --w: 2px; height: 100%; }
.name { position: absolute; left: 11px; bottom: 9px; color: var(--text-color); font: 700 0.86rem var(--font-family); font-stretch: 106%; }
</style>
