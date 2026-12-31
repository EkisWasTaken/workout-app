<script setup lang="ts">
/** Gives a plot its real pixel size, so text and strokes never stretch, and its cue to animate in. */
import { ref } from 'vue'
import { useResizeObserver } from '@vueuse/core'
import { motionOK, useInView } from './motion'
import './plots.css'

defineProps<{ height?: number }>()
const plot = ref<HTMLElement>()
const inView = useInView(plot, 60)
const size = ref({ w: 0, h: 0 })
useResizeObserver(plot, ([e]) => { size.value = { w: Math.round(e.contentRect.width), h: Math.round(e.contentRect.height) } })
</script>

<template>
	<div ref="plot" class="plot" :class="{ play: inView && motionOK, wait: !inView }" :style="height ? { height: `${height}px` } : undefined">
		<slot v-if="size.w && size.h" :w="size.w" :h="size.h" />
	</div>
</template>
