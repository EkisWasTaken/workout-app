<script setup lang="ts">
/** Every theme as a small window onto itself: its track, a card, a run, a gym session and a button. */
import { setTheme, theme, THEMES } from '@/theme'
</script>

<template>
	<div class="picker" role="group" aria-label="Theme">
		<!-- data-theme on the button gives it that theme's own tokens. -->
		<button v-for="t in THEMES" :key="t.value" type="button" class="swatch" :data-theme="t.value"
			:aria-pressed="theme === t.value" @click="setTheme(t.value, $event)">
			<span class="oval"><span class="mini"><i class="run" /><i class="gym" /><i class="act" /></span></span>
			<span class="name">{{ t.label }}</span>
		</button>
	</div>
</template>

<style scoped>
.picker { display: grid; grid-template-columns: repeat(auto-fill, minmax(124px, 1fr)); gap: 12px; width: 100%; }
.swatch { display: flex; flex-direction: column; height: 128px; padding: 0; overflow: hidden; border: 0; border-radius: 16px; background: var(--background-color); box-shadow: 0 0 0 1px var(--border-strong); cursor: pointer; transition: transform 0.2s; }
.swatch:hover { transform: translateY(-2px); }
.swatch[aria-pressed='true'] { box-shadow: 0 0 0 4px var(--primary-color); }
.swatch:focus-visible { outline: 3px solid var(--text-color); outline-offset: 5px; }
/* The track seen from above, cropped by the window. */
.oval { flex: 1; box-sizing: border-box; margin: 7px 7px 0; padding: 0 11px; border-radius: 40px 40px 0 0; background: linear-gradient(var(--track-line), var(--track-line)) 5px 0 / 1px 100% no-repeat, linear-gradient(var(--track-line), var(--track-line)) calc(100% - 5px) 0 / 1px 100% no-repeat, var(--track); }
.mini { display: grid; align-content: end; gap: 5px; height: 100%; box-sizing: border-box; padding: 0 9px 9px; border-radius: 28px 28px 0 0; background: var(--card-background-color); }
.mini i { height: 11px; border-radius: 4px; }
.run { width: 92%; background: var(--color-running-primary); }
.gym { width: 64%; background: var(--color-gym-primary); }
.act { width: 44%; border-radius: 9px !important; background: var(--primary-fill); }
.name { padding: 8px 6px 9px; color: var(--text-color); font: 750 0.88rem var(--font-family); font-stretch: 104%; }
</style>
