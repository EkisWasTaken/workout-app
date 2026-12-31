<script setup lang="ts">
/**
 * A session being written, for planning a new one and for changing an old one.
 * The graph under the notes is the one the schedule shows, redrawn while you type.
 */
import { computed } from 'vue'
import { NIcon } from 'naive-ui'
import { BarbellOutline, BicycleOutline, FitnessOutline, WalkOutline } from '@vicons/ionicons5'
import SessionGraph from '@/components/SessionGraph.vue'
import { currentVdot } from '@/fitness'
import type { Workout } from '@/types'
import { sessionExercises } from '@/utils/gym'
import { gymGraph, sessionGraph } from '@/utils/sessionGraph'
import { TARGET_ZONES, zoneOptionFor } from '@/utils/targetZones'
import { paceMid, paceTable } from '@/utils/vdot'

const props = defineProps<{
	/** Notes a template will add on save: drawn, but not put in your notes box. */
	planNotes?: string | null
	/** An old session with a target written in words keeps its words. */
	freeTarget?: boolean
	/** Old entries can still be rest days. */
	rest?: boolean
	done?: boolean
}>()
const session = defineModel<Partial<Workout>>({ required: true })
const emit = defineEmits<{ sport: [type: string] }>()

const SPORTS = [
	{ type: 'Running', label: 'Run', icon: WalkOutline, color: 'var(--color-running-primary)' },
	{ type: 'Gym', label: 'Gym', icon: BarbellOutline, color: 'var(--color-gym-primary)' },
	{ type: 'Bike', label: 'Ride', icon: BicycleOutline, color: 'var(--color-bike-primary)' },
	{ type: 'Other', label: 'Other', icon: FitnessOutline, color: 'var(--color-other-primary)' },
]
const sports = computed(() => (props.rest ? [...SPORTS, { type: 'Rest', label: 'Rest', icon: FitnessOutline, color: 'var(--color-rest-primary)' }] : SPORTS))
const color = computed(() => sports.value.find(s => s.type === session.value.type)?.color ?? 'var(--color-other-primary)')
const distance = computed(() => session.value.type === 'Running' || session.value.type === 'Bike')
const hint = computed(() => zoneOptionFor(session.value.targetPace)?.hint ?? null)

const parts = computed(() => {
	const s = session.value
	const w = { ...s, id: 0, date: s.date ?? '', name: s.name ?? '', isCompleted: 0, distance: Number(s.distance) || undefined, duration: Number(s.duration) || undefined, notes: [props.planNotes, s.notes].filter(Boolean).join('\n') } as Workout
	if (s.type === 'Gym') return gymGraph(sessionExercises(w).list)
	const easy = currentVdot.value === null ? 360 : paceMid(paceTable(currentVdot.value).find(z => z.key === 'easy')!)
	return sessionGraph(w, { easy, work: easy * 0.75 })
})

function pick(type: string) {
	session.value.type = type
	emit('sport', type)
}
</script>

<template>
	<div class="form-container" :style="{ '--c': color, '--tag-color': color }">
		<div class="sports" role="group" aria-label="Sport">
			<button v-for="s in sports" :key="s.type" type="button" :aria-pressed="session.type === s.type" :style="{ '--s': s.color }" @click="pick(s.type)">
				<n-icon :component="s.icon" />{{ s.label }}
			</button>
		</div>

		<slot name="templates" />

		<div class="form-row name-row">
			<div class="form-group"><label for="sf-name">Name</label><input id="sf-name" v-model="session.name" type="text" :placeholder="session.type === 'Gym' ? 'Push day' : session.type === 'Bike' ? 'Easy ride' : 'Easy run'" /></div>
			<div class="form-group"><label for="sf-date">Date</label><input id="sf-date" v-model="session.date" type="date" /></div>
		</div>

		<div class="form-row">
			<div v-if="distance" class="form-group">
				<label for="sf-km">{{ done ? 'Distance done' : 'Distance' }}</label>
				<span class="num"><input id="sf-km" v-model="session.distance" type="number" inputmode="decimal" min="0" step="0.1" placeholder="0" /><i>km</i></span>
			</div>
			<div class="form-group">
				<label for="sf-min">{{ done ? 'Planned time' : 'Time' }}</label>
				<span class="num"><input id="sf-min" v-model="session.duration" type="number" inputmode="numeric" min="0" placeholder="0" /><i>min</i></span>
			</div>
		</div>

		<div class="form-group">
			<label for="sf-notes">Notes and plan</label>
			<textarea id="sf-notes" v-model="session.notes" placeholder="Warm-up 2 km, 5 x 1200 m with 90 s jog, cool-down 2 km" />
		</div>

		<div class="draw">
			<SessionGraph v-if="parts?.length" :key="`${session.type}-${parts.length}`" :parts="parts" :bare="session.type === 'Gym'" class="graph" />
			<p v-else>{{ distance ? 'Add a distance, or write the plan above, and the session is drawn here. Try “5 x 1200 m with 90 s jog”.' : session.type === 'Gym' ? 'Pick a template, or list the exercises above, and the session is drawn here.' : 'Give it a name and a time.' }}</p>
		</div>

		<div v-if="session.type === 'Gym'" class="form-group">
			<label for="sf-split">Split</label>
			<input id="sf-split" v-model="session.gymType" list="gym-splits" placeholder="Push, Pull, Legs" />
			<span class="field-hint">Groups your gym stats.</span>
		</div>

		<div v-if="session.type === 'Running'" class="form-group">
			<template v-if="freeTarget"><label for="sf-target">Target pace</label><input id="sf-target" v-model="session.targetPace" /></template>
			<template v-else>
				<span class="form-legend">Target pace</span>
				<div class="choices" role="group" aria-label="Target pace">
					<button v-for="z in TARGET_ZONES" :key="z.value" type="button" :aria-pressed="session.targetPace === z.value"
						@click="session.targetPace = session.targetPace === z.value ? undefined : z.value">{{ z.label }}</button>
				</div>
				<span class="field-hint">{{ hint ?? 'Optional. The pace itself is worked out from your fitness.' }}</span>
			</template>
		</div>

		<slot />
	</div>
</template>

<style scoped>
.sports { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 8px; }
.sports button { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; height: 78px; padding: 0; border: 0; border-radius: 18px; background: var(--surface-2); color: var(--text-secondary); font: 700 0.95rem var(--font-family); cursor: pointer; transition: background 0.18s, color 0.18s; }
.sports .n-icon { font-size: 1.6rem; color: var(--s); }
.sports button:hover { background: var(--surface-hover); }
.sports [aria-pressed='true'], .sports [aria-pressed='true'] .n-icon { background: var(--s); color: var(--background-color); }
/* Always this tall, so typing never moves the fields below it. */
.draw { display: flex; flex-direction: column; justify-content: center; min-height: 164px; }
.draw > * { width: 100%; }
.draw p { margin: 0; padding: 20px; box-sizing: border-box; border-radius: 18px; background: var(--surface-2); color: var(--text-secondary); font-size: 0.95rem; line-height: 1.5; text-align: center; text-wrap: balance; }
.graph { --h: 112px; }
.name-row { grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); }
@media (max-width: 420px) { .name-row { grid-template-columns: minmax(0, 1fr); } }
</style>
