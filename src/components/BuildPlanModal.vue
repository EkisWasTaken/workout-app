<script setup lang="ts">
/**
 * Generate a training plan and write it onto the schedule.
 *
 * The preview is the point. Nothing is saved until you have seen every week it
 * intends to create, because a generator that silently writes sixty sessions
 * into your calendar is a generator you stop trusting the first time it gets
 * one wrong.
 */
import { computed, ref, watch } from 'vue'
import { useMessage } from 'naive-ui'
import { addDays, format, parseISO, startOfWeek } from 'date-fns'
import CustomModal from './CustomModal.vue'
import NumField from './NumField.vue'
import PlanWeeks from './charts/PlanWeeks.vue'
import { db } from '@/db'
import {
	buildPlan, placeGymSessions, planProblems, planSessions, PHASE_LABELS, WEEKDAYS, dayOfWeek,
	type PlanInput,
} from '@/utils/planBuilder'
import { buildWorkoutFromTemplate } from '@/utils/templateSession'
import type { EnergySession } from '@/utils/energy'
import type { AddWorkoutPayload, RaceGoal, Workout, WorkoutTemplate } from '@/types'

const props = defineProps<{
	show: boolean
	races: RaceGoal[]
	existing: Workout[]
	/** Average weekly kilometres recently, to prefill "where you are now". */
	recentWeeklyKm: number
	/** Weekdays the athlete usually lifts on, prefilled from their own history. */
	gymDays: number[]
	/** The gym templates available to rotate through. */
	templates: WorkoutTemplate[]
}>()

const emit = defineEmits<{
	(e: 'update:show', v: boolean): void
	(e: 'created'): void
	/** Hand the previewed sessions to the fuel planner, saved or not. */
	(e: 'fuel', sessions: EnergySession[]): void
}>()

const message = useMessage()
const saving = ref(false)
const week = ref(1)

// ─── form ─────────────────────────────────────────────────────────────────────

const raceId = ref<number | null>(null)
const startDate = ref(format(new Date(), 'yyyy-MM-dd'))
const runsPerWeek = ref(4)
const startKm = ref<number | null>(30)
const peakKm = ref<number | null>(45)
const longRunDay = ref(6)
const easyOnlyDays = ref<number[]>([])

// ─── gym half of the schedule ────────────────────────────────────────────────
/**
 * The running plan has never written a gym session — lifting days are the
 * athlete's own and it only keeps hard running off them. That is right for a
 * *running plan*, but building a whole schedule then means adding three
 * sessions a week by hand for sixteen weeks. So the same dialog can deal your
 * own gym templates across the plan's weeks, in rotation.
 */
const includeGym = ref(false)
const gymDays = ref<number[]>([])
const gymRotation = ref<number[]>([])

const gymTemplates = computed(() => props.templates.filter(t => (t.kind ?? 'gym') === 'gym'))
/** The chosen templates, in the order they will be cycled through. */
const rotationTemplates = computed(() =>
	gymRotation.value
		.map(id => gymTemplates.value.find(t => t.id === id))
		.filter((t): t is WorkoutTemplate => !!t))

/** Only races ahead of us can be trained for. */
const raceOptions = computed(() =>
	props.races
		.filter(r => r.date >= format(new Date(), 'yyyy-MM-dd') && r.distance_km)
		.sort((a, b) => a.date.localeCompare(b.date))
		.map(r => ({
			label: `${r.name}, ${r.distance_km} km on ${format(parseISO(r.date), 'd MMMM yyyy')}`,
			value: r.id,
		})))

const race = computed(() => props.races.find(r => r.id === raceId.value) ?? null)

/**
 * Long runs go on the race's own weekday when that's a weekend — rehearsing the
 * day as well as the distance. Midweek races are rare and nobody wants a 25 km
 * Tuesday, so those fall back to Saturday.
 */
function defaultLongRunDay(r: RaceGoal | null): number {
	if (!r) return 6
	const d = dayOfWeek(r.date)
	return d === 0 || d === 6 ? d : 6
}

/** Re-prefill whenever the dialog opens, from the athlete's actual history. */
watch(() => props.show, open => {
	if (!open) return
	week.value = 1
	raceId.value = raceOptions.value[0]?.value ?? null
	startDate.value = format(new Date(), 'yyyy-MM-dd')
	easyOnlyDays.value = [...props.gymDays]
	gymDays.value = [...props.gymDays]
	// Default to the whole library in its own order, which for a Push/Pull/Legs
	// split is already the order you would want to run it in.
	gymRotation.value = gymTemplates.value.map(t => t.id)
	includeGym.value = false
	const base = Math.round(props.recentWeeklyKm)
	if (base > 0) {
		startKm.value = base
		peakKm.value = Math.round(base * 1.5)
	}
	longRunDay.value = defaultLongRunDay(race.value)
})

watch(raceId, () => { longRunDay.value = defaultLongRunDay(race.value) })

const input = computed<PlanInput | null>(() => {
	const r = race.value
	if (!r || !r.distance_km || !startDate.value) return null
	return {
		startDate: startDate.value,
		raceDate: r.date,
		raceName: r.name,
		distanceM: r.distance_km * 1000,
		runsPerWeek: runsPerWeek.value,
		startKm: startKm.value ?? 0,
		peakKm: peakKm.value ?? 0,
		longRunDay: longRunDay.value,
		easyOnlyDays: easyOnlyDays.value,
	}
})

const problems = computed(() => (input.value ? planProblems(input.value) : []))
const plan = computed(() => (input.value ? buildPlan(input.value) : null))
const sessions = computed(() => (plan.value ? planSessions(plan.value) : []))

/**
 * Sessions already on the calendar inside the plan's window. Generating on top
 * of an existing plan is the most likely way to end up with a doubled schedule,
 * so it gets said out loud before anything is written.
 */
const clashes = computed(() => {
	if (!plan.value || !input.value) return 0
	const from = format(startOfWeek(parseISO(input.value.startDate), { weekStartsOn: 1 }), 'yyyy-MM-dd')
	return props.existing.filter(w => w.date >= from && w.date <= plan.value!.raceDate).length
})

/**
 * Gym sessions this plan would add, as dates paired with a template.
 *
 * Only the long run's day is kept clear. Lifting on a day you also run is
 * normal — it is what the "keep hard running off these days" setting above
 * exists to accommodate — so skipping every day with a run in it, as this first
 * did, left almost nothing scheduled: on a four-run week with three lift days,
 * two of the three collided and were dropped. A 25 km long run plus a legs day
 * is the one pairing that genuinely doesn't work.
 */
const gymPlacements = computed(() => {
	if (!includeGym.value || !plan.value || !rotationTemplates.value.length) return []
	const longRunDates = sessions.value.filter(x => x.kind === 'long' || x.kind === 'race').map(x => x.date)
	return placeGymSessions(plan.value, gymDays.value, rotationTemplates.value.length, longRunDates)
		.map(p => ({ date: p.date, template: rotationTemplates.value[p.slot] }))
})

/** Everything in one week, runs and gym interleaved by date, for the preview. */
function weekPreview(week: { startDate: string; sessions: typeof sessions.value }) {
	const end = format(addDays(parseISO(week.startDate), 6), 'yyyy-MM-dd')
	const rows = [
		...week.sessions.map(s => ({
			date: s.date, name: s.name, tag: s.zone, meta: `${s.distanceKm} km`, gym: false,
		})),
		...gymPlacements.value
			.filter(g => g.date >= week.startDate && g.date <= end)
			.map(g => ({
				date: g.date,
				name: g.template.name,
				tag: 'Gym',
				meta: g.template.duration ? `${g.template.duration} min` : '',
				gym: true,
			})),
	]
	return rows.sort((a, b) => a.date.localeCompare(b.date) || Number(a.gym) - Number(b.gym))
}

const totalToAdd = computed(() => sessions.value.length + gymPlacements.value.length)

/**
 * The same plan, priced for the fuel planner.
 *
 * Volume is the decision this dialog exists to make, and it's also the thing
 * that decides how much you have to eat — a jump from 40 to 60 km a week is
 * another 1,300 kcal to find every week. Better to see that while the plan is
 * still a preview than to discover it in month two.
 */
const energySessions = computed<EnergySession[]>(() => [
	...sessions.value.map(s => ({ date: s.date, sport: 'running' as const, km: s.distanceKm })),
	...gymPlacements.value.map(g => ({
		date: g.date, sport: 'gym' as const, durationMin: g.template.duration ?? null,
	})),
])

/** Days and templates are tapped on and off; templates keep the order they were tapped in. */
const toggled = (list: number[], v: number) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v])

const RUN = 'var(--color-running-primary)'
const columns = computed(() => (plan.value?.weeks ?? []).map((w, i, all) => {
	const month = (x: typeof w) => format(addDays(parseISO(x.startDate), 6), 'MMM')
	return {
		id: w.index, label: `Week ${w.index}, ${PHASE_LABELS[w.phase]}`, value: `${w.targetKm} km`, tick: !i || month(w) !== month(all[i - 1]) ? month(w) : '',
		blocks: [...w.sessions].sort((a, b) => (b.distanceKm ?? 0) - (a.distanceKm ?? 0)).map((s, k) => ({ size: s.distanceKm ?? 0, color: k ? `color-mix(in srgb, ${RUN} 68%, var(--graph-soft))` : RUN })),
	}
}))
const picked = computed(() => plan.value?.weeks.find(w => w.index === week.value) ?? plan.value?.weeks[0] ?? null)

const weekLabel = (startDate: string) =>
	`${format(parseISO(startDate), 'd MMM')} to ${format(addDays(parseISO(startDate), 6), 'd MMM')}`

const dayLabel = (date: string) => format(parseISO(date), 'EEE d')

// ─── saving ───────────────────────────────────────────────────────────────────

/**
 * Write the plan.
 *
 * One insert for the lot. This used to be a `for` loop of individual inserts —
 * sixty-odd round trips for a normal plan, slow enough to sit and watch, and
 * not atomic: a connection dropping in the middle left half a plan on the
 * calendar and an error message asking you to go and clean it up by hand. Now
 * it either all lands or none of it does.
 */
async function create() {
	if (!plan.value || saving.value) return
	saving.value = true
	try {
		const rows: AddWorkoutPayload[] = sessions.value.map(s => ({
			date: s.date,
			name: s.name,
			type: s.type,
			// The zone, not a pace: the number is derived from fitness at render time.
			targetPace: s.zone,
			distance: s.distanceKm,
			notes: s.notes ?? '',
			isCompleted: 0,
		}))

		// Gym rows go through the same builder the Templates page uses, so a
		// scheduled push day carries its exercise list exactly as it would if
		// you had added it yourself.
		for (const g of gymPlacements.value) {
			rows.push(await buildWorkoutFromTemplate(g.template, g.date))
		}
		rows.sort((a, b) => a.date.localeCompare(b.date))

		await db.addWorkouts(rows)
		message.success(`Plan created — ${rows.length} sessions added.`)
		emit('created')
		emit('update:show', false)
	} catch (e) {
		console.error('Plan creation failed', e)
		message.error("Couldn't create the plan. Nothing was added — check your connection and try again.")
	} finally {
		saving.value = false
	}
}
</script>

<template>
	<CustomModal :show="show" title="Build a training plan" @update:show="emit('update:show', $event)">
		<template v-if="!raceOptions.length">
			<p class="bp-note">A plan needs a race to aim at, with a date and a distance.</p>
			<div class="modal-actions"><router-link to="/goals?focus=races" class="action-button primary" @click="emit('update:show', false)">Add a race</router-link></div>
		</template>

		<div v-else class="form-container">
			<label class="form-group"><span class="form-legend">Race</span>
				<select v-model="raceId"><option v-for="r in raceOptions" :key="r.value" :value="r.value">{{ r.label }}</option></select>
			</label>
			<div class="form-row">
				<NumField v-model="startKm" label="Weekly distance now" unit="km" :min="5" :max="250" />
				<NumField v-model="peakKm" label="At its biggest" unit="km" :min="5" :max="250" />
			</div>
			<fieldset class="form-group"><legend class="form-legend bp-legend">Runs a week</legend>
				<div class="choices days"><button v-for="n in [2, 3, 4, 5, 6, 7]" :key="n" type="button" :aria-pressed="runsPerWeek === n" @click="runsPerWeek = n">{{ n }}</button></div>
			</fieldset>
			<fieldset class="form-group"><legend class="form-legend bp-legend">Long run on</legend>
				<div class="choices days"><button v-for="d in WEEKDAYS" :key="d.value" type="button" :aria-pressed="longRunDay === d.value" :aria-label="d.label" @click="longRunDay = d.value">{{ d.label.slice(0, 3) }}</button></div>
			</fieldset>
			<fieldset class="form-group"><legend class="form-legend bp-legend">No hard running on</legend>
				<div class="choices days"><button v-for="d in WEEKDAYS" :key="d.value" type="button" :aria-pressed="easyOnlyDays.includes(d.value)" :aria-label="d.label" @click="easyOnlyDays = toggled(easyOnlyDays, d.value)">{{ d.label.slice(0, 3) }}</button></div>
				<span class="field-hint">Filled in from the days you usually lift. Easy runs still go here.</span>
			</fieldset>
			<label class="form-group"><span class="form-legend">Start from</span><input v-model="startDate" type="date" /></label>

			<label v-if="gymTemplates.length" class="bp-toggle"><input v-model="includeGym" type="checkbox" />Add my gym sessions too</label>
			<template v-if="gymTemplates.length && includeGym">
				<fieldset class="form-group"><legend class="form-legend bp-legend">Lift on</legend>
					<div class="choices days"><button v-for="d in WEEKDAYS" :key="d.value" type="button" :aria-pressed="gymDays.includes(d.value)" :aria-label="d.label" @click="gymDays = toggled(gymDays, d.value)">{{ d.label.slice(0, 3) }}</button></div>
				</fieldset>
				<fieldset class="form-group"><legend class="form-legend bp-legend">In this order</legend>
					<div class="choices">
						<button v-for="t in gymTemplates" :key="t.id" type="button" :aria-pressed="gymRotation.includes(t.id)" @click="gymRotation = toggled(gymRotation, t.id)">
							<template v-if="gymRotation.includes(t.id)">{{ gymRotation.indexOf(t.id) + 1 }}. </template>{{ t.name }}
						</button>
					</div>
					<span class="field-hint">They carry on across weeks, so three sessions still come round properly on two lifting days. Long run days stay clear.</span>
				</fieldset>
			</template>

			<p v-for="p in problems" :key="p.field" class="bp-problem">{{ p.message }}</p>

			<section v-if="plan && picked" class="bp-plan">
				<h3>{{ plan.weeks.length }} weeks, {{ plan.totalKm }} km</h3>
				<PlanWeeks v-model="week" :weeks="columns" />
				<div class="bp-week">
					<p><strong>Week {{ picked.index }}</strong> {{ weekLabel(picked.startDate) }}, {{ picked.deload ? 'easier on purpose' : `${PHASE_LABELS[picked.phase].toLowerCase()} phase` }}</p>
					<ul>
						<li v-for="(s, i) in weekPreview(picked)" :key="s.date + s.name + i" :class="{ gym: s.gym }">
							<span>{{ dayLabel(s.date) }}</span><strong>{{ s.name }}<small v-if="!s.gym">{{ s.tag }}</small></strong><b>{{ s.meta }}</b>
						</li>
					</ul>
				</div>
				<p class="bp-note">Sessions are saved with a zone, not a pace. The numbers come from your fitness on the day you look, so the plan gets faster as you do.</p>
				<p v-if="clashes" class="bp-problem warn">
					{{ clashes }} session{{ clashes === 1 ? ' is' : 's are' }} already planned in these weeks. This adds to them. Clear the old plan first if you don't want both.
				</p>
			</section>

			<div class="modal-actions">
				<button v-if="plan" class="action-button" :disabled="saving" title="Daily calories and macros for this plan" @click="emit('fuel', energySessions)">Fuel this plan</button>
				<button class="action-button primary" :disabled="!plan || saving" @click="create">{{ saving ? 'Adding' : `Add ${totalToAdd} sessions` }}</button>
			</div>
		</div>
	</CustomModal>
</template>

<style scoped>
.bp-legend { margin-bottom: 7px; }
.days { flex-wrap: nowrap; }
.days button { flex: 1; min-width: 0; padding: 0; }
.bp-toggle { display: flex; align-items: center; gap: 12px; min-height: 44px; font-weight: 650; cursor: pointer; }
.bp-toggle input { width: 20px; height: 20px; accent-color: var(--primary-color); }
.bp-problem { margin: 0; padding: 14px 16px; border-radius: 16px; background: var(--danger-soft); font-size: 0.94rem; line-height: 1.5; }
.bp-problem.warn { background: var(--warning-soft); }
.bp-plan { display: flex; flex-direction: column; gap: 16px; }
.bp-plan h3 { margin: 6px 0 0; font-size: 1.6rem; font-weight: 800; font-stretch: 110%; letter-spacing: -0.04em; }
.bp-week p { margin: 0 0 6px; color: var(--text-secondary); }
.bp-week p strong { margin-right: 4px; color: var(--text-color); }
.bp-week ul { list-style: none; margin: 0; padding: 0; }
.bp-week li { display: grid; grid-template-columns: 58px minmax(0, 1fr) auto; gap: 12px; align-items: baseline; padding: 9px 0; }
.bp-week li + li { border-top: 1px solid var(--border-color); }
.bp-week li span, .bp-week small { color: var(--text-secondary); font-size: 0.9rem; }
.bp-week li strong { font-weight: 650; }
.bp-week small { margin-left: 8px; font-weight: 500; }
.bp-week b { font-weight: 750; color: var(--color-running-ink, var(--text-color)); }
.bp-note { margin: 0; font-size: 0.9rem; line-height: 1.5; color: var(--text-secondary); }
</style>
