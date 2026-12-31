<script setup lang="ts">
/**
 * Home is today and this week. With a ?tab= it is Progress: one overview, then a
 * tab per sport. Two places in the menu, one view, because they share all their data.
 *
 * This page used to be one 2,000-line component holding every chart in the app
 * behind three tabs (Today / Goals / Trends), where "Goals" rendered nothing at
 * all until you had a VDOT and "Trends" mixed running, lifting and body weight
 * into one wall. The statistics now live in per-sport components under
 * `views/home/`, fed by the `stats` store, and only the sports you actually do
 * get a tab.
 */
import {
	computed, defineAsyncComponent, nextTick, onActivated, onMounted, onUnmounted, ref, watch,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useResizeObserver } from '@vueuse/core'
import type { Component } from 'vue'
import { NIcon, useMessage } from 'naive-ui'
import {
	BarbellOutline, BicycleOutline, CheckmarkCircle, ChevronForwardOutline, CloudUploadOutline,
	FitnessOutline, FlagOutline, FlameOutline, TrophyOutline, WalkOutline, WarningOutline,
} from '@vicons/ionicons5'
import {
	addDays, differenceInCalendarDays, format, isWithinInterval, parseISO,
	startOfDay, startOfWeek, endOfWeek, subWeeks, subYears,
} from 'date-fns'
// Only one sport tab is ever on screen, and each drags in its own charts — so
// they load on demand rather than bloating the initial bundle.
const ProgressTab = defineAsyncComponent(() => import('./home/ProgressTab.vue'))
const FitnessTab = defineAsyncComponent(() => import('./home/FitnessTab.vue'))
const RunningTab = defineAsyncComponent(() => import('./home/RunningTab.vue'))
const GymTab = defineAsyncComponent(() => import('./home/GymTab.vue'))
const BikeTab = defineAsyncComponent(() => import('./home/BikeTab.vue'))
const BodyTab = defineAsyncComponent(() => import('./home/BodyTab.vue'))
import EmptyState from '@/components/stats/EmptyState.vue'
import RacePlanCard from '@/components/RacePlanCard.vue'
import WeekChecklist from '@/components/home/WeekChecklist.vue'
import WeekTiles, { type WeekTile } from '@/components/home/WeekTiles.vue'
const GoalClimb = defineAsyncComponent(() => import('@/components/home/GoalClimb.vue'))
import { checkOffUpdate } from '@/utils/home'
import { weeklySets } from '@/utils/gym'
import { useGymTemplates } from '@/gymTemplates'
import Skeleton from '@/components/Skeleton.vue'
import CountUp from '@/components/stats/CountUp.vue'
import { db } from '@/db'
import { auth } from '@/auth'
import { refreshFitness, currentVdot } from '@/fitness'
import { nowVdot } from '@/goalEstimate'
import { hydrateSettings, settings, targetForDate, distanceGoals, easyHrCap } from '@/settings'
import { getSportColor, isDistanceSport, SPORT_LABELS, SPORT_TYPES, type SportType } from '@/utils/workouts'
import GymExerciseList from '@/components/gym/GymExerciseList.vue'
import SessionPlan from '@/components/SessionPlan.vue'
import { importFitFile, fitUpdates } from '@/utils/fitLink'
import { sessionPace } from '@/utils/paceAdvice'
import { fmtTime } from '@/utils/vdot'
import {
	activities, completed, dailyWeights, effortPoints, kmOf, loadStats, loaded,
	raceGoals, recordedOf, hillOf, ramp, recentActivities, sportOf, sportTabs, syncClock, today, workouts,
} from '@/stats'
import { weekReview } from '@/utils/weekReview'
import { endOfDay } from 'date-fns'
import { useFuelPlan } from '@/fuel'
import { goal } from '@/goalEstimate'
import type { Macros } from '@/utils/energy'
import FuelDayCard from '@/components/FuelDayCard.vue'
import WeekFuelReview from '@/components/WeekFuelReview.vue'
import type { Workout } from '@/types'

const route = useRoute()
const router = useRouter()
const message = useMessage()

const fmt = (n: number) => {
	const r = Math.round(n * 10) / 10
	return Number.isInteger(r) ? String(r) : r.toFixed(1)
}

// ─── tabs ─────────────────────────────────────────────────────────────────────

type TabKey = 'today' | 'progress' | 'fitness' | 'running' | 'gym' | 'bike' | 'body'

/** Progress's own tabs; Home itself has none. */
const tabs = computed(() => [
	{ key: 'progress' as TabKey, label: 'Overview' },
	// Cross-sport: the load model counts every session, so it sits before the sports.
	{ key: 'fitness' as TabKey, label: 'Fitness' },
	...sportTabs.value.map(s => ({ key: s.key as TabKey, label: s.label })),
	{ key: 'body' as TabKey, label: 'Body' },
])

/**
 * The active tab lives in the URL, so a reload keeps your place and you can
 * send someone a link straight to the page you're looking at.
 */
const tab = computed<TabKey>(() => {
	const q = String(route.query.tab || '')
	return tabs.value.some(t => t.key === q) ? (q as TabKey) : 'today'
})

function setTab(key: TabKey) {
	router.replace({ query: { ...route.query, tab: key } })
}

// ─── header ───────────────────────────────────────────────────────────────────

const userName = computed(() => settings.userName)

const greeting = computed(() => {
	const h = today.value.getHours()
	if (h < 12) return 'Good morning'
	if (h < 18) return 'Good afternoon'
	return 'Good evening'
})
const todayLabel = computed(() => format(today.value, 'EEEE d MMMM'))
const todayStr = computed(() => format(today.value, 'yyyy-MM-dd'))

const weekStart = computed(() => startOfWeek(today.value, { weekStartsOn: 1 }))
const weekEnd = computed(() => endOfWeek(today.value, { weekStartsOn: 1 }))

const weekStreak = computed(() => {
	let streak = 0
	for (let i = 0; i < 104; i++) {
		const s = subWeeks(weekStart.value, i)
		const e = subWeeks(weekEnd.value, i)
		const has = completed.value.some(w => isWithinInterval(parseISO(w.date), { start: s, end: e }))
		if (has) streak++
		else if (i === 0) continue
		else break
	}
	return streak
})

// ─── onboarding ───────────────────────────────────────────────────────────────

/** Dismissal is per account, so one user hiding it doesn't hide it for another. */
const dismissKey = computed(() => `onboardingDismissed:${auth.user?.id ?? 'anon'}`)
const noWatchKey = computed(() => `onboardingNoWatch:${auth.user?.id ?? 'anon'}`)
const dismissed = ref(false)
/** "I don't have a watch" — the import step counts as settled, not nagged about. */
const noWatch = ref(false)

function dismissOnboarding() {
	dismissed.value = true
	localStorage.setItem(dismissKey.value, '1')
}

function skipWatchImport() {
	noWatch.value = true
	localStorage.setItem(noWatchKey.value, '1')
}

interface Step {
	key: string
	label: string
	/** Why it's worth doing: what switches on once it's done. */
	why: string
	done: boolean
	to: string
	/** A second, lighter way to do the same step. */
	alt?: { label: string; to?: string; action?: () => void }
}

/**
 * Ordered by payoff, fastest first. Importing watch history fills the running
 * stats, fitness and race predictions in one go; a race is what the plan
 * builder aims at, so it comes before the plan. Every link opens the exact
 * dialog or section — landing at the top of a long page and hunting for the
 * right button is where new people gave up.
 */
const steps = computed<Step[]>(() => [
	{
		key: 'import',
		label: 'Import your watch history',
		why: 'Past runs and rides fill your stats, fitness and race predictions straight away.',
		done: activities.value.length > 0 || noWatch.value,
		to: '/schedule?open=import',
		alt: { label: 'No watch', action: skipWatchImport },
	},
	{
		key: 'goal',
		label: 'Add a race or goal',
		why: 'Sets your training paces and gives a plan something to aim at.',
		done: raceGoals.value.length > 0 || Object.keys(distanceGoals).length > 0,
		to: '/goals?focus=races',
	},
	{
		key: 'plan',
		label: 'Build your plan',
		why: 'A full schedule to race day in one go, or add sessions from ready-made templates.',
		done: workouts.value.length > 0,
		to: '/schedule?open=plan',
		alt: { label: 'Use templates', to: '/templates' },
	},
	{
		key: 'done',
		label: 'Complete your first session',
		why: 'Log how it went and your progress, streak and trends start moving.',
		done: completed.value.length > 0,
		to: '/schedule',
	},
])

const stepsDone = computed(() => steps.value.filter(s => s.done).length)
/** The first unfinished step is the one to do now; it gets the emphasis. */
const nextStepKey = computed(() => steps.value.find(s => !s.done)?.key ?? null)

/**
 * Shown until the checklist is finished or explicitly dismissed. It also
 * disappears once someone has five sessions logged — by then they clearly know
 * their way around and the card is just clutter.
 */
const showOnboarding = computed(() =>
	loaded.value && !dismissed.value && stepsDone.value < steps.value.length && completed.value.length < 5)

/** Nothing done yet: this is someone's first look at the app. */
const firstVisit = computed(() => stepsDone.value === 0)

// ─── today ────────────────────────────────────────────────────────────────────

const todaysWorkouts = computed(() => workouts.value.filter(w => w.date === todayStr.value))

/** "Nothing planned" and "you planned a rest day" are different states. */
const todayState = computed<'empty' | 'rest' | 'sessions'>(() => {
	if (!todaysWorkouts.value.length) return 'empty'
	if (todaysWorkouts.value.every(w => sportOf(w) === 'rest')) return 'rest'
	return 'sessions'
})
/** The run or ride leads the page; the gym sits beside it. */
const daySessions = computed(() => todaysWorkouts.value
	.filter(w => sportOf(w) !== 'rest')
	.sort((a, b) => Number(isDistanceSport(sportOf(b))) - Number(isDistanceSport(sportOf(a)))
		|| (a.isCompleted ?? 0) - (b.isCompleted ?? 0)))

/** What comes after today, for a day with nothing left to do. */
const nextUp = computed(() => {
	const w = workouts.value
		.filter(x => x.date > todayStr.value && x.isCompleted !== 1 && sportOf(x) !== 'rest')
		.sort((a, b) => a.date.localeCompare(b.date))[0]
	if (!w) return null
	const days = differenceInCalendarDays(parseISO(w.date), startOfDay(today.value))
	return { w, when: days === 1 ? 'Tomorrow' : days < 7 ? format(parseISO(w.date), 'EEEE') : format(parseISO(w.date), 'd MMMM') }
})
/** What the plan says until it is done: a second run that day must not lend this one its distance. */
const shownKm = (w: Workout) => (w.isCompleted === 1 ? kmOf(w) : w.distance ?? undefined)
const title = (w: Workout) => w.name.replace(/(\d)\s*x\s*(?=\d)/gi, '$1 × ')

const todayAllDone = computed(() =>
	todaysWorkouts.value.length > 0 && todaysWorkouts.value.every(w => w.isCompleted === 1))

const busyId = ref<number | null>(null)
const busyKind = ref<'complete' | 'file' | null>(null)
const fitInput = ref<HTMLInputElement | null>(null)
const pendingFitWorkout = ref<Workout | null>(null)

async function reload() {
	await loadStats()
	await refreshFitness()
}

/**
 * A gym session's only number is the load lifted, and the gym trends are built
 * from it — so completing one asks for it inline first. Leaving it blank still
 * saves. The same form edits the figure on a session that's already done.
 */
const loadFormId = ref<number | null>(null)
const loadKg = ref<number | null>(null)

function startComplete(w: Workout) {
	if (sportOf(w) !== 'gym') return completeToday(w)
	openLoadForm(w)
}

function openLoadForm(w: Workout) {
	loadFormId.value = w.id
	loadKg.value = w.totalWeightLifted ?? null
	nextTick(() => (document.getElementById(`load-${w.id}`) as HTMLInputElement | null)?.focus())
}

function cancelLoadForm() {
	loadFormId.value = null
	loadKg.value = null
}

function submitLoadForm(w: Workout) {
	return w.isCompleted === 1 ? saveLoad(w, loadKg.value) : completeToday(w, loadKg.value)
}

/** Blank clears the figure — on a done session that's the only way to remove a typo. */
async function saveLoad(w: Workout, kg: number | null) {
	if (busyId.value !== null) return
	busyId.value = w.id
	busyKind.value = 'complete'
	try {
		await db.completeWorkout({ id: w.id, totalWeightLifted: kg != null && kg > 0 ? Math.round(kg) : null })
		cancelLoadForm()
		await reload()
	} catch (e) {
		console.error('Failed to save weight lifted', e)
		message.error("Couldn't save that. Check your connection and try again.")
	} finally {
		busyId.value = null
		busyKind.value = null
	}
}

async function completeToday(w: Workout, kg?: number | null) {
	if (w.isCompleted === 1 || busyId.value !== null) return
	busyId.value = w.id
	busyKind.value = 'complete'
	try {
		const load = kg != null && kg > 0 ? { totalWeightLifted: Math.round(kg) } : {}
		await db.completeWorkout({ id: w.id, isCompleted: 1, ...load })
		cancelLoadForm()
		await reload()
	} catch (e) {
		console.error('Failed to complete workout', e)
		message.error("Couldn't save that. Check your connection and try again.")
	} finally {
		busyId.value = null
		busyKind.value = null
	}
}

/** The circle beside a session: done, not done, or done early. */
async function toggleDone(w: Workout) {
	if (busyId.value !== null) return
	busyId.value = w.id
	busyKind.value = 'complete'
	const update = checkOffUpdate(w, todayStr.value)
	// Show the tick at once; the save and the refetch catch up behind it.
	const before = workouts.value
	workouts.value = before.map(x => (x.id === w.id ? { ...x, ...update } : x))
	try {
		await db.completeWorkout(update)
		if (update.date) message.success(`Nice. ${w.name} moved to today and ticked off.`)
		else if (update.isCompleted) message.success(`${w.name} ticked off.`)
		await reload().catch(e => console.warn('Saved, but could not refresh', e))
	} catch (e) {
		workouts.value = before
		console.error('Failed to toggle workout', e)
		message.error("Couldn't save that. Check your connection and try again.")
	} finally {
		busyId.value = null
		busyKind.value = null
	}
}

const canAttach = (w: Workout) => isDistanceSport(sportOf(w))

function pickFit(w: Workout) {
	if (busyId.value !== null) return
	pendingFitWorkout.value = w
	fitInput.value?.click()
}

async function onFitPicked(e: Event) {
	const file = (e.target as HTMLInputElement).files?.[0]
	if (fitInput.value) fitInput.value.value = ''
	const w = pendingFitWorkout.value
	pendingFitWorkout.value = null
	if (!file || !w) return

	busyId.value = w.id
	busyKind.value = 'file'
	const wasDone = w.isCompleted === 1
	try {
		const imported = await importFitFile(file)
		await db.completeWorkout({ id: w.id, isCompleted: 1, ...fitUpdates(imported) })
		await reload()
		if (imported.duplicate && !imported.activityId) {
			message.warning('That file was already imported but could not be matched automatically.')
		} else if (wasDone) {
			message.success('Recording updated.')
		} else {
			message.success(imported.duplicate
				? 'Completed — linked the existing recording.'
				: 'Completed and linked to your recording.')
		}
	} catch (err: any) {
		const msg = String(err?.message || err)
		// Storage not provisioned is our problem, not something a user can fix.
		message.error(msg.startsWith('MISSING_TABLE')
			? "Activity storage isn't set up on this account yet — let the app owner know."
			: "That file couldn't be read. Make sure it's a .fit, .gpx or .tcx export.")
	} finally {
		busyId.value = null
		busyKind.value = null
	}
}

const todayPace = (w: Workout) => sessionPace(w, {
	currentVdot: currentVdot.value,
	easyHrCap: easyHrCap.value,
	goalFor: (date: string) => {
		const t = targetForDate(date)
		return t ? { vdot: t.neededVdot, distanceM: t.distanceM, name: t.name, terrain: t.terrainFactor } : null
	},
})

const SPORT_ICONS: Record<SportType, Component> = { running: WalkOutline, gym: BarbellOutline, bike: BicycleOutline, rest: FitnessOutline, other: FitnessOutline }
const sportColor = (w: Workout) => getSportColor(sportOf(w))

// ─── this week ────────────────────────────────────────────────────────────────

/** Past and still open: the only time the key needs to explain a dashed tile. */
const weekMissed = computed(() => workouts.value.some(w => w.date >= format(weekStart.value, 'yyyy-MM-dd') && w.date < todayStr.value && w.isCompleted !== 1 && sportOf(w) !== 'rest'))
const weekSessions = computed(() => {
	const planned = workouts.value.filter(w =>
		isWithinInterval(parseISO(w.date), { start: weekStart.value, end: weekEnd.value }) && sportOf(w) !== 'rest')
	const done = planned.filter(w => w.isCompleted === 1)
	return { planned: planned.length, done: done.length }
})

/**
 * Adherence and effort for the week so far. The effort half only appears once
 * there are enough recorded weeks behind it to know what "usual" looks like.
 */
const review = computed(() => weekReview({
	today: today.value,
	efforts: effortPoints.value,
	week: workouts.value
		.filter(w => isWithinInterval(parseISO(w.date), { start: weekStart.value, end: weekEnd.value }))
		.map(w => ({
			date: w.date,
			name: w.name,
			km: w.distance ?? 0,
			done: w.isCompleted === 1,
			actualKm: kmOf(w),
			isRest: sportOf(w) === 'rest',
		})),
}))

/**
 * Fuelling: today's calorie target, and how last week's actually went.
 *
 * Built from the same store the schedule uses, so the number on a calendar cell
 * and the number here can never disagree — they're the same lookup.
 */
const nextRaceDate = computed<string | null>(() =>
	raceGoals.value
		.filter(g => g.date >= todayStr.value)
		.sort((a, b) => a.date.localeCompare(b.date))[0]?.date ?? null)

/** Today's food-diary total; null until loaded or when the diary table is missing. */
const eatenToday = ref<number | null>(null)
const eatenMacros = ref<Macros | null>(null)
/** Last week's diary, averaged over the days that have entries; null when nothing was logged. */
const loggedLastWeek = ref<{ perDay: number; days: number } | null>(null)
// One query covers today and the whole of last week.
const loadEatenToday = () => {
	const from = format(subWeeks(weekStart.value, 1), 'yyyy-MM-dd')
	const lastSunday = format(addDays(weekStart.value, -1), 'yyyy-MM-dd')
	return db.getMealEntries(from, todayStr.value)
		.then(rows => {
			const now = rows.filter(r => r.date === todayStr.value)
			eatenToday.value = now.reduce((s, r) => s + r.kcal, 0)
			eatenMacros.value = now.reduce((s, r) => ({
				proteinG: s.proteinG + (r.protein_g ?? 0), carbsG: s.carbsG + (r.carbs_g ?? 0), fatG: s.fatG + (r.fat_g ?? 0),
			}), { proteinG: 0, carbsG: 0, fatG: 0 })
			const byDay = new Map<string, number>()
			for (const r of rows) if (r.date <= lastSunday) byDay.set(r.date, (byDay.get(r.date) ?? 0) + r.kcal)
			const total = [...byDay.values()].reduce((a, b) => a + b, 0)
			loggedLastWeek.value = byDay.size ? { perDay: total / byDay.size, days: byDay.size } : null
		})
		.catch(() => { eatenToday.value = null; eatenMacros.value = null; loggedLastWeek.value = null })
}

const fuel = useFuelPlan({
	workouts,
	dailyWeights,
	sportOf,
	kmOf,
	recordedOf,
	hillOf,
	goalDate: nextRaceDate,
	today,
})

const { templates: gymTemplates, rows: gymRows } = useGymTemplates()

/** Four numbers for the week, each opening the tab that explains it. */
const weekTiles = computed<WeekTile[]>(() => {
	const week = workouts.value.filter(w =>
		isWithinInterval(parseISO(w.date), { start: weekStart.value, end: endOfDay(weekEnd.value) }))
	const gymWeek = week.filter(w => sportOf(w) === 'gym')
	const gymDone = gymWeek.filter(w => w.isCompleted === 1)
	const sets = Object.values(weeklySets(gymDone, gymTemplates.value, gymRows.value)).reduce((a, b) => a + b, 0)
	const r = review.value
	const share = (done: number, of: number) => (of > 0 ? (done / of) * 100 : null)
	const weighed = [...dailyWeights.value].sort((a, b) => a.date.localeCompare(b.date))
	const first = weighed[0]?.weight, last = weighed[weighed.length - 1]
	const goal = settings.goalWeight
	const left = goal !== null && last ? Math.round((last.weight - goal) * 10) / 10 : null
	const age = last ? differenceInCalendarDays(today.value, parseISO(last.date)) : null
	const out: WeekTile[] = [
		{
			key: 'run', label: 'Running', tab: 'running', color: 'var(--color-running-primary)',
			value: `${fmt(r.completed.km)} km`, note: r.planned.km ? `of ${fmt(r.planned.km)} km planned` : 'nothing planned',
			pct: share(r.completed.km, r.planned.km),
		},
		{
			key: 'gym', label: 'Gym', tab: 'gym', color: 'var(--color-gym-primary)',
			value: `${gymDone.length} of ${gymWeek.length}`, note: `sessions, ${sets} sets done`,
			pct: share(gymDone.length, gymWeek.length),
		},
		{
			key: 'all', label: 'Week', tab: 'fitness', color: 'var(--primary-color)',
			value: `${weekSessions.value.done} of ${weekSessions.value.planned}`,
			note: weekStreak.value > 0 ? `sessions, ${weekStreak.value}-week streak` : 'sessions',
			pct: share(weekSessions.value.done, weekSessions.value.planned),
		},
	]
	if (last) {
		out.push({
			key: 'body', label: 'Weight', tab: 'body', color: 'var(--color-bike-primary)',
			value: `${last.weight} kg`,
			note: age !== null && age > 14 ? `last weighed ${age} days ago` : left === null ? 'latest weigh-in'
				: left > 0.05 ? `${left} kg to your goal` : 'at your goal',
			pct: age !== null && age <= 14 && goal !== null && first > goal ? Math.max(0, ((first - last.weight) / (first - goal)) * 100) : null,
		})
	}
	return out.filter(t => sportTabs.value.some(s => s.key === t.tab) || t.tab === 'fitness' || t.tab === 'body')
})

// ─── race hero ────────────────────────────────────────────────────────────────

const nextRace = computed(() =>
	raceGoals.value
		.filter(g => differenceInCalendarDays(parseISO(g.date), startOfDay(today.value)) >= 0)
		.sort((a, b) => a.date.localeCompare(b.date))[0] || null)

const nextRaceDays = computed(() =>
	nextRace.value ? differenceInCalendarDays(parseISO(nextRace.value.date), startOfDay(today.value)) : null)

const formatRaceDate = (d: string) => format(parseISO(d), 'd MMM yyyy')

const goalRaceSecs = computed(() => nextRace.value?.goal_time_secs ?? null)
const raceIsGoal = computed(() => !!nextRace.value && goal.value?.name === nextRace.value.name && goal.value?.date === nextRace.value.date)

// ─── recent PRs ───────────────────────────────────────────────────────────────

const recentPRs = computed(() => {
	const out: string[] = []
	const weekAgo = addDays(today.value, -7)
	for (const name of ['1 km', '5 km', '10 km', 'Half marathon']) {
		let bestT: number | null = null
		let bestDate: Date | null = null
		for (const a of activities.value) {
			const be = a.best_efforts?.find((b: any) => b.name === name)
			if (be && (bestT === null || be.elapsed_time < bestT)) {
				bestT = be.elapsed_time
				bestDate = new Date(a.start_date_local || a.start_date)
			}
		}
		if (bestT !== null && bestDate && bestDate >= weekAgo) out.push(`New ${name} best — ${fmtTime(bestT)}`)
	}
	return out
})

// ─── activity heatmap & sport mix ─────────────────────────────────────────────

const heatmapWeeks = ref<any[]>([])
const heatmapWrap = ref<HTMLElement | null>(null)

/** The calendar runs oldest → newest, so the interesting end is off-screen to
 *  the right on any viewport too narrow for 12 months. Open on the latest week. */
async function scrollHeatmapToLatest() {
	await nextTick()
	const el = heatmapWrap.value
	if (el) el.scrollLeft = el.scrollWidth
}

function buildHeatmap() {
	const start = startOfWeek(subYears(today.value, 1), { weekStartsOn: 1 })
	const sports = new Map<string, Set<string>>()
	for (const w of completed.value) {
		const set = sports.get(w.date) ?? new Set<string>()
		set.add(sportOf(w))
		sports.set(w.date, set)
	}

	const weeks: any[] = []
	let cursor = start
	let lastMonth = -1
	while (cursor <= today.value) {
		const days = Array.from({ length: 7 }, (_, i) => {
			const d = addDays(cursor, i)
			const ds = format(d, 'yyyy-MM-dd')
			const list = [...(sports.get(ds) ?? [])].sort((a, b) => SPORT_TYPES.indexOf(a as any) - SPORT_TYPES.indexOf(b as any))
			return { dateStr: ds, sports: list, future: d > today.value }
		})
		const m = cursor.getMonth()
		weeks.push({ days, monthLabel: m !== lastMonth ? format(cursor, 'MMM') : '' })
		lastMonth = m
		cursor = addDays(cursor, 7)
	}
	heatmapWeeks.value = weeks
	scrollHeatmapToLatest()
}

/** A day takes its sport's colour; a day with two sports is split corner to corner. */
function heatColor(day: any) {
	if (day.future) return 'transparent'
	const c = (day.sports as string[]).map(sp => `var(--color-${sp}-primary)`)
	if (!c.length) return 'var(--surface-2)'
	return c.length === 1 ? c[0] : `linear-gradient(135deg, ${c[0]} 50%, ${c[1]} 50%)`
}
const heatTitle = (day: any) =>
	`${format(parseISO(day.dateStr), 'EEE d MMM')}: ${day.sports.length ? day.sports.map((sp: SportType) => SPORT_LABELS[sp]).join(' and ') : 'rest'}`

/** The sports that actually appear, for the calendar's key. */
const heatSports = computed(() => SPORT_TYPES.filter(t => t !== 'rest' && completed.value.some(w => sportOf(w) === t)))

async function buildTodayCharts() {
	await nextTick()
	if (tab.value !== 'today') return
	buildHeatmap()
}

// ─── lifecycle ────────────────────────────────────────────────────────────────

async function boot() {
	syncClock()
	dismissed.value = localStorage.getItem(dismissKey.value) === '1'
	noWatch.value = localStorage.getItem(noWatchKey.value) === '1'
	await hydrateSettings()
	loadEatenToday()
	await loadStats()
	await buildTodayCharts()
}

/** A tab left open overnight must not keep calling yesterday "today". */
function onVisible() {
	if (document.visibilityState === 'visible') syncClock()
}

onMounted(() => {
	boot()
	document.addEventListener('visibilitychange', onVisible)
})
onActivated(boot)
onUnmounted(() => document.removeEventListener('visibilitychange', onVisible))

watch(tab, buildTodayCharts)

/** Keeps the chosen tab in view in the scrolling bar, and its page starting at the top. */
const tabbar = ref<HTMLElement | null>(null)
/** The glass themes' sliding highlight, under whichever tab is active. */
const pill = ref({ width: '0', transform: '' })
function placePill() {
	const active = tabbar.value?.querySelector<HTMLElement>('.active')
	if (active) pill.value = { width: `${active.offsetWidth}px`, transform: `translateX(${active.offsetLeft}px)` }
}
// Fires on mount too, and when a new font or theme changes the tabs' width.
useResizeObserver(tabbar, placePill)
watch([tab, tabs], () => {
	const bar = tabbar.value
	const active = bar?.querySelector<HTMLElement>('.active')
	if (!bar || !active) return
	placePill()
	// Instant: a smooth scroll is dropped if the page isn't painting yet.
	bar.scrollLeft = active.offsetLeft - (bar.clientWidth - active.offsetWidth) / 2
}, { immediate: true, flush: 'post' })
const root = ref<HTMLElement | null>(null)
watch(tab, (to, from) => {
	// Home and Progress read as two pages, so each opens at its top.
	if (to === 'today' || from === 'today') root.value?.closest('main')?.scrollTo({ top: 0 })
	const bar = tabbar.value
	const page = bar?.closest('main')
	if (!bar || !page) return
	const stuckAt = bar.getBoundingClientRect().top - page.getBoundingClientRect().top
	if (stuckAt <= 1) bar.nextElementSibling?.scrollIntoView({ block: 'start' })
})
watch(completed, () => { if (tab.value === 'today') buildTodayCharts() })
</script>

<template>
	<div ref="root" class="home-view page">
		<header v-if="tab !== 'today'" class="page-head">
			<h1 class="page-title">Progress</h1>
			<span v-if="weekStreak > 0" class="streak-badge">
				<n-icon :component="FlameOutline" /> {{ weekStreak }}-week streak
			</span>
		</header>

		<!-- First-run checklist. A new account otherwise lands on a page of dashes. -->
		<section v-if="showOnboarding && tab === 'today'" class="onboarding">
			<div class="ob-head">
				<div>
					<h2 v-if="firstVisit">Welcome to Trainlog<span v-if="userName">, {{ userName }}</span></h2>
					<h2 v-else>Get set up</h2>
					<p v-if="firstVisit">
						Plan your training, log what you did, and watch your fitness change. Four steps switch
						everything on.
					</p>
					<p v-else>{{ stepsDone }} of {{ steps.length }} done — each one switches on more of your stats.</p>
				</div>
				<button class="ob-dismiss" @click="dismissOnboarding">Dismiss</button>
			</div>
			<ol class="ob-steps">
				<li v-for="(s, i) in steps" :key="s.key" :class="{ done: s.done, next: s.key === nextStepKey }">
					<span class="ob-check">{{ s.done ? '✓' : i + 1 }}</span>
					<div class="ob-body">
						<div class="ob-line">
							<router-link v-if="!s.done" :to="s.to" class="ob-label">{{ s.label }}</router-link>
							<span v-else class="ob-label">{{ s.label }}</span>
							<template v-if="!s.done && s.alt">
								<span class="ob-or">or</span>
								<router-link v-if="s.alt.to" :to="s.alt.to" class="ob-alt">{{ s.alt.label }}</router-link>
								<button v-else class="ob-alt" @click="s.alt.action?.()">{{ s.alt.label }}</button>
							</template>
						</div>
						<p v-if="!s.done" class="ob-why">{{ s.why }}</p>
					</div>
				</li>
			</ol>
		</section>

		<nav v-if="tab !== 'today'" ref="tabbar" class="tabbar" role="tablist" aria-label="Progress sections">
			<button
				v-for="t in tabs"
				:key="t.key"
				role="tab"
				:aria-selected="tab === t.key"
				:class="{ active: tab === t.key }"
				@click="setTab(t.key)"
			>
				{{ t.label }}
			</button>
			<span class="tab-pill" role="presentation" :style="pill" />
		</nav>

		<!-- ─── Today ─────────────────────────────────────────────────────── -->
		<template v-if="tab === 'today'">
			<!-- First load: the page in its real shape, so nothing moves when the data lands. -->
			<div v-if="!loaded" role="status" aria-label="Loading today">
				<section class="day">
					<Skeleton width="210px" height="1rem" />
					<Skeleton height="330px" radius="var(--radius)" :delay="100" style="margin-top: 12px" />
				</section>
				<Skeleton height="230px" radius="var(--radius)" :delay="180" style="margin-bottom: 16px" />
				<div class="sk-tiles"><Skeleton v-for="i in 4" :key="i" height="104px" radius="var(--radius)" :delay="i * 80" /></div>
			</div>

			<div v-else class="today-content">
			<section class="day" aria-labelledby="day-title">
				<p class="day-when">{{ greeting }}<template v-if="userName">, {{ userName }}</template>. {{ todayLabel }}</p>

				<template v-if="todayState !== 'sessions'">
					<h1 id="day-title" class="ses-name">{{ todayState === 'rest' ? 'Rest day' : 'Nothing planned' }}</h1>
					<p class="day-sub">{{ todayState === 'rest' ? 'Recovery is training too.' : 'A rest day, unless you add something.' }}</p>
					<div v-if="todayState === 'empty'" class="acts">
						<router-link :to="{ name: 'Schedule', query: { open: 'add' } }" class="btn main">Plan a session</router-link>
					</div>
				</template>

				<div v-else class="day-grid" :class="{ two: daySessions.length > 1 }">
					<article v-for="(w, i) in daySessions" :key="w.id" class="ses panel" :class="{ lead: i === 0, slim: i > 0 && w.isCompleted === 1 && sportOf(w) !== 'gym' }" :style="{ '--tag-color': sportColor(w) }">
						<header class="ses-head">
							<n-icon class="ses-icon" :component="SPORT_ICONS[sportOf(w)]" />
							<div class="ses-title">
								<component :is="i === 0 ? 'h1' : 'h2'" :id="i === 0 ? 'day-title' : undefined" class="ses-name">
									<!-- The whole header opens the session. -->
									<router-link :to="`/workout/${w.id}`">{{ title(w) }}</router-link>
								</component>
								<p class="ses-meta">
									<span v-if="w.isCompleted === 1" class="ses-done"><n-icon :component="CheckmarkCircle" /> Done</span>
									<span v-if="shownKm(w)">{{ fmt(shownKm(w)!) }} km</span>
									<span v-if="w.duration">{{ w.duration }} min</span>
									<span v-if="todayPace(w)" class="ses-zone" :title="todayPace(w)!.explain">{{ todayPace(w)!.zone }}</span>
									<span v-if="w.gymType && w.gymType !== w.name">{{ w.gymType }}</span>
									<span v-if="w.isCompleted === 1 && w.totalWeightLifted">{{ w.totalWeightLifted.toLocaleString() }} kg lifted</span>
								</p>
							</div>
							<span class="ses-go" aria-hidden="true"><span>Details</span> <n-icon :component="ChevronForwardOutline" /></span>
						</header>
						<GymExerciseList v-if="sportOf(w) === 'gym'" :workout="w" :history="workouts" brief />
						<SessionPlan v-if="i === 0 || w.isCompleted !== 1" :workout="w" :gym="sportOf(w) === 'gym'" :pace="todayPace(w)?.value" />
					<form
						v-if="loadFormId === w.id"
						class="ts-load"
						@submit.prevent="submitLoadForm(w)"
					>
						<label class="ts-load-lbl" :for="`load-${w.id}`">Total weight lifted</label>
						<div class="ts-load-row">
							<input
								:id="`load-${w.id}`"
								v-model.number="loadKg"
								type="number" min="0" step="any" inputmode="decimal"
								:placeholder="w.isCompleted === 1 ? 'Not logged' : 'Optional'"
								class="ts-load-input"
								@keydown.esc="cancelLoadForm"
							/>
							<span class="ts-load-unit">kg</span>
							<button type="submit" class="btn main" :disabled="busyId !== null">
								{{ busyId === w.id && busyKind === 'complete' ? 'Saving…' : 'Save' }}
							</button>
							<button type="button" class="btn" :disabled="busyId !== null" @click="cancelLoadForm">
								Cancel
							</button>
						</div>
					</form>
					<div class="acts">
						<button
							v-if="w.isCompleted !== 1 && loadFormId !== w.id"
							class="btn main"
							:disabled="busyId !== null"
							@click="startComplete(w)"
						>
							{{ busyId === w.id && busyKind === 'complete' ? 'Saving…' : 'Mark as done' }}
						</button>
						<button
							v-if="w.isCompleted === 1 && loadFormId !== w.id"
							class="btn"
							:disabled="busyId !== null"
							title="Mark as not done"
							@click="toggleDone(w)"
						>
							<span class="ts-file-lbl">Undo</span>
						</button>
						<router-link
							v-if="sportOf(w) === 'gym'"
							class="btn"
							:to="{ path: '/schedule', query: { open: 'log', id: w.id } }"
						>
							<span class="ts-file-lbl">Log sets</span>
						</router-link>
						<button
							v-if="w.isCompleted === 1 && sportOf(w) === 'gym' && loadFormId !== w.id"
							class="btn"
							:disabled="busyId !== null"
							:title="w.totalWeightLifted ? 'Change the weight lifted' : 'Add the weight lifted'"
							@click="openLoadForm(w)"
						>
							<span class="ts-file-lbl">{{ w.totalWeightLifted ? 'Edit kg' : 'Add kg' }}</span>
						</button>
						<button
							v-if="canAttach(w)"
							class="btn"
							:disabled="busyId !== null"
							@click="pickFit(w)"
							:title="w.isCompleted === 1 ? 'Replace or attach a recording' : 'Complete with a .fit/.gpx/.tcx recording'"
						>
							<n-icon :component="CloudUploadOutline" />
							<span class="ts-file-lbl">
								{{ busyId === w.id && busyKind === 'file'
									? 'Importing…'
									: (w.isCompleted === 1 ? 'Change recording' : 'Import from watch') }}
							</span>
						</button>
					</div>
					</article>
				</div>

				<div v-if="nextUp && (todayState !== 'sessions' || todayAllDone)" class="next-up panel" :style="{ '--tag-color': sportColor(nextUp.w) }">
					<h2>{{ nextUp.when }}: <router-link :to="`/workout/${nextUp.w.id}`">{{ title(nextUp.w) }}</router-link></h2>
					<GymExerciseList v-if="sportOf(nextUp.w) === 'gym'" :workout="nextUp.w" :history="workouts" brief />
					<SessionPlan v-else :workout="nextUp.w" :pace="todayPace(nextUp.w)?.value" compact />
				</div>
				<input
					ref="fitInput" type="file" style="display: none"
					accept=".fit,.gpx,.tcx,.gz,application/gzip"
					@change="onFitPicked"
				/>
			</section>

			<div v-if="recentPRs.length" class="pr-banner">
				<span class="pr-banner-ico"><n-icon :component="TrophyOutline" /></span>
				<span v-for="p in recentPRs" :key="p" class="pr-banner-chip">{{ p }}</span>
			</div>

			<section v-if="workouts.length" class="panel week-panel">
				<div class="panel-head">
					<h2>This week</h2>
					<span class="week-count">{{ weekSessions.done }} of {{ weekSessions.planned }} done</span>
					<router-link to="/schedule" class="text-link">Open schedule</router-link>
				</div>
				<WeekChecklist :workouts="workouts" :week-start="weekStart" :today="todayStr" :sport-of="sportOf"
					:km-of="shownKm" :busy-id="busyId" @toggle="toggleDone" />
				<p class="week-key"><span><i class="k-done" />Done</span><span><i class="k-plan" />Planned</span><span v-if="weekMissed"><i class="k-miss" />Not ticked off</span><span class="k-how">Tap a session to open it, or its circle when it's done.</span></p>
				<p class="wr-message">{{ review.message }}</p>
			</section>

			<!-- A new account has nothing but a lone "0 of 0". -->
			<WeekTiles v-if="weekTiles.length > 1" :tiles="weekTiles" />

			<div v-if="ramp.verdict === 'sharp'" class="stat-banner warn">
				<n-icon :component="WarningOutline" />
				<span>{{ ramp.message }}</span>
			</div>

			<!-- The season on the left: where you are now against the race it is all for. Eating on the right. -->
			<div class="board season">
			<div class="board-stack">
			<GoalClimb :today="todayStr" />
			<!-- Only when the next race isn't the goal: the goal has its own graph. -->
			<section v-if="nextRace && !raceIsGoal" class="hero" :class="{ urgent: nextRaceDays !== null && nextRaceDays <= 14 }">
				<div>
					<span class="hero-kicker"><n-icon :component="FlagOutline" /> Next race</span>
					<h2 class="hero-race">{{ nextRace.name }}</h2>
					<p class="hero-sub">{{ formatRaceDate(nextRace.date) }}<template v-if="goalRaceSecs !== null">, goal {{ fmtTime(goalRaceSecs) }}</template></p>
				</div>
				<div class="hero-count">
					<span class="hero-days mono"><CountUp :value="nextRaceDays ?? ''" /></span>
					<span class="hero-days-lbl">days to go</span>
				</div>
			</section>
			<RacePlanCard
				v-if="nextRace?.distance_km && nextRaceDays !== null"
				:race="nextRace"
				:current-vdot="nowVdot"
				:days-out="nextRaceDays"
			/>
			<section v-if="completed.length" class="panel stat-card">
				<div class="panel-head"><h2>Consistency</h2><span class="week-count">last 12 months</span></div>
				<div class="heatmap-wrap" ref="heatmapWrap">
					<div class="heatmap">
						<div class="hm-days">
							<span></span>
							<span v-for="(d, i) in ['M', 'T', 'W', 'T', 'F', 'S', 'S']" :key="i">{{ d }}</span>
						</div>
						<div class="hm-weeks">
							<div v-for="(week, wi) in heatmapWeeks" :key="wi" class="hm-col">
								<span class="hm-month">{{ week.monthLabel }}</span>
								<div
									v-for="(day, di) in week.days"
									:key="di"
									class="hm-cell"
									:style="{ background: heatColor(day) }"
									:title="heatTitle(day)"
								></div>
							</div>
						</div>
					</div>
				</div>
				<div class="hm-legend">
					<span v-for="sp in heatSports" :key="sp"><i :style="{ background: `var(--color-${sp}-primary)` }"></i>{{ SPORT_LABELS[sp] }}</span>
					<span class="hm-streak">{{ weekStreak }}-week streak</span>
				</div>
			</section>

			</div>
			<div class="board-stack">
			<section class="panel today-card">
				<div class="panel-head"><h2>Food today</h2><router-link to="/food" class="text-link">Open diary</router-link></div>
				<FuelDayCard
					strip
					:day="fuel.todayFuel.value"
					:blocked="fuel.blocked.value"
					:eaten-kcal="eatenToday"
				/>
			</section>
			<!-- Last week, graded. Weight and training together, because a shallow
			     deficit is usually a missed long run rather than a dietary failure. -->
			<section v-if="fuel.lastWeek.value || fuel.blocked.value" class="panel review-panel">
				<WeekFuelReview
					:review="fuel.lastWeek.value"
					:trend="fuel.trend.value"
					:blocked="fuel.blocked.value"
					:logged="loggedLastWeek"
					title="Last week"
					brief
				/>
			</section>
			<section v-if="completed.length" class="panel recent-panel">
				<div class="panel-head"><h2>Recent sessions</h2></div>
					<router-link
						v-for="w in recentActivities"
						:key="w.id"
						:to="`/workout/${w.id}`"
						class="recent-row"
					>
						<span class="recent-dot" :style="{ background: sportColor(w) }"></span>
						<span class="recent-name">{{ w.name }}</span>
						<span class="recent-date">{{ format(parseISO(w.date), 'EEE d MMM') }}</span>
						<n-icon class="recent-chev" :component="ChevronForwardOutline" />
					</router-link>
			</section>
			</div>
			</div>

			<EmptyState
				v-if="!completed.length"
				:icon="WalkOutline"
				title="Nothing completed yet"
				body="Once you finish your first session, your consistency calendar and recent sessions appear here — and Progress starts tracking how you're doing."
				action-label="Go to schedule"
				action-to="/schedule"
			/>
			</div>
		</template>

		<ProgressTab v-else-if="tab === 'progress'" :macros="fuel.todayFuel.value?.macros ?? null" :eaten="eatenMacros" />
		<FitnessTab v-else-if="tab === 'fitness'" />
		<RunningTab v-else-if="tab === 'running'" />
		<GymTab v-else-if="tab === 'gym'" />
		<BikeTab v-else-if="tab === 'bike'" />
		<BodyTab v-else-if="tab === 'body'" :macros="fuel.todayFuel.value?.macros ?? null" :eaten="eatenMacros" />
	</div>
</template>

<style scoped>
.streak-badge {
	display: inline-flex; align-items: center; gap: 6px;
	background: var(--warning-soft); color: var(--warning-color);
	padding: 7px 12px; border-radius: 999px; font-size: 0.8rem; font-weight: 600;
}

/* Onboarding */
.onboarding {
	background: var(--surface-color); box-shadow: var(--shadow-card);
	border: 1px solid var(--border-strong);
	border-radius: var(--radius);
	padding: 15px 17px;
	margin-bottom: 16px;
}
.ob-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.ob-head h2 { font-size: 0.96rem; font-weight: 600; font-family: var(--font-family); margin: 0; }
.ob-head p { margin: 3px 0 0; font-size: 0.8rem; color: var(--text-secondary); }
.ob-dismiss {
	background: none; border: none; cursor: pointer; padding: 2px 4px;
	font-family: inherit; font-size: 0.78rem; color: var(--text-muted);
}
.ob-dismiss:hover { color: var(--text-secondary); }
.ob-steps {
	list-style: none; margin: 14px 0 0; padding: 0;
	display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px;
}
@media (max-width: 900px) { .ob-steps { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 520px) { .ob-steps { grid-template-columns: 1fr; } }
.ob-steps li {
	display: flex; align-items: flex-start; gap: 9px;
	padding: 10px 11px; border-radius: var(--radius-sm);
	background: var(--surface-2); border: 1px solid transparent;
	font-size: 0.83rem;
}
.ob-steps li.next { border-color: var(--primary-color); background: var(--primary-soft); }
.ob-steps li.done { color: var(--text-muted); background: transparent; }
.ob-check {
	display: inline-flex; align-items: center; justify-content: center;
	width: 19px; height: 19px; border-radius: 50%;
	border: 1.5px solid var(--border-strong);
	font-size: 0.74rem; font-weight: 600; color: var(--text-muted); flex-shrink: 0;
}
.ob-steps li.next .ob-check { border-color: var(--primary-color); color: var(--primary-color); }
.ob-steps li.done .ob-check { border-color: var(--success-color); background: var(--success-soft); color: var(--success-color); }
.ob-body { min-width: 0; }
.ob-line { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 6px; }
.ob-label { font-weight: 600; }
a.ob-label { color: var(--text-color); }
.ob-steps li.next a.ob-label { color: var(--primary-color); }
a.ob-label:hover { text-decoration: underline; }
.ob-or { font-size: 0.74rem; color: var(--text-muted); }
.ob-alt {
	background: none; border: none; padding: 0; cursor: pointer;
	font-family: inherit; font-size: 0.76rem; color: var(--text-secondary);
	text-decoration: underline; text-underline-offset: 2px;
}
.ob-alt:hover { color: var(--text-color); }
.ob-why { margin: 3px 0 0; font-size: 0.76rem; line-height: 1.45; color: var(--text-muted); }

/* Tabs stay with you while a page of graphs scrolls under them. */
.home-view .tabbar { position: sticky; top: 8px; z-index: 20; }
.home-view .tabbar button { flex-shrink: 0; min-height: 44px; }
.home-view .tabbar ~ * { scroll-margin-top: 56px; }

.panel {
	background: var(--surface-color);
	border: 1px solid var(--card-edge);
	border-radius: var(--radius);
	box-shadow: var(--shadow-card);
}

/* Today: a card per session, side by side, so the day fits on the first screen. */
.day { padding: clamp(0px, 0.8vw, 10px) 0 16px; }
.day-when { margin: 0; font-size: clamp(0.95rem, 1.2vw, 1.05rem); font-weight: 600; color: var(--text-secondary); }
.ses-name { font-weight: 800; font-stretch: 114%; letter-spacing: -0.05em; line-height: 1; text-wrap: balance; }
.ses-name a { color: inherit; }
.ses-name a:hover { color: var(--primary-color); }
h1.ses-name { margin: 8px 0 10px; font-size: clamp(1.9rem, 3.4vw, 2.7rem); }
h1.ses-name:has(a), h2.ses-name { margin: 0 0 4px; font-size: 1.5rem; letter-spacing: -0.04em; }
.day-sub { margin: 0; font-size: 1.1rem; color: var(--text-secondary); }
.day-grid { display: grid; gap: 14px; margin-top: 12px; }
.day-grid .ses { display: flex; flex-direction: column; min-width: 0; box-sizing: border-box; }
@media (min-width: 900px) { .day-grid.two { grid-template-columns: repeat(5, minmax(0, 1fr)); } .day-grid.two .lead { grid-column: span 3; } .day-grid.two .ses:not(.lead, .slim) { grid-column: span 2; } }
/* Finished and nothing left to read: one line, after what is still to do. */
.ses.panel.slim { order: 1; grid-column: 1 / -1; flex-flow: row wrap; align-items: center; gap: 6px 18px; padding: 8px 10px 8px 20px; }
.slim .ses-head { flex: 1 1 300px; margin: 0; padding: 4px; background: none; color: var(--text-color); }
.slim .ses-icon { color: var(--tag-color); font-size: 1.4rem; }
.slim .ses-title { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 16px; }
.slim .ses-done { color: var(--success-color); }
.slim .ses-go { background: none; color: var(--text-secondary); }
.slim .ses-name.ses-name { margin: 0; font-size: 1.1rem; }
.slim .acts { margin: 0 0 0 auto; padding: 0; }
.ses-meta { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 0; font-size: 0.95rem; font-weight: 600; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
.ses-zone { position: relative; z-index: 1; cursor: help; text-decoration: underline dotted; text-underline-offset: 4px; }
/* The top of a session card is its sport, and the way in. */
.ses-head { --ink: var(--background-color); position: relative; display: flex; align-items: center; gap: 13px; margin: calc(var(--py) * -1) calc(var(--px) * -1) 14px; padding: 13px 14px 13px var(--px); border-radius: calc(var(--radius) - 1px) calc(var(--radius) - 1px) 0 0; background: linear-gradient(100deg, var(--tag-color), color-mix(in srgb, var(--tag-color) 82%, var(--text-color))); color: var(--ink); transition: filter 0.15s; }
.ses-head:hover { filter: brightness(1.07); }
.ses-head :is(.ses-name, .ses-name a, .ses-meta, .ses-done) { color: inherit; }
.ses-head .ses-name a::after { content: ''; position: absolute; inset: 0; }
.ses-title { flex: 1; min-width: 0; }
.ses-icon { flex-shrink: 0; font-size: 1.75rem; }
.ses-go { display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; min-height: 34px; padding: 0 9px 0 14px; border-radius: 99px; background: var(--ink); color: var(--text-color); font-size: 0.86rem; font-weight: 700; }
.ses-go .n-icon { transition: transform 0.2s; }
.ses-head:hover .ses-go .n-icon { transform: translateX(3px); }
@media (max-width: 480px) { .ses-go { min-height: 36px; padding: 0 11px; } .ses-go span { display: none; } }
.ses-done { display: inline-flex; align-items: center; gap: 6px; color: var(--success-color); }
.ses.panel { --px: 20px; --py: 18px; padding: var(--py) var(--px); }
.ses .sp { margin-top: 12px; }
.ses :deep(.sp-in) { gap: 12px; }
.ses :deep(.sg) { --h: 112px; }
.next-up { margin-top: 14px; padding: 16px 20px; }
.next-up h2 { font-size: 1.1rem; }
.next-up h2 a { color: inherit; }
.acts { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; padding-top: 16px; }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 46px; padding: 0 20px; box-sizing: border-box; border: 0; border-radius: 23px; background: var(--surface-elevated); box-shadow: var(--shadow-btn); color: var(--text-color); font: 650 0.95rem var(--font-family); cursor: pointer; transition: transform 0.1s, background 0.15s; }
.btn.main { background: var(--primary-fill); color: var(--on-primary); font-weight: 750; }
.btn:hover { background: color-mix(in srgb, var(--surface-elevated) 86%, var(--text-color)); }
.btn.main:hover { background: var(--primary-fill-hover); }
.btn:active { transform: translateY(2px); }
.btn:disabled { opacity: 0.55; cursor: default; }
.ses.panel .btn { min-height: 42px; padding: 0 16px; font-size: 0.9rem; }
.ts-load { margin-top: 16px; display: flex; flex-direction: column; gap: 6px; }
.ts-load-lbl { font-size: 0.86rem; font-weight: 600; color: var(--text-secondary); }
.ts-load-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ts-load-input {
	width: 120px; height: 42px; box-sizing: border-box; padding: 0 12px; border-radius: var(--radius-sm);
	border: 1px solid var(--border-strong); background: var(--surface-2);
	color: var(--text-color); font: 600 1rem var(--font-family);
}
.ts-load-input:focus { outline: none; border-color: var(--primary-color); }
.ts-load-unit { font-size: 0.86rem; color: var(--text-muted); margin-right: 4px; }
.sk-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
.today-card { padding: 16px 20px; }
.board { margin-bottom: 16px; }
.season, .season .board-stack { gap: 16px; }
/* One column: what you eat today comes before the season. */
@media (max-width: 1079px) { .season { grid-template-columns: minmax(0, 1fr); } .season .board-stack { display: contents; } .season .today-card { order: -1; } }
@media (min-width: 1080px) { .season { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); } }
.season .board-stack > * { margin-bottom: 0; }
.pr-banner { animation: pr-pop 0.5s cubic-bezier(0.2, 1.6, 0.4, 1) both; }
@keyframes pr-pop { from { transform: scale(0.96); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .pr-banner { animation: none; } }

/* Race hero */
.hero {
	display: flex; justify-content: space-between; align-items: center; gap: 18px;
	flex-wrap: wrap; padding: 17px 19px; margin-bottom: 14px;
	background: var(--surface-color); box-shadow: var(--shadow-card);
	border: 1px solid var(--card-edge); border-radius: var(--radius);
}
.hero.urgent { border-color: var(--primary-color); }
.hero-kicker {
	display: inline-flex; align-items: center; gap: 6px;
	font-size: 0.72rem;  color: var(--text-muted);
}
.hero-race { font-size: 1.25rem; margin: 5px 0 2px; }
.hero-sub { margin: 0; font-size: 0.82rem; color: var(--text-secondary); }
.hero-count { display: flex; flex-direction: column; align-items: flex-end; }
.hero-days { font-size: 2.3rem; font-weight: 700; line-height: 1; color: var(--text-color); }
.hero-days-lbl { font-size: 0.72rem; color: var(--text-muted);  }
/* PR banner */
.pr-banner {
	display: flex; align-items: center; gap: 9px; flex-wrap: wrap;
	padding: 10px 14px; margin-bottom: 14px;
	background: var(--success-soft); border-radius: var(--radius);
}
.pr-banner-ico { color: var(--success-color); display: flex; }
.pr-banner-chip { font-size: 0.79rem; font-weight: 600; color: var(--success-color); }

/* This week */
.week-panel, .review-panel { padding: 16px 20px; }
.week-panel { margin-bottom: 16px; }

.wr-message {
	margin: 10px 0 0;
	font-size: 0.92rem;
	line-height: 1.5;
	color: var(--text-secondary);
}
.week-key { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 18px; margin: 14px 0 0; font-size: 0.86rem; font-weight: 600; color: var(--text-secondary); }
.week-key span { display: inline-flex; align-items: center; gap: 7px; }
.week-key i { width: 20px; height: 13px; box-sizing: border-box; border-radius: 4px; border: 2px solid var(--color-running-primary); }
.week-key .k-done { background: var(--color-running-primary); }
.week-key .k-plan { background: color-mix(in srgb, var(--color-running-primary) 26%, transparent); }
.week-key .k-miss { border: 2px dashed var(--text-muted); }
.k-how { font-weight: 500; color: var(--text-muted); }
.panel-head { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.panel-head h2 { font-size: 1.15rem; }
.week-count { font-size: 0.9rem; color: var(--text-muted); }
.panel-head .text-link { margin-left: auto; }

/* Heatmap */
.stat-card { padding: 16px 20px; }
.heatmap-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain; }
.heatmap { display: flex; gap: 4px; min-width: max-content; }
.hm-days { display: flex; flex-direction: column; gap: 2px; padding-top: 15px; }
.hm-days span { height: 9px; font-size: 0.6rem; color: var(--text-muted); line-height: 9px; }
.hm-weeks { display: flex; gap: 2px; }
.hm-col { display: flex; flex-direction: column; gap: 2px; }
.hm-month { height: 12px; font-size: 0.58rem; color: var(--text-muted); white-space: nowrap; }
.hm-cell { width: 9px; height: 9px; border-radius: 2px; }
.hm-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin-top: 10px; font-size: 0.76rem; color: var(--text-secondary); }
.hm-legend span { display: inline-flex; align-items: center; gap: 5px; }
.hm-legend i { width: 11px; height: 11px; border-radius: 3px; display: inline-block; }
.hm-streak { margin-left: auto; font-weight: 600; color: var(--warning-color); }

/* Mix + recent */
.recent-panel { padding: 16px 8px 8px; }
.recent-panel .panel-head { margin: 0 12px 4px; }
.recent-head { margin: 8px 12px 4px; font-size: 0.72rem; font-weight: 600; font-family: var(--font-family);  color: var(--text-muted); }
.recent-row {
	display: flex; align-items: center; gap: 10px;
	padding: 7px 12px; border-radius: var(--radius-sm); text-decoration: none;
}
.recent-row:hover { background: var(--surface-hover); }
.recent-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.recent-name {
	flex: 1; min-width: 0; font-size: 0.92rem; font-weight: 600; color: var(--text-color);
	overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.recent-date { font-size: 0.84rem; color: var(--text-muted); white-space: nowrap; }
.recent-chev { color: var(--text-muted); flex-shrink: 0; }

/* The real cards arrive with a short fade rather than a hard swap. */
.today-content { animation: today-in 0.28s ease-out; }
@keyframes today-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
@media (max-width: 520px) { .today-card, .week-panel, .review-panel, .stat-card { padding: 16px; } .ses.panel { --px: 16px; --py: 16px; } .recent-row:nth-of-type(n + 4) { display: none; } }
</style>
