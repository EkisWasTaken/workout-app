<script setup lang="ts">
/** The hard parts of an interval session at thumbnail size. Any other session has nothing worth drawing this small. */
import { computed } from 'vue'
import SessionGraph from '@/components/SessionGraph.vue'
import type { Workout } from '@/types'
import { intervalShape } from '@/utils/sessionGraph'

const props = defineProps<{ workout: Workout }>()
const parts = computed(() => intervalShape(props.workout))
</script>

<template>
	<SessionGraph v-if="parts" class="shape" :parts="parts" bare compact aria-hidden="true" />
</template>

<style scoped>
.shape { --h: 34px; --gap: 3px; --c: var(--tag-color); }
.shape :deep(.sg-b) { border-radius: 4px; }
</style>
