<script setup lang="ts">
/**
 * A displayed number that counts up the first time it scrolls into view, and
 * from its old value to the new one when it changes. Takes the string the page
 * already shows, so "5:12" stays mm:ss and "12.4" keeps its decimal. Screen
 * readers get only the final value, never the digits flickering past.
 */
import { ref } from 'vue'
import { useCountUp, useInView } from '@/components/charts/motion'

const props = defineProps<{ value: string | number }>()
const el = ref<HTMLElement>()
const shown = useCountUp(() => String(props.value), useInView(el))
</script>

<template>
	<span ref="el" class="count-up"><span aria-hidden="true">{{ shown }}</span><span class="count-up-sr">{{ value }}</span></span>
</template>

<style scoped>
/* Digits of one width, so the number doesn't shuffle sideways as it counts. */
.count-up { font-variant-numeric: tabular-nums; }
.count-up-sr {
	position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0;
	overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}
</style>
