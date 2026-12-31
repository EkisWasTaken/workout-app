<template>
	<div class="goals-view-wrapper">
		<div class="goals-content page">
			<header class="page-head">
				<div>
					<h1 class="page-title">Goals &amp; races</h1>
					<p class="page-hint">
						Every pace on your schedule is worked out from what's here.
					</p>
				</div>
				<button type="button" class="action-button primary" @click="openRace(null)"><n-icon :component="AddOutline" />Add race</button>
			</header>

			<div v-if="goalsMigration" class="schema-warning">
				<n-icon :component="WarningOutline" />
				<div v-if="isOwner">
					<strong>Database migration pending.</strong>
					Run <code>{{ goalsMigration }}</code> in the Supabase SQL editor.
					<template v-if="goalsMigration === 'supabase_goals_v2.sql'">
						Everything below works, except goal dates, race results and the VDOT override.
					</template>
					<template v-else-if="goalsMigration === 'supabase_goals_v3.sql'">
						Everything below works, except a race's course terrain.
					</template>
					<template v-else>
						Until then, goal times can't be saved at all.
					</template>
				</div>
				<div v-else>
					<strong>Some settings are temporarily unavailable.</strong>
					{{ GENERIC_SCHEMA_MESSAGE }}
				</div>
			</div>

			<!-- Races lead: they are what you come here to add and check. -->
			<section id="goals-races" class="races">
				<div v-if="!raceGoals.list.length" class="g-empty">
					<p>Add the race you are training for. It becomes the countdown at the top and sets the pace of your race-pace sessions.</p>
				</div>
				<button v-for="(r, i) in raceRows" :key="r.race.id" type="button" class="race" :class="{ lead: r.ahead && !i, past: !r.ahead }" @click="openRace(r.race)">
					<span class="race-when"><b>{{ r.big }}</b>{{ r.small }}</span>
					<span class="race-main">
						<strong>{{ r.race.name }}</strong>
						<span>{{ r.about }}</span>
						<FitnessSteps v-if="r.row && nowVdot !== null && r.ahead" :now="nowVdot" :needed="r.row.neededVdot" :top="hardest" />
						<span class="race-tell">{{ r.tell }}</span>
					</span>
					<span v-if="r.time" class="race-time"><b>{{ r.time }}</b>{{ r.timeNote }}</span>
				</button>
			</section>

			<div class="board goals-board">
				<div class="board-stack">
				<section class="card g-card">
					<h2>What you could run today</h2>
					<p class="g-note">Tap a distance to set the time you want. Outlined blocks are the fitness still missing.</p>
					<button v-for="d in distanceRows" :key="d.key" type="button" class="dist" @click="openDistance(d.key)">
						<span class="dist-name">{{ d.label }}</span>
						<b>{{ d.today ?? 'Unknown' }}</b>
						<span class="dist-goal">{{ d.goal ? `Goal ${d.goal}${d.by}` : 'Set a goal' }}</span>
						<FitnessSteps v-if="d.vdot && nowVdot !== null" :now="nowVdot" :needed="d.vdot" :top="hardest" />
						<span v-if="d.tell" class="dist-tell">{{ d.tell }}</span>
					</button>
				</section>

				<section class="card g-card">
					<h2>Your running fitness</h2>
					<p class="g-vdot">{{ currentVdot ?? 'Unknown' }}</p>
					<p class="g-note">
						<template v-if="settings.vdotOverride">You set this yourself.<template v-if="derivedFitness"> Your data says {{ derivedFitness.vdot }}, {{ derivedSourceLabel }}.</template></template>
						<template v-else-if="derivedFitness">Worked out {{ derivedSourceLabel }}.</template>
						<template v-else>There isn't enough to work it out yet. Add a race you have run or import a hard run.</template>
					</p>
					<form class="g-own" @submit.prevent="saveVdot">
						<label class="form-legend" for="g-vdot">Set it yourself</label>
						<input id="g-vdot" v-model="form.vdotOverride" type="text" inputmode="decimal" :placeholder="derivedFitness ? `Empty uses ${derivedFitness.vdot}` : '44'" />
						<button type="submit" class="action-button" :disabled="saving">{{ saving ? 'Saving' : 'Save' }}</button>
					</form>
					<HowItWorks title="What this number is">
						<p>It is called VDOT: one number for your current running fitness, worked out from race results and hard runs. Every training pace on your schedule comes from it.</p>
						<p>Set it yourself only if you know better than your data, say after a race you didn't log. Training runs tend to underestimate it. A logged race result is used on its own.</p>
					</HowItWorks>
				</section>
				</div>

				<section v-if="currentVdot !== null" class="card g-card">
					<h2>Your training paces</h2>
					<p class="g-note">Minutes per km, from how fit you are now. They get faster as you do.</p>
					<PaceLanes :paces="paces" />
				</section>
			</div>

			<RaceModal v-model:show="raceOpen" :race="editing" :saving="saving" @save="saveRace" @remove="removeRace" />

			<CustomModal v-model:show="distanceOpen" :title="DISTANCE_LABELS[distanceKey]">
				<form class="form-container" @submit.prevent="commitDistanceGoal(distanceKey)">
					<div class="form-row">
						<label class="form-group"><span class="form-legend">I want to run</span><span class="num"><input v-model="inputs[distanceKey].time" type="text" :placeholder="PLACEHOLDERS[distanceKey]" :aria-invalid="badTimeInput" /></span></label>
						<label class="form-group"><span class="form-legend">By</span><input v-model="inputs[distanceKey].date" type="date" class="tall" /></label>
					</div>
					<p v-if="badTimeInput" class="g-bad">Couldn't read that time. Write it as 44:30 or 1:42:00.</p>
					<p class="field-hint">The soonest goal with a date sets your race-pace sessions. Leave the date empty for a someday goal.</p>
					<div class="modal-actions">
						<button v-if="goalOf(distanceKey)" type="button" class="action-button delete-button" @click="removeDistanceGoal(distanceKey)">Clear</button>
						<button type="submit" class="action-button primary">Save goal</button>
					</div>
				</form>
			</CustomModal>
		</div>
	</div>
</template>

<script setup lang="ts">
import HowItWorks from '@/components/stats/HowItWorks.vue'
import CustomModal from '@/components/CustomModal.vue'
import FitnessSteps from '@/components/goals/FitnessSteps.vue'
import PaceLanes from '@/components/goals/PaceLanes.vue'
import RaceModal from '@/components/goals/RaceModal.vue'
import { ref, reactive, computed, onMounted } from 'vue'
import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import { useRoute, useRouter } from 'vue-router'
import { NIcon, useMessage } from 'naive-ui'
import { AddOutline, WarningOutline } from '@vicons/ionicons5'
import { db, MISSING_GOALS_COLUMNS } from '@/db'
import {
	settings, distanceGoals, raceGoals, pendingMigration, targets,
	saveSettings, setDistanceGoal, clearDistanceGoal, refreshRaceGoals, hydrateSettings,
} from '@/settings'
import { currentVdot, derivedFitness, hydrateFitness } from '@/fitness'
// What you'd race today moves with every steady run, as on Progress; paces stay on what hard efforts have proved.
import { nowVdot } from '@/goalEstimate'
import { loadStats } from '@/stats'
import { isOwner, GENERIC_SCHEMA_MESSAGE } from '@/owner'
import {
	DISTANCES, DISTANCE_LABELS, paceTable, equivalentTimes, vdotFromRace, raceTimeOnCourse,
	parseTime, fmtTime, type DistanceKey,
} from '@/utils/vdot'
import type { AddRaceGoalPayload, RaceGoal } from '@/types'

const message = useMessage()
const route = useRoute()
const router = useRouter()
const saving = ref(false)
const badTimeInput = ref(false)

/** Only the migrations that touch this page; body stats belong to Profile. */
const GOALS_MIGRATIONS = ['supabase_goals.sql', 'supabase_goals_v2.sql', 'supabase_goals_v3.sql']
const goalsMigration = computed(() =>
	GOALS_MIGRATIONS.includes(pendingMigration.script ?? '') ? pendingMigration.script : null)

/**
 * Turn a migration sentinel into something actionable — for whoever can act on
 * it. A friend can't run SQL, so they get told what happened, not what to type.
 */
const failed = (e: any, fallback: string) => {
	if (e?.message !== MISSING_GOALS_COLUMNS) return message.error(fallback)
	// Name the migration that is actually outstanding. This used to always say
	// supabase_goals_v2.sql, which sent people to run a file they had already
	// applied while the one they needed went unmentioned.
	return message.error(isOwner.value
		? `Saved to this browser only. Run ${pendingMigration.script ?? 'the pending migration'} in Supabase to store it on your account.`
		: GENERIC_SCHEMA_MESSAGE)
}

const num = (s: string) => {
	const n = parseFloat(s)
	return s.trim() !== '' && Number.isFinite(n) ? n : null
}

// ─── running fitness ──────────────────────────────────────────────────────────
const form = reactive({ vdotOverride: '' })

const derivedSourceLabel = computed(() => {
	const d = derivedFitness.value
	if (!d) return ''
	return d.source === 'race' ? `from ${d.label}` : `from ${d.label}${d.stale ? ', stale' : ''}`
})

async function saveVdot() {
	const vdot = num(form.vdotOverride)
	if (vdot !== null && (vdot < 20 || vdot > 90)) {
		message.error('VDOT should be between 20 and 90')
		return
	}
	saving.value = true
	try {
		await saveSettings({ vdotOverride: vdot })
		message.success('Saved')
	} catch (e) {
		failed(e, 'Saved locally, but the database write failed')
	} finally {
		saving.value = false
	}
}

// ─── distance goals ───────────────────────────────────────────────────────────
const inputs: Record<DistanceKey, { time: string; date: string }> = {
	'5k': reactive({ time: '', date: '' }),
	'10k': reactive({ time: '', date: '' }),
	half: reactive({ time: '', date: '' }),
	marathon: reactive({ time: '', date: '' }),
}

const PLACEHOLDERS: Record<DistanceKey, string> = {
	'5k': '20:00', '10k': '44:30', half: '1:30:00', marathon: '3:35:00',
}

function loadDistanceInputs() {
	for (const key of Object.keys(DISTANCES) as DistanceKey[]) {
		const g = distanceGoals[DISTANCES[key]]
		inputs[key].time = g ? fmtTime(g.secs) : ''
		inputs[key].date = g?.date ?? ''
	}
}

const goalOf = (key: DistanceKey) => distanceGoals[DISTANCES[key]]

/** Seconds as people say them: 4:49, or 38 seconds. */
const gap = (secs: number) => (secs < 60 ? `${Math.round(secs)} seconds` : fmtTime(Math.round(secs)))
const toFind = (today: number, goal: number) => (today <= goal ? 'You could run this today' : `${gap(today - goal)} to find`)

const distanceRows = computed(() => (Object.keys(DISTANCES) as DistanceKey[]).map(key => {
	const g = goalOf(key), today = nowVdot.value === null ? null : equivalentTimes(nowVdot.value)[key]
	return {
		key, label: DISTANCE_LABELS[key], today: today === null ? null : fmtTime(today),
		goal: g ? fmtTime(g.secs) : '', by: g?.date ? ` by ${format(parseISO(g.date), 'd MMM yyyy')}` : '',
		vdot: g ? vdotFromRace(DISTANCES[key], g.secs) : null,
		tell: g && today !== null ? toFind(today, g.secs) : '',
	}
}))

const distanceOpen = ref(false)
const distanceKey = ref<DistanceKey>('half')
function openDistance(key: DistanceKey) {
	loadDistanceInputs()
	badTimeInput.value = false
	distanceKey.value = key
	distanceOpen.value = true
}

async function commitDistanceGoal(key: DistanceKey) {
	const raw = inputs[key].time.trim()
	const m = DISTANCES[key]

	if (raw === '') {
		badTimeInput.value = false
		if (distanceGoals[m] !== undefined) await removeDistanceGoal(key)
		distanceOpen.value = false
		return
	}

	const secs = parseTime(raw)
	if (secs === null || vdotFromRace(m, secs) === null) {
		badTimeInput.value = true
		return
	}
	badTimeInput.value = false

	const date = inputs[key].date.trim() || null
	const existing = distanceGoals[m]
	distanceOpen.value = false
	if (existing && existing.secs === secs && existing.date === date) return

	try {
		await setDistanceGoal(m, secs, date)
		inputs[key].time = fmtTime(secs)
	} catch (e) {
		failed(e, 'Failed to save goal')
	}
}

async function removeDistanceGoal(key: DistanceKey) {
	try {
		await clearDistanceGoal(DISTANCES[key])
		inputs[key].time = ''
		inputs[key].date = ''
		distanceOpen.value = false
	} catch {
		message.error('Failed to clear goal')
	}
}

// ─── paces, from CURRENT fitness (not the goal) ───────────────────────────────
const paces = computed(() => (currentVdot.value === null ? [] : paceTable(currentVdot.value)))

/** The hardest goal on the page, so every row of blocks is drawn on one scale. */
const hardest = computed(() => Math.max(nowVdot.value ?? 0, ...targets.value.map(t => t.neededVdot)))

// ─── races ────────────────────────────────────────────────────────────────────
const raceRows = computed(() => {
	const now = new Date(), cur = nowVdot.value
	const rows = raceGoals.list.map(race => {
		const days = differenceInCalendarDays(parseISO(race.date), now), ahead = days >= 0 && !race.result_time_secs
		const row = targets.value.find(t => t.key === `r:${race.id}`) ?? null
		const today = row && cur !== null ? raceTimeOnCourse(cur, row.distanceM, row.terrainFactor) : null
		const ran = race.result_time_secs, fit = ran && race.distance_km ? vdotFromRace(race.distance_km * 1000, ran) : null
		return {
			race, row, ahead, days,
			big: ahead ? (days === 0 ? 'Today' : String(days)) : format(parseISO(race.date), 'MMM'),
			small: ahead ? (days === 0 ? '' : days === 1 ? 'day' : 'days') : format(parseISO(race.date), 'yyyy'),
			about: `${format(parseISO(race.date), 'EEEE d MMMM')}${race.distance_km ? `, ${race.distance_km} km` : ''}`,
			time: ran ? fmtTime(ran) : race.goal_time_secs ? fmtTime(race.goal_time_secs) : '',
			timeNote: ran ? 'you ran' : 'goal',
			tell: ahead
				? !row ? 'Set a distance and a goal time, so its race-pace sessions get a pace'
					: today === null ? '' : today <= row.goalTimeSecs ? 'You could run this today' : `Today you would run ${fmtTime(today)}, ${gap(today - row.goalTimeSecs)} to find`
				: ran ? (fit ? `Worth a fitness of ${fit}` : '') : 'Fill in the time you ran. Nothing says more about your fitness',
		}
	})
	return [...rows.filter(r => r.ahead).sort((a, b) => a.days - b.days), ...rows.filter(r => !r.ahead).sort((a, b) => b.days - a.days)]
})

const raceOpen = ref(false)
const editing = ref<RaceGoal | null>(null)
function openRace(race: RaceGoal | null) {
	editing.value = race
	raceOpen.value = true
}

async function saveRace(payload: AddRaceGoalPayload) {
	saving.value = true
	try {
		if (editing.value) await db.updateRaceGoal({ ...editing.value, ...payload })
		else await db.addRaceGoal(payload)
		await refreshRaceGoals()
		window.dispatchEvent(new CustomEvent('race-goals-updated'))
		message.success(editing.value ? 'Race saved' : 'Race added')
		raceOpen.value = false
	} catch (e) {
		failed(e, "Couldn't save that race. Check your connection and try again.")
	} finally {
		saving.value = false
	}
}

async function removeRace(race: RaceGoal) {
	try {
		await db.deleteRaceGoal(race.id)
		await refreshRaceGoals()
		window.dispatchEvent(new CustomEvent('race-goals-updated'))
		message.success('Race removed')
		raceOpen.value = false
	} catch {
		message.error("Couldn't delete that race. Check your connection and try again.")
	}
}

onMounted(async () => {
	await Promise.all([hydrateSettings(), hydrateFitness(), loadStats().catch(() => { /* the race estimate falls back to proven fitness */ })])
	form.vdotOverride = settings.vdotOverride?.toString() ?? ''
	loadDistanceInputs()
	focusFromQuery()
})

/** `?focus=races` is how the Home checklist and the plan builder ask you to add a race: open the form. */
async function focusFromQuery() {
	if (route.query.focus !== 'races') return
	const { focus: _drop, ...rest } = route.query
	router.replace({ query: rest })
	openRace(null)
}
</script>

<style scoped>
.goals-view-wrapper { width: 100%; min-height: 100%; }
.page-head .action-button { margin-left: auto; }
.schema-warning { display: flex; gap: 12px; padding: 14px 16px; margin-bottom: 18px; border-radius: 16px; background: var(--danger-soft); font-size: 0.92rem; line-height: 1.5; }

/* Races: how long is left, what it is, what it takes. */
.races { display: flex; flex-direction: column; gap: 10px; margin-bottom: 18px; }
.g-empty { padding: 34px 24px; border-radius: var(--radius); background: var(--surface-color); box-shadow: var(--shadow-card); font-size: 1.1rem; color: var(--text-secondary); }
.g-empty p { max-width: 52ch; margin: 0; }
.race { display: grid; grid-template-columns: 132px minmax(0, 1fr) auto; gap: 24px; align-items: center; width: 100%; padding: 22px 26px; border: 0; border-radius: var(--radius); background: var(--surface-color); box-shadow: var(--shadow-card); color: var(--text-color); font: 500 1rem var(--font-family); text-align: left; cursor: pointer; transition: background 0.15s; }
.race:hover { background: var(--surface-elevated); }
.race-when, .race-time { display: flex; flex-direction: column; color: var(--text-secondary); font-weight: 600; }
.race b { font-size: 2.1rem; font-weight: 800; font-stretch: 112%; letter-spacing: -0.045em; line-height: 1.05; color: var(--text-color); font-variant-numeric: tabular-nums; }
.race.lead .race-when b { font-size: 3.6rem; }
.race-time { align-items: flex-end; }
.race-main { display: flex; flex-direction: column; gap: 4px; min-width: 0; color: var(--text-secondary); }
.race-main strong { font-size: 1.35rem; font-weight: 800; font-stretch: 108%; letter-spacing: -0.03em; color: var(--text-color); }
.race-main .steps { margin: 10px 0 4px; max-width: 460px; }
.race-tell { color: var(--text-color); font-weight: 600; }
.race-tell:empty { display: none; }
.race.past { background: none; box-shadow: inset 0 0 0 1px var(--border-color); }
@media (max-width: 640px) {
	.race { grid-template-columns: minmax(0, 1fr) auto; gap: 14px; padding: 18px; }
	.race-main { grid-column: 1 / -1; grid-row: 2; }
}

@media (min-width: 900px) { .goals-board { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.g-card { padding: 24px 26px; }
@media (max-width: 640px) { .g-card { padding: 20px 18px; } }
.g-card h2 { margin: 0; font-size: 1.3rem; font-weight: 800; font-stretch: 108%; letter-spacing: -0.03em; }
.g-note { margin: 4px 0 18px; font-size: 0.94rem; line-height: 1.5; color: var(--text-secondary); }
.g-vdot { margin: 8px 0 4px; font-size: 4.4rem; font-weight: 800; font-stretch: 112%; letter-spacing: -0.055em; line-height: 1; }
.g-own { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 7px 10px; margin-bottom: 14px; }
.g-own label { grid-column: 1 / -1; font-size: 0.88rem; font-weight: 650; color: var(--text-secondary); }
.g-own input { min-width: 0; min-height: 44px; padding: 0 14px; border: 2px solid transparent; border-radius: 14px; outline: none; background: var(--surface-2); color: var(--text-color); font: 600 1rem var(--font-family); }
.g-own input:focus { border-color: var(--primary-color); }
.g-bad { margin: 0; color: var(--danger-color); font-weight: 600; }

.dist { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 16px; align-items: baseline; width: calc(100% + 24px); margin: 0 -12px; padding: 12px; border: 0; border-radius: 16px; background: none; color: var(--text-color); font: 500 0.94rem var(--font-family); text-align: left; cursor: pointer; }
.dist:hover { background: var(--surface-2); }
.dist-name { font-size: 1.05rem; font-weight: 700; }
.dist b { grid-row: 1 / 3; grid-column: 2; align-self: center; font-size: 2.1rem; font-weight: 800; font-stretch: 110%; letter-spacing: -0.045em; font-variant-numeric: tabular-nums; }
.dist-goal { color: var(--text-secondary); }
.dist .steps { grid-column: 1 / -1; margin: 10px 0 6px; height: 24px; }
.dist-tell { grid-column: 1 / -1; font-weight: 600; }
.tall { min-height: 66px !important; }
</style>
