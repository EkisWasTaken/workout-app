<script setup lang="ts">
/**
 * Home: today's training, then progress broken out by sport.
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
import { NIcon, useMessage } from 'naive-ui'
import {
	AddOutline, ChevronForwardOutline, CloudUploadOutline,
	FlagOutline, FlameOutline, TrophyOutline, WalkOutline, WarningOutline,
} from '@vicons/ionicons5'
import {
	addDays, differenceInCalendarDays, format, isWithinInterval, parseISO,
	startOfDay, startOfWeek, endOfWeek, subWeeks, subYears,
} from 'date-fns'
// Only one sport tab is ever on screen, and each drags in its own charts — so
// they load on demand rather than bloating the initial bundle.
const FitnessTab = defineAsyncComponent(() => import('./home/FitnessTab.vue'))
const RunningTab = defineAsyncComponent(() => import('./home/RunningTab.vue'))
const GymTab = defineAsyncComponent(() => import('./home/GymTab.vue'))
const BikeTab = defineAsyncComponent(() => import('./home/BikeTab.vue'))
const BodyTab = defineAsyncComponent(() => import('./home/BodyTab.vue'))
const DonutChart = defineAsyncComponent(() => import('@/components/charts/DonutChart.vue'))
import EmptyState from '@/components/stats/EmptyState.vue'
import RacePlanCard from '@/components/RacePlanCard.vue'
import WeekChecklist from '@/components/home/WeekChecklist.vue'
import WeekTiles, { type WeekTile } from '@/components/home/WeekTiles.vue'
const GoalClimb = defineAsyncComponent(() => import('@/components/home/GoalClimb.vue'))
import { checkOffUpdate } from '@/utils/home'
import { weeklySets } from '@/utils/gym'
import { useGymTemplates } from '@/gymTemplates'
import SectionHead from '@/components/stats/SectionHead.vue'
import Skeleton from '@/components/Skeleton.vue'
import { db } from '@/db'
import { auth } from '@/auth'
import { refreshFitness, currentVdot } from '@/fitness'
import { hydrateSettings, settings, targetForDate, distanceGoals, easyHrCap } from '@/settings'
import { getSportColor, isDistanceSport, noteSteps, SPORT_LABELS, SPORT_TYPES } from '@/utils/workouts'
import GymExerciseList from '@/components/gym/GymExerciseList.vue'
import { parseExercises } from '@/utils/gym'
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

type TabKey = 'today' | 'fitness' | 'running' | 'gym' | 'bike' | 'body'

const tabs = computed(() => [
	{ key: 'today' as TabKey, label: 'Today' },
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
	router.replace({ query: { ...route.query, tab: key === 'today' ? undefined : key } })
}

// ─── header ───────────────────────────────────────────────────────────────────

const userName = computed(() => settings.userName)

const greeting = computed(() => {
	const h = today.value.getHours()
	if (h < 12) return 'Good morning'
	if (h < 18) return 'Good afternoon'
	return 'Good evening'
})
const todayLabel = computed(() => format(today.value, 'EEEE, d MMMM'))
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

const sportColor = (w: Workout) => getSportColor(sportOf(w))
/** A gym list is drawn as exercises, so only the prose around it stays as bullets. */
const sessionSteps = (w: Workout) => {
	const parsed = sportOf(w) === 'gym' ? parseExercises(w.notes) : null
	return noteSteps(parsed && parsed.exercises.length >= 3 ? { ...w, notes: parsed.notes } : w)
}

// ─── this week ────────────────────────────────────────────────────────────────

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
/** Last week's diary, averaged over the days that have entries; null when nothing was logged. */
const loggedLastWeek = ref<{ perDay: number; days: number } | null>(null)
// One query covers today and the whole of last week.
const loadEatenToday = () => {
	const from = format(subWeeks(weekStart.value, 1), 'yyyy-MM-dd')
	const lastSunday = format(addDays(weekStart.value, -1), 'yyyy-MM-dd')
	return db.getMealEntries(from, todayStr.value)
		.then(rows => {
			eatenToday.value = rows.filter(r => r.date === todayStr.value).reduce((s, r) => s + r.kcal, 0)
			const byDay = new Map<string, number>()
			for (const r of rows) if (r.date <= lastSunday) byDay.set(r.date, (byDay.get(r.date) ?? 0) + r.kcal)
			const total = [...byDay.values()].reduce((a, b) => a + b, 0)
			loggedLastWeek.value = byDay.size ? { perDay: total / byDay.size, days: byDay.size } : null
		})
		.catch(() => { eatenToday.value = null; loggedLastWeek.value = null })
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
			pct: goal !== null && first > goal ? Math.max(0, ((first - last.weight) / (first - goal)) * 100) : null,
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
	const counts = new Map<string, number>()
	for (const w of completed.value) counts.set(w.date, (counts.get(w.date) || 0) + 1)

	const weeks: any[] = []
	let cursor = start
	let lastMonth = -1
	while (cursor <= today.value) {
		const days = Array.from({ length: 7 }, (_, i) => {
			const d = addDays(cursor, i)
			const ds = format(d, 'yyyy-MM-dd')
			return { dateStr: ds, value: counts.get(ds) || 0, future: d > today.value }
		})
		const m = cursor.getMonth()
		weeks.push({ days, monthLabel: m !== lastMonth ? format(cursor, 'MMM') : '' })
		lastMonth = m
		cursor = addDays(cursor, 7)
	}
	heatmapWeeks.value = weeks
	scrollHeatmapToLatest()
}

function heatColor(day: any) {
	if (day.future) return 'transparent'
	if (!day.value) return 'var(--surface-2)'
	const intensity = Math.min(day.value / 3, 1)
	return `color-mix(in srgb, var(--color-running-primary) ${Math.round((0.3 + intensity * 0.7) * 100)}%, transparent)`
}

const mixSlices = computed(() =>
	SPORT_TYPES
		.filter(t => t !== 'rest')
		.map(t => ({
			label: SPORT_LABELS[t],
			value: completed.value.filter(w => sportOf(w) === t).length,
			color: `var(--color-${t}-primary)`,
		}))
		.filter(s => s.value > 0))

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
watch([tab, tabs], () => {
	const bar = tabbar.value
	const active = bar?.querySelector<HTMLElement>('.active')
	if (!bar || !active) return
	// Instant: a smooth scroll is dropped if the page isn't painting yet.
	bar.scrollLeft = active.offsetLeft - (bar.clientWidth - active.offsetWidth) / 2
}, { immediate: true, flush: 'post' })
watch(tab, () => {
	const bar = tabbar.value
	const page = bar?.closest('main')
	if (!bar || !page) return
	const stuckAt = bar.getBoundingClientRect().top - page.getBoundingClientRect().top
	if (stuckAt <= 1) bar.nextElementSibling?.scrollIntoView({ block: 'start' })
})
watch(completed, () => { if (tab.value === 'today') buildTodayCharts() })
</script>

<template>
	<div class="home-view page">
		<header class="page-head home-header">
			<div>
				<h1 class="page-title">{{ greeting }}<span v-if="userName">, {{ userName }}</span></h1>
				<p class="subgreeting">{{ todayLabel }}</p>
			</div>
			<div class="header-actions">
				<span v-if="weekStreak > 0" class="streak-badge">
					<n-icon class="flame" :component="FlameOutline" /> {{ weekStreak }}-week streak
				</span>
				<router-link :to="{ name: 'Schedule', query: { open: 'add' } }" class="primary-btn">
					<n-icon :component="AddOutline" /> Plan a session
				</router-link>
			</div>
		</header>

		<!-- First-run checklist. A new account otherwise lands on a page of dashes. -->
		<section v-if="showOnboarding" class="onboarding">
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

		<nav ref="tabbar" class="tabbar" role="tablist">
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
		</nav>

		<!-- ─── Today ─────────────────────────────────────────────────────── -->
		<template v-if="tab === 'today'">
			<!-- First load: every card in its real shape, so the page reads as
			     loading at a glance and nothing moves when the data lands. -->
			<div v-if="!loaded" class="today-skeleton" role="status" aria-label="Loading today">
				<div class="board">
					<div class="board-stack">
						<section class="panel today-card">
							<div class="today-head">
								<Skeleton width="64px" height="1.05rem" />
							</div>
							<div class="sk-session">
								<Skeleton width="8px" height="8px" radius="50%" />
								<div class="sk-col">
									<Skeleton width="46%" height="0.95rem" :delay="80" />
									<div class="sk-row">
										<Skeleton width="54px" height="1.3rem" radius="999px" :delay="160" />
										<Skeleton width="62px" height="1.3rem" radius="999px" :delay="200" />
										<Skeleton width="96px" height="1.3rem" radius="999px" :delay="240" />
									</div>
								</div>
								<Skeleton width="84px" height="2rem" :delay="120" />
							</div>
							<div class="sk-fuel">
								<Skeleton width="34%" height="0.8rem" :delay="300" />
								<Skeleton width="22%" height="0.8rem" :delay="340" />
							</div>
						</section>

						<section class="panel week-panel">
							<div class="panel-head">
								<Skeleton width="80px" height="1.05rem" />
							</div>
							<div class="week-review">
								<div v-for="i in 3" :key="i" class="wr-stat">
									<Skeleton :width="i === 3 ? '60%' : '72px'" height="1.25rem" :delay="i * 100" />
									<Skeleton width="64px" height="0.66rem" :delay="i * 100" />
								</div>
							</div>
							<Skeleton width="78%" height="0.8rem" :delay="200" />
							<div class="week-strip sk-week">
								<div v-for="i in 7" :key="i" class="day-col">
									<Skeleton width="22px" height="0.62rem" :delay="i * 60" />
									<Skeleton height="52px" :delay="i * 60" />
								</div>
							</div>
						</section>
					</div>

					<div class="board-stack">
						<section class="hero hero-empty sk-hero">
							<div class="sk-col">
								<Skeleton width="76px" height="0.72rem" />
								<Skeleton width="180px" height="1.35rem" :delay="80" />
								<Skeleton width="120px" height="0.8rem" :delay="160" />
							</div>
							<div class="hero-count">
								<Skeleton width="56px" height="2.3rem" :delay="120" />
							</div>
						</section>
						<section class="panel race-plan-ghost">
							<Skeleton width="38%" height="1.05rem" />
							<div class="rpg-keys">
								<div v-for="i in 3" :key="i" class="rpg-key">
									<Skeleton width="50%" height="0.66rem" :delay="i * 120" />
									<Skeleton width="72%" height="1.3rem" :delay="i * 120" />
								</div>
							</div>
							<Skeleton v-for="i in 5" :key="'r' + i" height="0.85rem" :delay="i * 90" />
						</section>
					</div>
				</div>

				<div class="sk-section"><Skeleton width="110px" height="0.95rem" /></div>
				<section class="panel stat-card">
					<Skeleton height="112px" />
				</section>

				<div class="sk-section"><Skeleton width="110px" height="0.95rem" :delay="100" /></div>
				<section class="mix-row">
					<div class="panel stat-card mix-card sk-donut">
						<Skeleton width="150px" height="150px" radius="50%" :delay="150" />
					</div>
					<div class="panel recent-panel">
						<div v-for="i in 6" :key="i" class="recent-row">
							<Skeleton width="7px" height="7px" radius="50%" :delay="i * 70" />
							<Skeleton :width="`${70 - (i % 3) * 12}%`" height="0.84rem" :delay="i * 70" />
							<Skeleton width="68px" height="0.74rem" :delay="i * 70" />
						</div>
					</div>
				</section>
			</div>

			<div v-else class="today-content">
		<div v-if="recentPRs.length" class="pr-banner">
			<span class="pr-banner-ico"><n-icon :component="TrophyOutline" /></span>
			<span v-for="p in recentPRs" :key="p" class="pr-banner-chip">{{ p }}</span>
		</div>

		<!-- The goal and the week lead. On a phone today's session comes first. -->
		<div class="overview">
			<GoalClimb :today="todayStr" />
			<WeekTiles :tiles="weekTiles" />
		</div>
			<!-- The day and its week on the left, the race they build towards on the
			     right. Neither column is wide enough to earn a full row on a laptop. -->
			<div class="board">
			<div class="board-stack">
			<section class="panel today-card">
				<div class="today-head">
					<h2>Today</h2>
					<span v-if="todayAllDone" class="today-status done">All done ✓</span>
					<span v-else-if="todayState === 'rest'" class="today-status rest">Rest day</span>
				</div>

				<p v-if="todayState === 'rest'" class="today-note">Rest day on the plan. Recovery is training.</p>
				<div v-else-if="todayState === 'empty'" class="today-empty">
					<p class="today-note">Nothing planned. A rest day, unless you add something.</p>
					<router-link to="/schedule" class="text-link">Add a session →</router-link>
				</div>

				<div v-else class="today-sessions">
					<div
						v-for="w in todaysWorkouts"
						:key="w.id"
						class="today-session"
						:class="{ done: w.isCompleted === 1, editing: loadFormId === w.id }"
					>
						<span class="ts-dot" :style="{ background: sportColor(w) }"></span>
						<div class="ts-body">
							<div class="ts-top">
								<router-link :to="`/workout/${w.id}`" class="ts-name">{{ w.name }}</router-link>
								<span class="ts-sport">{{ SPORT_LABELS[sportOf(w)] }}</span>
								<span v-if="w.isCompleted === 1" class="ts-done">✓</span>
							</div>
							<div class="ts-pills">
								<span v-if="kmOf(w)" class="ts-pill">{{ fmt(kmOf(w)!) }} km</span>
								<span v-if="w.duration" class="ts-pill">{{ w.duration }} min</span>
								<span
									v-if="todayPace(w)"
									class="ts-pill pace mono"
									:class="'basis-' + todayPace(w)!.basis"
									:title="todayPace(w)!.explain"
								>
									{{ todayPace(w)!.zone }} · {{ todayPace(w)!.value
									}}<template v-if="todayPace(w)!.basis !== 'planned'">/km</template>
								</span>
								<span v-if="w.gymType" class="ts-pill">{{ w.gymType }}</span>
								<span v-if="w.isCompleted === 1 && w.totalWeightLifted" class="ts-pill mono">
									{{ w.totalWeightLifted.toLocaleString() }} kg lifted
								</span>
							</div>
							<GymExerciseList v-if="sportOf(w) === 'gym'" :workout="w" :history="workouts" />
							<ul v-if="sessionSteps(w).length" class="ts-steps">
								<li v-for="(step, i) in sessionSteps(w)" :key="i">{{ step }}</li>
							</ul>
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
									<button type="submit" class="ts-complete" :disabled="busyId !== null">
										{{ busyId === w.id && busyKind === 'complete' ? 'Saving…' : 'Save' }}
									</button>
									<button type="button" class="ts-file" :disabled="busyId !== null" @click="cancelLoadForm">
										Cancel
									</button>
								</div>
							</form>
						</div>
						<div class="ts-actions">
							<button
								v-if="w.isCompleted !== 1 && loadFormId !== w.id"
								class="ts-complete"
								:disabled="busyId !== null"
								@click="startComplete(w)"
							>
								{{ busyId === w.id && busyKind === 'complete' ? 'Saving…' : 'Complete' }}
							</button>
							<button
								v-if="w.isCompleted === 1 && loadFormId !== w.id"
								class="ts-file"
								:disabled="busyId !== null"
								title="Mark as not done"
								@click="toggleDone(w)"
							>
								<span class="ts-file-lbl">Undo</span>
							</button>
							<router-link
								v-if="sportOf(w) === 'gym'"
								class="ts-file"
								:to="{ path: '/schedule', query: { open: 'log', id: w.id } }"
							>
								<span class="ts-file-lbl">Log sets</span>
							</router-link>
							<button
								v-if="w.isCompleted === 1 && sportOf(w) === 'gym' && loadFormId !== w.id"
								class="ts-file"
								:disabled="busyId !== null"
								:title="w.totalWeightLifted ? 'Change the weight lifted' : 'Add the weight lifted'"
								@click="openLoadForm(w)"
							>
								<span class="ts-file-lbl">{{ w.totalWeightLifted ? 'Edit kg' : 'Add kg' }}</span>
							</button>
							<button
								v-if="canAttach(w)"
								class="ts-file"
								:disabled="busyId !== null"
								@click="pickFit(w)"
								:title="w.isCompleted === 1 ? 'Replace or attach a recording' : 'Complete with a .fit/.gpx/.tcx recording'"
							>
								<n-icon :component="CloudUploadOutline" />
								<span class="ts-file-lbl">
									{{ busyId === w.id && busyKind === 'file'
										? 'Importing…'
										: (w.isCompleted === 1 ? 'Recording' : 'File') }}
								</span>
							</button>
						</div>
					</div>
				</div>
				<input
					ref="fitInput" type="file" style="display: none"
					accept=".fit,.gpx,.tcx,.gz,application/gzip"
					@change="onFitPicked"
				/>

				<!-- Fuel belongs to Today because it answers the same question —
				     what do I do now — but it is not what the day is about, so it
				     sits under the session as a line rather than over it as a
				     headline twice the size. -->
				<FuelDayCard
					v-if="loaded"
					class="today-fuel"
					strip
					:day="fuel.todayFuel.value"
					:blocked="fuel.blocked.value"
					:eaten-kcal="eatenToday"
				/>
			</section>

			<section class="panel week-panel">
				<div class="panel-head">
					<h2>This week</h2>
					<span class="week-count">{{ weekSessions.done }} of {{ weekSessions.planned }} done</span>
					<router-link to="/schedule" class="text-link">Open schedule →</router-link>
				</div>
			<WeekChecklist :workouts="workouts" :week-start="weekStart" :today="todayStr" :sport-of="sportOf"
				:km-of="kmOf" :busy-id="busyId" @toggle="toggleDone" />
			<p class="wr-message">{{ review.message }}</p>
			</section>

			<!-- Last week, graded. Weight and training together, because a shallow
			     deficit is usually a missed long run rather than a dietary failure. -->
			<section v-if="loaded && (fuel.lastWeek.value || fuel.blocked.value)" class="panel review-panel">
				<WeekFuelReview
					:review="fuel.lastWeek.value"
					:trend="fuel.trend.value"
					:blocked="fuel.blocked.value"
					:logged="loggedLastWeek"
					title="Last week"
				/>
			</section>
			</div>

			<div class="board-stack">
			<section v-if="nextRace" class="hero" :class="{ urgent: nextRaceDays !== null && nextRaceDays <= 14 }">
				<div class="hero-left">
					<span class="hero-kicker"><n-icon :component="FlagOutline" /> Next race</span>
					<h2 class="hero-race">{{ nextRace.name }}</h2>
					<p class="hero-sub">{{ formatRaceDate(nextRace.date) }}</p>
					<div v-if="goalRaceSecs !== null" class="hero-chips">
						<span class="hero-chip"><span class="hc-lbl">Goal</span><span class="mono">{{ fmtTime(goalRaceSecs) }}</span></span>
					</div>
				</div>
				<div class="hero-count">
					<span class="hero-days mono">{{ nextRaceDays }}</span>
					<span class="hero-days-lbl">days to go</span>
					<span class="hero-weeks">{{ Math.ceil((nextRaceDays || 0) / 7) }} weeks</span>
				</div>
			</section>

			<RacePlanCard
				v-if="nextRace && nextRace.distance_km && nextRaceDays !== null"
				:race="nextRace"
				:current-vdot="currentVdot"
				:days-out="nextRaceDays"
			/>

			<!-- No race yet: the same card, greyed out, so the column keeps its
			     shape and says what would fill it. -->
			<section v-if="loaded && !nextRace" class="hero hero-empty">
				<div class="hero-left">
					<span class="hero-kicker"><n-icon :component="FlagOutline" /> Next race</span>
					<h2 class="hero-race">No race planned</h2>
					<p class="hero-sub">
						<router-link to="/goals" class="hero-link">Add a race</router-link>
						to see a countdown and a pacing plan here.
					</p>
				</div>
				<div class="hero-count">
					<Skeleton width="56px" height="2.3rem" />
					<span class="hero-days-lbl">days to go</span>
				</div>
			</section>
			<section v-if="loaded && !nextRace" class="panel race-plan-ghost" aria-hidden="true">
				<Skeleton width="38%" height="1.05rem" />
				<div class="rpg-keys">
					<div v-for="i in 3" :key="i" class="rpg-key">
						<Skeleton width="50%" height="0.66rem" :delay="i * 120" />
						<Skeleton width="72%" height="1.3rem" :delay="i * 120" />
					</div>
				</div>
				<Skeleton v-for="i in 5" :key="'r' + i" height="0.85rem" :delay="i * 90" />
			</section>
			</div>
			</div>

			<div v-if="ramp.verdict === 'sharp'" class="stat-banner warn">
				<n-icon :component="WarningOutline" />
				<span>{{ ramp.message }}</span>
			</div>

			<template v-if="completed.length">
				<SectionHead title="Consistency" note="every session, last 12 months" />
				<section class="panel stat-card">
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
										:style="{ backgroundColor: heatColor(day) }"
										:title="`${day.dateStr}: ${day.value || 0} session(s)`"
									></div>
								</div>
							</div>
						</div>
					</div>
					<div class="hm-legend">
						<span>Fewer sessions</span>
						<i v-for="n in 4" :key="n" :style="{ opacity: 0.25 + n * 0.18 }"></i>
						<span>More</span>
					</div>
				</section>

				<SectionHead title="Training mix" note="all completed sessions, and your latest" />
				<section class="mix-row">
					<div class="panel stat-card mix-card">
						<DonutChart :slices="mixSlices" unit="sessions" />
					</div>
					<div class="panel recent-panel">
						<h3 class="recent-head">Recent sessions</h3>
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
					</div>
				</section>
			</template>

			<EmptyState
				v-else-if="loaded"
				:icon="WalkOutline"
				title="Nothing completed yet"
				body="Once you finish your first session, your consistency calendar and training mix appear here — and the sport tabs above start tracking your progress."
				action-label="Go to schedule"
				action-to="/schedule"
			/>
			</div>
		</template>

		<FitnessTab v-else-if="tab === 'fitness'" />
		<RunningTab v-else-if="tab === 'running'" />
		<GymTab v-else-if="tab === 'gym'" />
		<BikeTab v-else-if="tab === 'bike'" />
		<BodyTab v-else-if="tab === 'body'" />
	</div>
</template>

<style scoped>

.home-header { align-items: flex-start; }
.subgreeting { margin: 4px 0 0; color: var(--text-secondary); font-size: 0.85rem; }
.header-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }

.streak-badge {
	display: inline-flex; align-items: center; gap: 6px;
	background: var(--warning-soft); color: var(--warning-color);
	padding: 7px 12px; border-radius: 999px; font-size: 0.8rem; font-weight: 600;
}
.streak-badge .flame { animation: flame-pulse 2.6s ease-in-out infinite; }
@keyframes flame-pulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.22); } }

/* Soft, like every other primary action: a tint of the accent with accent
   text. It used to fill with --primary-color and put white on top, which is a
   2:1 ratio on the dark ground — that token is the shade tuned for text *on* a
   surface, not for a surface to sit under text. */
.primary-btn {
	display: inline-flex; align-items: center; gap: 6px;
	background: var(--primary-soft); color: var(--primary-color);
	border: 1px solid transparent;
	padding: 8px 14px; border-radius: var(--radius-sm);
	font-size: 0.84rem; font-weight: 600;
}
.primary-btn:hover { border-color: var(--primary-color); }

/* Onboarding */
.onboarding {
	background: var(--surface-color);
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
.home-view .tabbar { position: sticky; top: 0; z-index: 20; background: var(--background-color); overflow-x: auto; scrollbar-width: none; }
.home-view .tabbar button { flex-shrink: 0; min-height: 44px; }
.home-view .tabbar ~ * { scroll-margin-top: 56px; }

/* Flat, like every other panel in the app: separated by its own fill rather
   than a frame. The border is kept at zero weight so nothing shifts when a
   card turns one on for its own reasons. */
.panel {
	background: var(--surface-color);
	border: 1px solid var(--card-edge);
	border-radius: var(--radius);
	box-shadow: none;
}

/* Today */
.today-card { padding: 20px 22px; }
/* One column flow lets a phone put today's card above the charts. */
.today-content { display: flex; flex-direction: column; }
@media (max-width: 768px) {
	/* Today's session, then the charts, then the rest of the week. */
	.today-content { gap: 14px; }
	.today-content > .board, .today-content .board-stack { display: contents; }
	.today-content > .pr-banner { order: -3; }
	.today-content .today-card { order: -2; }
	.today-content > .overview { order: -1; }
	.today-content > .overview > * { margin-bottom: 14px; }
	.today-content > .overview > *:last-child { margin-bottom: 0; }
	.today-content .board-stack > * , .today-content > .pr-banner { margin: 0; }
	.today-session { flex-wrap: wrap; }
	.today-session .ts-body { flex-basis: calc(100% - 30px); }
	.today-session .ts-actions { flex-direction: row; flex-wrap: wrap; width: 100%; }
	.today-session .ts-actions > * { min-height: 44px; flex: 1; justify-content: center; }
}
.pr-banner { animation: pr-pop 0.5s cubic-bezier(0.2, 1.6, 0.4, 1) both; }
@keyframes pr-pop { from { transform: scale(0.96); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .pr-banner { animation: none; } }
/* The board's gap owns the spacing between its children, so their own bottom
   margins would add to it and break the rhythm. */
.board { margin-bottom: 16px; }
.board-stack > .hero, .board-stack > .week-panel { margin-bottom: 0; }
.today-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
.today-head h2 { font-size: 1rem; font-weight: 600; font-family: var(--font-family); margin: 0; }
.today-status { font-size: 0.74rem; font-weight: 600; padding: 3px 10px; border-radius: 999px; }
.today-status.done { color: var(--success-color); background: var(--success-soft); }
.today-status.rest { color: var(--text-muted); background: var(--surface-2); }
.today-note { margin: 0; font-size: 0.85rem; color: var(--text-muted); }
.today-empty { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }

/* The session is what the day is about, so it is the biggest thing in the
   panel. It used to sit under a calorie figure set at twice its size, which
   made the page read as a diet app that also tracks running. */
.today-sessions { display: flex; flex-direction: column; gap: 10px; }
.today-session {
	display: flex; align-items: flex-start; gap: 13px; padding: 16px 18px;
	background: var(--surface-2); border: 1px solid transparent;
	border-radius: var(--radius-sm);
}
.today-session.done { opacity: 0.62; }
.today-session.done.editing { opacity: 1; }
.ts-dot { width: 10px; height: 10px; border-radius: 50%; margin-top: 8px; flex-shrink: 0; }
.ts-body { flex: 1; min-width: 0; }
.ts-top { display: flex; align-items: baseline; gap: 9px; flex-wrap: wrap; }
.ts-name {
	font-family: var(--font-display);
	font-weight: 600; font-size: 1.28rem; line-height: 1.2;
	letter-spacing: -0.01em; color: var(--text-color);
}
.ts-sport {
	font-size: 0.7rem; font-weight: 600; text-transform: capitalize; color: var(--text-muted);
}
.ts-name:hover { color: var(--primary-color); }
.ts-done { color: var(--success-color); font-weight: 700; }
.ts-pills { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 7px; }
.ts-pill {
	font-size: 0.74rem; color: var(--text-secondary); background: var(--surface-color);
	border: 1px solid var(--border-color); padding: 2px 9px; border-radius: 999px;
}
.ts-pill.pace { cursor: help; }
.ts-pill.pace.basis-fitness { color: var(--color-running-primary); border-color: color-mix(in srgb, var(--color-running-primary) 40%, transparent); }
.ts-pill.pace.basis-goal { color: var(--primary-color); border-color: var(--primary-soft); background: var(--primary-soft); }
.ts-pill.pace.basis-planned { color: var(--text-muted); font-family: inherit; }
.ts-steps { margin: 9px 0 0; padding-left: 0; list-style: none; display: flex; flex-direction: column; gap: 5px; }
.ts-steps li { position: relative; padding-left: 15px; font-size: 0.8rem; color: var(--text-secondary); line-height: 1.4; }
.ts-steps li::before {
	content: ''; position: absolute; left: 3px; top: 7px;
	width: 4px; height: 4px; border-radius: 50%; background: var(--text-muted);
}
.ts-actions { display: flex; flex-direction: column; gap: 6px; flex-shrink: 0; }
.ts-complete, .ts-file {
	display: inline-flex; align-items: center; justify-content: center; gap: 5px;
	padding: 6px 11px; border-radius: var(--radius-sm); cursor: pointer;
	font-family: inherit; font-size: 0.76rem; font-weight: 600;
	border: 1px solid var(--border-strong); background: var(--surface-color);
	color: var(--text-secondary);
}
.ts-complete { background: var(--primary-soft); border-color: transparent; color: var(--primary-color); }
.ts-complete:disabled, .ts-file:disabled { opacity: 0.55; cursor: default; }
.ts-file-lbl { white-space: nowrap; }
.ts-load { margin-top: 12px; display: flex; flex-direction: column; gap: 6px; }
.ts-load-lbl { font-size: 0.74rem; font-weight: 600; color: var(--text-secondary); }
.ts-load-row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
.ts-load-input {
	width: 110px; padding: 6px 9px; border-radius: var(--radius-sm);
	border: 1px solid var(--border-strong); background: var(--surface-color);
	color: var(--text-color); font-family: var(--font-mono, inherit); font-size: 0.85rem;
}
.ts-load-input:focus { outline: none; border-color: var(--primary-color); }
.ts-load-unit { font-size: 0.78rem; color: var(--text-muted); margin-right: 4px; }

/* Race hero */
.hero {
	display: flex; justify-content: space-between; align-items: center; gap: 18px;
	flex-wrap: wrap; padding: 17px 19px; margin-bottom: 14px;
	background: linear-gradient(135deg, var(--primary-soft) 0%, var(--surface-color) 62%);
	border: 1px solid var(--border-color); border-radius: var(--radius);
}
.hero.urgent { background: linear-gradient(135deg, var(--warning-soft) 0%, var(--surface-color) 62%); }
.hero-kicker {
	display: inline-flex; align-items: center; gap: 6px;
	font-size: 0.72rem;  color: var(--text-muted);
}
.hero-race { font-size: 1.25rem; margin: 5px 0 2px; }
.hero-sub { margin: 0; font-size: 0.82rem; color: var(--text-secondary); }
.hero-chips { display: flex; gap: 8px; margin-top: 9px; }
.hero-chip {
	display: inline-flex; align-items: baseline; gap: 6px;
	font-size: 0.76rem; padding: 3px 10px; border-radius: 999px;
	background: var(--surface-2); color: var(--text-secondary);
}
.hc-lbl { color: var(--text-muted); font-size: 0.74rem;  }
.hero-count { display: flex; flex-direction: column; align-items: flex-end; }
.hero-days { font-size: 2.3rem; font-weight: 700; line-height: 1; color: var(--text-color); }
.hero-days-lbl { font-size: 0.72rem; color: var(--text-muted);  }
.hero-weeks { font-size: 0.72rem; color: var(--text-muted); margin-top: 3px; }
.hero-empty { background: var(--surface-color); border-style: dashed; }
.hero-empty .hero-race { color: var(--text-secondary); }
.hero-empty .hero-count { gap: 5px; }
.hero-link { color: var(--primary-color); font-weight: 600; }
.hero-link:hover { text-decoration: underline; }

/* The race plan's outline, standing in until there is a race to pace. */
.race-plan-ghost { padding: 17px 19px; display: flex; flex-direction: column; gap: 10px; }
.rpg-keys { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin: 4px 0 6px; }
.rpg-key { display: flex; flex-direction: column; gap: 6px; }

/* PR banner */
.pr-banner {
	display: flex; align-items: center; gap: 9px; flex-wrap: wrap;
	padding: 10px 14px; margin-bottom: 14px;
	background: var(--success-soft); border-radius: var(--radius);
}
.pr-banner-ico { color: var(--success-color); display: flex; }
.pr-banner-chip { font-size: 0.79rem; font-weight: 600; color: var(--success-color); }

/* This week */
.week-panel, .review-panel { padding: 20px 22px; margin-bottom: 4px; }

/* Weekly review: the plan on the left, the body on the right. */
.week-review {
	display: grid;
	grid-template-columns: auto auto 1fr;
	gap: 18px;
	align-items: start;
	padding-bottom: 13px;
	margin-bottom: 13px;
	border-bottom: 1px solid var(--border-subtle);
}
.wr-stat { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.wr-val { font-size: 1.05rem; font-weight: 700; line-height: 1.2; white-space: nowrap; }
.wr-unit { font-size: 0.72rem; font-weight: 500; color: var(--text-muted); }
.wr-lbl {
	font-size: 0.72rem;
	
	color: var(--text-muted);
}
.wr-effort { min-width: 130px; }
/* A track with the usual range marked out, and where this week sits on it. */
.wr-bar {
	position: relative;
	height: 5px;
	margin-top: 7px;
	border-radius: 999px;
	background: var(--surface-2);
}
.wr-band {
	position: absolute;
	left: 25%;
	width: 50%;
	top: 0;
	bottom: 0;
	border-radius: 999px;
	background: var(--border-strong);
}
.wr-marker {
	position: absolute;
	top: 50%;
	width: 9px;
	height: 9px;
	margin-left: -4.5px;
	border-radius: 50%;
	transform: translateY(-50%);
	background: var(--primary-color);
	box-shadow: 0 0 0 2px var(--surface-color);
}
.wr-marker.above { background: var(--warning-color); }
.wr-marker.below { background: var(--text-muted); }
.wr-marker.in-range { background: var(--success-color); }
.wr-message {
	margin: 0 0 13px;
	font-size: 0.86rem;
	line-height: 1.5;
	color: var(--text-muted);
}

@media (max-width: 560px) {
	.week-review { grid-template-columns: 1fr 1fr; gap: 12px; }
	.wr-effort { grid-column: 1 / -1; }
}
.panel-head { display: flex; align-items: baseline; gap: 12px; margin-bottom: 12px; }
.panel-head h2 { font-size: 1rem; font-weight: 600; font-family: var(--font-family); margin: 0; }
.week-count { font-size: 0.76rem; color: var(--text-muted); }
.text-link { margin-left: auto; font-size: 0.8rem; color: var(--primary-color); }
.text-link:hover { text-decoration: underline; }

.today-fuel { margin-top: 14px; }

.week-strip { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 6px; }
.day-col { display: flex; flex-direction: column; align-items: center; gap: 6px; text-decoration: none; }
.day-name { font-size: 0.74rem; color: var(--text-muted);  }
.day-col.today .day-name { color: var(--primary-color); font-weight: 700; }
.day-box {
	width: 100%; min-height: 52px; display: flex; flex-direction: column;
	align-items: center; justify-content: center; gap: 3px; padding: 5px 3px;
	background: var(--surface-2); border: 1px solid var(--border-color);
	border-radius: var(--radius-sm); box-sizing: border-box;
}
.day-col.today .day-box { border-color: var(--primary-color); }
.day-chip {
	font-size: 0.72rem; font-weight: 600; padding: 1px 6px; border-radius: 999px;
	color: var(--c); background: color-mix(in srgb, var(--c) 16%, transparent);
	max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.day-chip.done { opacity: 0.6; }
.day-empty { color: var(--text-muted); font-size: 0.9rem; }

/* Heatmap */
.stat-card { padding: 14px 16px 16px; }
.heatmap-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; overscroll-behavior-x: contain; }
.heatmap { display: flex; gap: 4px; min-width: max-content; }
.hm-days { display: flex; flex-direction: column; gap: 3px; padding-top: 15px; }
.hm-days span { height: 11px; font-size: 0.58rem; color: var(--text-muted); line-height: 11px; }
.hm-weeks { display: flex; gap: 3px; }
.hm-col { display: flex; flex-direction: column; gap: 3px; }
.hm-month { height: 12px; font-size: 0.58rem; color: var(--text-muted); white-space: nowrap; }
.hm-cell { width: 11px; height: 11px; border-radius: 2px; }
.hm-legend { display: flex; align-items: center; gap: 4px; margin-top: 10px; font-size: 0.72rem; color: var(--text-muted); }
.hm-legend i { width: 11px; height: 11px; border-radius: 2px; background: var(--color-running-primary); display: inline-block; }

/* Mix + recent */
.mix-row { display: grid; grid-template-columns: minmax(240px, 1fr) minmax(260px, 1.3fr); gap: 12px; }
@media (max-width: 768px) { .mix-row { grid-template-columns: 1fr; } }
.recent-panel { padding: 6px 4px; }
.recent-head { margin: 8px 12px 4px; font-size: 0.72rem; font-weight: 600; font-family: var(--font-family);  color: var(--text-muted); }
.recent-row {
	display: flex; align-items: center; gap: 10px;
	padding: 9px 12px; border-radius: var(--radius-sm); text-decoration: none;
}
.recent-row:hover { background: var(--surface-hover); }
.recent-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.recent-name {
	flex: 1; min-width: 0; font-size: 0.84rem; color: var(--text-color);
	overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.recent-date { font-size: 0.74rem; color: var(--text-muted); white-space: nowrap; }
.recent-chev { color: var(--text-muted); flex-shrink: 0; }

/* Today, before the first load */
.sk-session {
	display: flex; align-items: center; gap: 12px; padding: 12px 14px;
	border: 1px solid var(--border-color); border-radius: var(--radius-sm);
}
.sk-col { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.sk-row { display: flex; gap: 6px; flex-wrap: wrap; }
.sk-fuel { display: flex; justify-content: space-between; margin-top: 14px; }
.sk-week { margin-top: 13px; }
.sk-week .day-col { align-items: stretch; }
.sk-week .day-col > .skeleton:first-child { align-self: center; }
.sk-hero .sk-col { gap: 7px; }
.sk-section { margin: 22px 0 10px; }
.sk-donut { display: flex; align-items: center; justify-content: center; min-height: 190px; }

/* The real cards arrive with a short fade rather than a hard swap. */
.today-content { animation: today-in 0.28s ease-out; }
@keyframes today-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
@media (max-width: 520px) { .today-card, .week-panel, .review-panel { padding: 16px; } }
</style>
