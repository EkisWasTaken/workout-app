<script setup lang="ts">
/** A session's graph at thumbnail size, for calendars and week lists. Draws nothing it can't read. */
import { computed } from 'vue'
import SessionGraph from '@/components/SessionGraph.vue'
import type { Workout } from '@/types'
import { sessionExercises } from '@/utils/gym'
import { gymGraph, sessionGraph } from '@/utils/sessionGraph'
import { getWorkoutType } from '@/utils/workouts'

const props = defineProps<{ workout: Workout }>()
const sport = computed(() => getWorkoutType(props.workout))
/** Paces only set how wide the blocks are, and at this size a typical one will do. A finished run keeps its shape. */
const parts = computed(() => sport.value === 'gym'
	? gymGraph(sessionExercises(props.workout).list)
	: sessionGraph({ ...props.workout, isCompleted: 0 }, { easy: 360, work: 260 }))
</script>

<template>
	<SessionGraph v-if="parts?.length" class="shape" :class="sport" :parts="parts" bare compact aria-hidden="true" />
</template>

<style scoped>
.shape { --h: 40px; --gap: 2px; --c: var(--tag-color); }
.shape :deep(.sg-b) { border-radius: 3px; min-width: 1px; }
.gym :deep(.sg-b) { max-width: 14px; }
/* Strides are too fine to show with the gaps between them. */
.shape :deep(.sg-finish .jog) { display: none; }
.shape :deep(.sg-finish .sg-bars) { gap: 1px; }
</style>
