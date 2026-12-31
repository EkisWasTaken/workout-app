<script setup lang="ts">
/**
 * What is behind the page: the 3D track once it has loaded, the flat lanes where
 * it can't run. Three.js is a file of its own, fetched after the page is up.
 */
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useWindowSize } from '@vueuse/core'
import { motionOK } from '@/components/charts/motion'
import { theme, themeBase } from '@/theme'
import { cssColor } from '@/utils/workouts'
import TrackLanes from './TrackLanes.vue'
import type { createTrackScene, TrackView } from './trackScene'

const props = withDefaults(defineProps<{
	/** One colour token per day from Monday ("--color-running-primary"), or null for a day with nothing done. */
	days?: (string | null)[]
	view?: TrackView
	/** Width of the page's column: the infield is made as wide. */
	column?: number
}>(), { days: () => [], view: () => ({ yaw: 0, pitch: 0.9, zoom: 1, along: -1 }), column: 1200 })

const canvas = ref<HTMLCanvasElement>()
const scene = shallowRef<ReturnType<typeof createTrackScene>>()
const failed = ref(false)
const flat = ref<InstanceType<typeof TrackLanes>>()
const { width, height } = useWindowSize()

const paint = () => scene.value?.colors({
	ground: cssColor('--background-color', '#071029'), infield: cssColor('--infield', '#0b1838'),
	track: cssColor('--track', '#17348c'), line: cssColor('--track-line', '#ffffff'),
	dark: themeBase.value === 'dark', days: props.days.map(d => d && cssColor(d, '#94a3b8')),
})
const resize = () => scene.value?.size(width.value, height.value, props.column)

/** Laps asked for while the scene is still loading. */
let waiting: [number, number, string, number][] = []
function lap(lane: number, secs: number, token: string, delay = 0) {
	if (failed.value) flat.value?.lap(lane, secs, `var(${token})`, delay)
	else if (scene.value) scene.value.lap(lane, secs, cssColor(token, '#ffffff'), delay)
	else waiting.push([lane, secs, token, delay])
}
defineExpose({ lap })

let gone = false
const lost = (e: Event) => { e.preventDefault(); scene.value?.dispose(); scene.value = undefined; failed.value = true }
onMounted(async () => {
	try {
		const { createTrackScene } = await import('./trackScene')
		// The letters on the lanes are drawn once, so their font has to be there.
		await Promise.race([document.fonts?.load('900 104px Archivo'), new Promise(done => setTimeout(done, 1500))])
		if (gone || !canvas.value) return
		const s = createTrackScene(canvas.value)
		canvas.value.addEventListener('webglcontextlost', lost)
		scene.value = s
		s.motion(motionOK.value)
		paint()
		resize()
		s.view(props.view)
		waiting.forEach(l => lap(...l))
	} catch {
		// No WebGL, or offline before the file was ever fetched.
		failed.value = true
	}
	waiting = []
})
onBeforeUnmount(() => {
	gone = true
	canvas.value?.removeEventListener('webglcontextlost', lost)
	scene.value?.dispose()
})

watch([width, height, () => props.column], resize)
watch([theme, () => props.days], paint)
watch(() => props.view, v => scene.value?.view(v))
watch(motionOK, on => scene.value?.motion(on))
</script>

<template>
	<div class="backdrop" aria-hidden="true">
		<TrackLanes v-if="failed" ref="flat" :days="days.map(d => d && `var(${d})`)" />
		<canvas v-else ref="canvas" :class="{ ready: scene }" />
	</div>
</template>

<style scoped>
.backdrop { position: absolute; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
canvas { display: block; width: 100%; height: 100%; opacity: 0; transition: opacity 0.7s; }
canvas.ready { opacity: 1; }
/* Titles and the header stand on the page itself: the track fades out behind them. */
.backdrop::after { content: ''; position: absolute; inset: 0; background: linear-gradient(to bottom, color-mix(in srgb, var(--background-color) 78%, transparent), color-mix(in srgb, var(--background-color) 30%, transparent) 190px, transparent 300px, transparent calc(100% - 150px), color-mix(in srgb, var(--background-color) 82%, transparent)); }
</style>
