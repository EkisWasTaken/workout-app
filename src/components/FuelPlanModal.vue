<script setup lang="ts">
/**
 * Turn a goal weight into daily calorie and macro targets.
 *
 * The training plan says what to run. This says what to eat while running it,
 * and — the part people actually want — whether the goal weight and the date
 * they've picked are compatible at all.
 *
 * Two things make it different from the calculator on every fitness site:
 *
 *   1. It reads the *schedule*. A 30 km Saturday and a rest Sunday get
 *      different targets, because they are different days. Nothing here
 *      multiplies BMR by a vague "very active" factor and calls it a plan.
 *
 *   2. It projects week by week rather than dividing once. Losing weight makes
 *      you cheaper to run and cheaper to keep alive, so the same deficit buys
 *      less each month — which is exactly why people stall in month three and
 *      conclude the maths was a lie.
 *
 * Nothing is saved to the schedule: this is a readout, not a writer. The only
 * thing it can persist is the handful of body stats it needs, and only when you
 * press the button.
 */
import { computed, ref, watch } from 'vue'
import { useMessage } from 'naive-ui'
import { addDays, format, parseISO, startOfWeek } from 'date-fns'
import CustomModal from './CustomModal.vue'
import NumField from './NumField.vue'
import PlanWeeks from './charts/PlanWeeks.vue'
import { settings, saveSettings, bodyStats, ageFromBirthYear, pendingMigration } from '@/settings'
import { MISSING_GOALS_COLUMNS } from '@/db'
import { isOwner, GENERIC_SCHEMA_MESSAGE } from '@/owner'
import { currentWeightKg as storedWeightKg } from '@/stats'
import {
	ACTIVITY_LEVELS, BODY_GOALS, SPORT_LABELS, buildEnergyPlan, cutEndDate, energyProblems,
	type ActivityLevel, type BodyGoal, type EnergyPlanInput, type EnergySession, type Sex,
} from '@/utils/energy'

const props = withDefaults(defineProps<{
	show: boolean
	/** Everything on the calendar that costs energy, in the window being planned. */
	sessions: EnergySession[]
	/** Where those sessions came from, so the numbers are attributable. */
	sourceLabel?: string
	/** Plan through this date. Defaults to the last session, or twelve weeks out. */
	endDate?: string | null
	/**
	 * Today's trend weight, when the caller already has the weigh-ins loaded.
	 * The Home statistics store is the usual source, but the schedule page
	 * doesn't load it — and opening this there must not show an empty field.
	 */
	currentWeightKg?: number | null
	/** The race a body goal's cut is planned back from. Without one, the goal sets only rate and protein. */
	raceDate?: string | null
}>(), {
	sourceLabel: 'your schedule',
	endDate: null,
	currentWeightKg: null,
	raceDate: null,
})

const emit = defineEmits<{ (e: 'update:show', v: boolean): void }>()

const message = useMessage()
const saving = ref(false)
const week = ref(1)

const todayISO = () => format(new Date(), 'yyyy-MM-dd')

// ─── form ─────────────────────────────────────────────────────────────────────

const weightKg = ref<number | null>(null)
const goalKg = ref<number | null>(null)
const throughDate = ref('')

// Body stats are edited here as well as in Profile, because being sent to
// another page to type your height and back again to see a number is the
// quickest way to lose someone halfway through.
const heightCm = ref<number | null>(null)
const birthYear = ref<number | null>(null)
const sex = ref<Sex | null>(null)
const activityLevel = ref<ActivityLevel | null>(null)
const showStats = ref(false)

const ACTIVITY_OPTIONS = ACTIVITY_LEVELS.map(a => ({ label: a.label, value: a.value }))

/** The last date anything is scheduled on — the natural end of the window. */
const lastSessionDate = computed(() =>
	props.sessions.reduce((latest, s) => (s.date > latest ? s.date : latest), ''))

function defaultEnd(): string {
	if (props.endDate) return props.endDate
	const last = lastSessionDate.value
	if (last && last > todayISO()) return last
	return format(addDays(new Date(), 12 * 7), 'yyyy-MM-dd')
}

/** Re-prefill every time it opens, from the profile and the latest trend weight. */
watch(() => props.show, open => {
	if (!open) return
	week.value = 1
	// One decimal: the trend carries two, and a scale that reads 79.97 implies a
	// precision body weight does not have.
	const trend = props.currentWeightKg ?? storedWeightKg.value
	weightKg.value = trend === null ? null : Math.round(trend * 10) / 10
	goalKg.value = settings.goalWeight
	throughDate.value = defaultEnd()
	heightCm.value = settings.heightCm
	birthYear.value = settings.birthYear
	sex.value = settings.sex
	activityLevel.value = settings.activityLevel
	// Open the stats section only when it's the thing standing in the way.
	showStats.value = !bodyStats.value
}, { immediate: true })

const age = computed(() => ageFromBirthYear(birthYear.value))

/** True once every field the equations need has a usable value. */
const statsReady = computed(() =>
	age.value !== null && !!heightCm.value && !!sex.value)

const statsChanged = computed(() =>
	heightCm.value !== settings.heightCm ||
	birthYear.value !== settings.birthYear ||
	sex.value !== settings.sex ||
	activityLevel.value !== settings.activityLevel)

// ─── body goal ────────────────────────────────────────────────────────────────

const GOAL_KEYS = Object.keys(BODY_GOALS) as BodyGoal[]
const bodyGoal = computed(() => settings.bodyGoal)

/** Where the cut stops for a goal: before the race, or at the end of the window with no race. */
const cutEnd = (goal: BodyGoal | null) => (goal && props.raceDate ? cutEndDate(props.raceDate, goal, todayISO()) : null)

async function pickGoal(goal: BodyGoal) {
	const next = settings.bodyGoal === goal ? null : goal
	// The goal lives in this browser; the profile write that rides along is best-effort.
	await saveSettings({ bodyGoal: next }).catch(e => console.warn('[fuel] profile save failed', e))
}

/** The same plan under each goal, so picking one shows what it does to race day. */
const goalOptions = computed(() => GOAL_KEYS.map(key => {
	const base = baseInput.value
	const p = base ? buildEnergyPlan({ ...base, bodyGoal: key, targetDate: cutEnd(key) }) : null
	const end = cutEnd(key)
	const atCut = end && p ? p.weeks.find(w => w.startDate <= end && end < format(addDays(parseISO(w.startDate), 7), 'yyyy-MM-dd')) : null
	const by = end ?? throughDate.value
	return {
		key,
		...BODY_GOALS[key],
		weightKg: atCut?.endWeightKg ?? p?.projectedWeightKg ?? null,
		cutEnd: end,
		/** The day the goal weight is reached, when that's inside the cut. */
		goalBy: p?.goalDate && p.goalDate <= by ? p.goalDate : null,
	}
}))

const baseInput = computed<EnergyPlanInput | null>(() => {
	if (!statsReady.value || !weightKg.value || !goalKg.value || !throughDate.value) return null
	return {
		startWeightKg: weightKg.value,
		goalWeightKg: goalKg.value,
		heightCm: heightCm.value!,
		age: age.value!,
		sex: sex.value!,
		activityLevel: activityLevel.value ?? 'sedentary',
		startDate: todayISO(),
		endDate: throughDate.value,
		sessions: props.sessions,
	}
})

const input = computed<EnergyPlanInput | null>(() => baseInput.value && {
	...baseInput.value,
	bodyGoal: bodyGoal.value,
	targetDate: cutEnd(bodyGoal.value),
})

const problems = computed(() => (input.value ? energyProblems(input.value) : []))
const plan = computed(() => (input.value ? buildEnergyPlan(input.value) : null))

/**
 * The week you are in right now, which is the only one that changes what you do
 * today. Everything after it is a projection and can wait until it arrives.
 */
const thisWeek = computed(() => {
	if (!plan.value) return null
	const monday = format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd')
	return plan.value.weeks.find(w => w.startDate === monday) ?? plan.value.weeks[0]
})

const today = computed(() => thisWeek.value?.days.find(d => d.date === todayISO()) ?? null)

// ─── formatting ───────────────────────────────────────────────────────────────

const kcal = (n: number) => Math.round(n).toLocaleString()
const kg = (n: number) => n.toFixed(1)
const weekLabel = (startDate: string) =>
	`${format(parseISO(startDate), 'd MMM')} to ${format(addDays(parseISO(startDate), 6), 'd MMM')}`
const dayLabel = (date: string) => format(parseISO(date), 'EEE d')
const prettyDate = (date: string) => format(parseISO(date), 'd MMM yyyy')
const sportsLabel = (sports: string[]) =>
	sports.length ? [...new Set(sports)].map(s => SPORT_LABELS[s as keyof typeof SPORT_LABELS] ?? s).join(' and ') : 'Rest'

/** Body weight at the end of each week, as steps. */
const columns = computed(() => (plan.value?.weeks ?? []).map((w, i, all) => {
	const month = (x: typeof w) => format(addDays(parseISO(x.startDate), 6), 'MMM')
	return {
		id: w.index, label: `Week ${w.index}`, value: `${kg(w.endWeightKg)} kg`, tick: !i || month(w) !== month(all[i - 1]) ? month(w) : '',
		blocks: [{ size: w.endWeightKg, color: w.index !== week.value ? 'var(--graph-soft)' : 'var(--primary-color)' }],
	}
}))
/** Low enough that the lightest week still has a column to tap. */
const floor = computed(() => {
	const v = columns.value.map(k => k.blocks[0].size), lo = Math.min(...v), hi = Math.max(...v)
	return lo - Math.max(1, (hi - lo) * 0.35)
})
const picked = computed(() => plan.value?.weeks.find(w => w.index === week.value) ?? plan.value?.weeks[0] ?? null)
const most = computed(() => Math.max(1, ...(picked.value?.days ?? []).map(d => Math.max(d.intakeKcal, d.burnKcal))))

// ─── saving the stats ─────────────────────────────────────────────────────────

async function saveStats() {
	saving.value = true
	try {
		await saveSettings({
			heightCm: heightCm.value,
			birthYear: birthYear.value === null ? null : Math.round(birthYear.value),
			sex: sex.value,
			activityLevel: activityLevel.value,
			// The goal weight belongs to the profile too, so changing it here is
			// the same edit as changing it there rather than a second copy of it.
			goalWeight: goalKg.value,
		})
		message.success('Saved to your profile')
	} catch (e: any) {
		console.error('Could not save body stats', e)
		// A missing migration is not a failed connection, and saying so sends
		// people to check their wifi over something only SQL can fix.
		if (e?.message === MISSING_GOALS_COLUMNS) {
			message.warning(isOwner.value
				? `Saved to this browser only — run ${pendingMigration.script ?? 'the pending migration'} in Supabase to store it on your account.`
				: GENERIC_SCHEMA_MESSAGE)
		} else {
			message.error('Saved to this browser, but the database write failed')
		}
	} finally {
		saving.value = false
	}
}
</script>

<template>
	<CustomModal :show="show" title="Fuel plan" @update:show="emit('update:show', $event)">
		<div class="form-container">
			<!-- Today first: the only number that changes what you do in the next hour. -->
			<section v-if="today" class="fp-today">
				<p>Eat today</p>
				<p class="fp-big">{{ kcal(today.intakeKcal) }}<small>kcal</small></p>
				<dl>
					<div><dt>Protein</dt><dd>{{ today.macros.proteinG }} g</dd></div>
					<div><dt>Carbs</dt><dd>{{ today.macros.carbsG }} g</dd></div>
					<div><dt>Fat</dt><dd>{{ today.macros.fatG }} g</dd></div>
					<div><dt>{{ sportsLabel(today.sports) }}</dt><dd>burns {{ kcal(today.burnKcal) }}</dd></div>
				</dl>
			</section>

			<div class="form-row">
				<NumField v-model="weightKg" label="Weight now" unit="kg" :min="30" :max="250" :step="0.1" />
				<NumField v-model="goalKg" label="Goal weight" unit="kg" :min="30" :max="250" :step="0.1" />
			</div>
			<label class="form-group"><span class="form-legend">Until</span><input v-model="throughDate" type="date" /></label>
			<p class="fp-note">
				Weight now is your <strong>trend</strong>, not this morning's reading, because one weigh-in moves a kilo on water alone.
				Training comes from {{ sourceLabel }}: {{ sessions.length }} session{{ sessions.length === 1 ? '' : 's' }}.
			</p>

			<!-- The look you want on race day. Each choice shows what it does to the weight you arrive at. -->
			<fieldset class="form-group">
				<legend class="form-legend fp-legend">How you want to look on race day</legend>
				<div class="fp-goals">
					<button v-for="g in goalOptions" :key="g.key" type="button" :aria-pressed="bodyGoal === g.key" @click="pickGoal(g.key)">
						<strong>{{ g.label }}</strong>
						<b v-if="g.goalBy || g.weightKg !== null">{{ kg(g.goalBy ? goalKg! : g.weightKg!) }}<small>kg</small></b>
						<span v-if="g.goalBy">by {{ format(parseISO(g.goalBy), 'd MMMM') }}, then hold</span>
						<span v-else-if="g.weightKg !== null">{{ g.cutEnd ? `by ${format(parseISO(g.cutEnd), 'd MMMM')}` : 'when the plan ends' }}{{ kg(g.weightKg) === kg(goalKg!) ? '' : `, short of ${kg(goalKg!)}` }}</span>
						<span>{{ g.blurb }}</span>
						<span>{{ g.proteinGPerKg }} g protein per kilo, up to {{ +(g.lossFraction * 100).toFixed(2) }}% lost a week</span>
					</button>
				</div>
				<span class="field-hint">{{ bodyGoal ? 'Tap it again to go back to the plain plan.' : 'It sets how fast you cut, how much protein you eat and when the cut stops.' }} Your goal weight decides how lean you end up.</span>
			</fieldset>

			<!-- Open when it is what's missing, tucked away once set. -->
			<section class="fp-you">
				<button type="button" :aria-expanded="showStats" @click="showStats = !showStats">
					<strong>About you</strong>
					<span :class="{ need: !statsReady }">{{ statsReady ? `${heightCm} cm, ${age}, ${sex}` : 'Needed for the numbers' }}</span>
				</button>
				<div v-if="showStats" class="form-container">
					<div class="form-row">
						<NumField v-model="heightCm" label="Height" unit="cm" :min="120" :max="230" />
						<NumField v-model="birthYear" label="Born in" :min="1900" :max="2020" />
					</div>
					<fieldset class="form-group"><legend class="form-legend fp-legend">Sex</legend>
						<div class="choices"><button type="button" :aria-pressed="sex === 'male'" @click="sex = 'male'">Male</button><button type="button" :aria-pressed="sex === 'female'" @click="sex = 'female'">Female</button></div>
					</fieldset>
					<label class="form-group"><span class="form-legend">Your day outside training</span>
						<select v-model="activityLevel"><option :value="null" disabled>Choose one</option><option v-for="o in ACTIVITY_OPTIONS" :key="o.value" :value="o.value">{{ o.label }}</option></select>
						<span class="field-hint">Work and errands only. Every session on your schedule is counted on its own, so a busier choice here would count your training twice.</span>
					</label>
					<button v-if="statsChanged" type="button" class="action-button" :disabled="saving" @click="saveStats">{{ saving ? 'Saving' : 'Save to my profile' }}</button>
				</div>
			</section>

			<p v-for="p in problems" :key="p.field + p.message" class="fp-problem">{{ p.message }}</p>
			<p v-if="!statsReady && !problems.length" class="fp-problem">Fill in your height, year of birth and sex above and the plan appears here.</p>

			<section v-if="plan && picked" class="fp-plan">
				<h3>{{ kg(plan.startWeightKg) }} to {{ kg(plan.projectedWeightKg) }} kg</h3>
				<p class="fp-note">
					On average you eat {{ kcal(plan.avgIntakePerDay) }} and burn {{ kcal(plan.avgBurnPerDay) }} kcal a day,
					{{ kcal(Math.abs(plan.avgDeficitPerDay)) }} {{ plan.avgDeficitPerDay >= 0 ? 'less' : 'more' }} than you use.
					<template v-if="plan.goalDate">You reach {{ kg(plan.goalWeightKg) }} kg around {{ prettyDate(plan.goalDate) }}.</template>
				</p>
				<PlanWeeks v-model="week" :weeks="columns" :floor="floor" />
				<div>
					<p class="fp-week"><strong>Week {{ picked.index }}</strong> {{ weekLabel(picked.startDate) }}, {{ kcal(Math.abs(picked.deficitPerDay)) }} kcal {{ picked.deficitPerDay >= 0 ? 'under' : 'over' }} a day{{ picked.capped ? '. Held back to a safe rate' : '' }}</p>
					<ul class="fp-days">
						<li v-for="d in picked.days" :key="d.date" :class="{ now: d.date === todayISO() }">
							<span>{{ dayLabel(d.date) }}<small>{{ sportsLabel(d.sports) }}</small></span>
							<span class="fp-bar" :title="`Burn ${kcal(d.burnKcal)} kcal`"><i :style="{ width: `${(d.intakeKcal / most) * 100}%` }" /><u :style="{ left: `${(d.burnKcal / most) * 100}%` }" /></span>
							<b>{{ kcal(d.intakeKcal) }}<small>{{ d.macros.proteinG }}, {{ d.macros.carbsG }}, {{ d.macros.fatG }} g</small></b>
						</li>
					</ul>
					<p class="field-hint">Bars are what you eat, the line is what you burn. Grams are protein, carbs and fat.</p>
				</div>
				<p v-for="(n, i) in plan.notes" :key="i" class="fp-tell" :class="n.level">{{ n.message }}</p>
				<p class="fp-note">
					Protein and fat follow your body weight and stay the same every day. Carbs carry the training. If your weight isn't
					moving like this after three weeks, change what you eat, not the plan.
				</p>
			</section>
		</div>
	</CustomModal>
</template>

<style scoped>
.fp-legend { margin-bottom: 7px; }
.fp-today { padding: 20px 22px; border-radius: 22px; background: var(--primary-fill); color: var(--on-primary); }
.fp-today p, .fp-today dl, .fp-today dd { margin: 0; }
.fp-today > p:first-child { font-weight: 650; }
.fp-big { font-size: clamp(3.4rem, 14vw, 4.6rem); font-weight: 800; font-stretch: 112%; letter-spacing: -0.05em; line-height: 1; }
.fp-big small { margin-left: 6px; font-size: 1.1rem; font-weight: 650; font-stretch: 100%; letter-spacing: 0; }
.fp-today dl { display: flex; flex-wrap: wrap; gap: 8px 24px; margin-top: 14px; }
.fp-today dt { font-size: 0.85rem; }
.fp-today dd { font-weight: 750; font-size: 1.05rem; }
.fp-note { margin: 0; font-size: 0.94rem; line-height: 1.5; color: var(--text-secondary); }

.fp-goals { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; }
.fp-goals button { display: flex; flex-direction: column; gap: 6px; padding: 16px; border: 0; border-radius: 20px; background: var(--surface-2); color: var(--text-color); font: 500 0.88rem/1.4 var(--font-family); text-align: left; cursor: pointer; }
.fp-goals button:hover { background: var(--surface-hover); }
.fp-goals strong { font-size: 1rem; font-weight: 750; }
.fp-goals b { font-size: 1.9rem; font-weight: 800; font-stretch: 110%; letter-spacing: -0.04em; line-height: 1.1; }
.fp-goals small { margin-left: 3px; font-size: 0.9rem; font-stretch: 100%; letter-spacing: 0; }
.fp-goals [aria-pressed='true'] { background: var(--text-color); color: var(--background-color); }

.fp-you { border-radius: 20px; background: var(--surface-2); }
.fp-you > button { display: flex; justify-content: space-between; gap: 12px; width: 100%; padding: 16px 18px; border: 0; border-radius: 20px; background: none; color: var(--text-color); font: 500 0.96rem var(--font-family); text-align: left; cursor: pointer; }
.fp-you > button span { color: var(--text-secondary); }
.fp-you > button .need { color: var(--warning-color); font-weight: 650; }
.fp-you > div { padding: 4px 18px 18px; }
.fp-you :deep(input), .fp-you select, .fp-you .choices button:not([aria-pressed='true']), .fp-you .action-button { background: var(--surface-elevated); }

.fp-problem, .fp-tell { margin: 0; padding: 14px 16px; border-radius: 16px; background: var(--surface-2); font-size: 0.94rem; line-height: 1.5; }
.fp-tell.warn { background: var(--warning-soft); }
.fp-problem, .fp-tell.error { background: var(--danger-soft); }

.fp-plan { display: flex; flex-direction: column; gap: 16px; }
.fp-plan h3 { margin: 6px 0 -8px; font-size: 1.8rem; font-weight: 800; font-stretch: 110%; letter-spacing: -0.04em; }
.fp-week { margin: 0 0 8px; color: var(--text-secondary); }
.fp-week strong { margin-right: 4px; color: var(--text-color); }
.fp-days { list-style: none; margin: 0 0 8px; padding: 0; }
.fp-days li { display: grid; grid-template-columns: 104px minmax(0, 1fr) auto; gap: 14px; align-items: center; padding: 7px 0; }
.fp-days small { display: block; font-size: 0.82rem; font-weight: 500; color: var(--text-secondary); }
.fp-days span:first-child { font-weight: 600; }
.fp-days .now span:first-child { font-weight: 800; }
.fp-days b { min-width: 92px; text-align: right; font-weight: 750; }
.fp-bar { position: relative; height: 22px; }
.fp-bar i { display: block; height: 100%; border-radius: 6px; background: var(--graph-soft); }
.now .fp-bar i { background: var(--primary-color); }
.fp-bar u { position: absolute; top: -3px; bottom: -3px; width: 2px; margin-left: -2px; background: var(--text-color); }
</style>
