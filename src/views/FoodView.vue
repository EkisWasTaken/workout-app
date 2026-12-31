<template>
	<div class="food-view page">
		<header class="page-head food-head">
			<h1 class="page-title">Food</h1>
			<div v-if="tab === 'diary'" class="day-nav">
				<button class="nav-btn" aria-label="Previous day" @click="shiftDay(-1)">
					<n-icon :component="ChevronBackOutline" />
				</button>
				<span class="day-label">{{ dayLabel }}</span>
				<button class="nav-btn" aria-label="Next day" @click="shiftDay(1)">
					<n-icon :component="ChevronForwardOutline" />
				</button>
				<button v-if="!isToday" class="today-btn" @click="date = todayISO()">Today</button>
			</div>
		</header>

		<nav class="tabbar" role="tablist" aria-label="Food sections">
			<button v-for="t in TABS" :key="t.key" role="tab" :aria-selected="tab === t.key"
				:class="{ active: tab === t.key }" @click="tab = t.key">
				{{ t.label }}<span v-if="t.count" class="tab-count">{{ t.count() }}</span>
			</button>
		</nav>

		<div v-if="missingTable" class="schema-warning">
			<n-icon :component="WarningOutline" />
			<div v-if="isOwner">
				<strong>Database migration pending.</strong>
				Run <code>supabase_meals.sql</code> in the Supabase SQL editor to start logging food.
			</div>
			<div v-else>
				<strong>Food logging is temporarily unavailable.</strong>
				{{ GENERIC_SCHEMA_MESSAGE }}
			</div>
		</div>

		<FoodsPanel v-if="tab === 'foods'" class="card lib-card" />
		<SavedMealsPanel v-else-if="tab === 'meals'" class="card lib-card" />

		<div v-else class="board diary-board">
			<div class="board-stack">
			<!-- The day's budget: every meal is a block, and what is left is outlined. -->
			<section class="budget card">
				<p class="big" :class="{ over: target && left < 0 }">
					{{ fmt(target ? Math.abs(left) : totals.kcal) }}<small>{{ !target ? 'kcal eaten' : left < 0 ? 'kcal over' : 'kcal left' }}</small>
				</p>
				<p v-if="target" class="budget-sub">
					{{ fmt(totals.kcal) }} eaten of {{ fmt(target.intakeKcal) }}<template v-if="target.burnKcal">. You burn about {{ fmt(target.burnKcal) }}</template>
				</p>
				<p v-else-if="fuel.blocked.value" class="budget-sub">
					<router-link :to="fuel.blocked.value === 'weight' ? '/schedule?open=weight' : '/profile'">
						{{ fuel.blocked.value === 'weight' ? 'Log a weigh-in' : 'Add your body stats' }}
					</router-link>
					to get a daily calorie target.
				</p>
				<p v-else class="budget-sub">No calorie target for this day. The plan starts this week.</p>

				<div v-if="target || segments.length" class="bar" role="img" :aria-label="`${fmt(totals.kcal)} kcal eaten${target ? ` of ${fmt(target.intakeKcal)}` : ''}`">
					<span v-for="s in segments" :key="s.key" class="seg" :class="s.key" :style="{ flexGrow: s.kcal }" :title="`${s.label}: ${fmt(s.kcal)} kcal`"><i v-if="s.pct > 22">{{ s.label }}</i></span>
					<span v-if="target && left > 0" class="seg rest" :style="{ flexGrow: left }" />
				</div>
				<ul v-if="segments.length" class="meal-key"><li v-for="s in segments" :key="s.key"><i :class="s.key" />{{ s.label }} {{ fmt(s.kcal) }}</li></ul>

				<div v-if="target" class="macros">
					<div v-for="m in macroRows" :key="m.label">
						<p><b>{{ Math.round(m.eaten) }}</b><small>of {{ m.goal }} g</small></p>
						<div class="macro-track"><span :style="{ width: Math.min(100, (m.eaten / (m.goal || 1)) * 100) + '%' }" /></div>
						<p class="macro-name"><strong>{{ m.label }}</strong> {{ m.goal - m.eaten >= 1 ? `${Math.round(m.goal - m.eaten)} g to go` : 'covered' }}</p>
					</div>
				</div>

				<p v-if="weekLine" class="week-line" :class="weekLine.tone">{{ weekLine.text }}</p>
				<p v-if="target" class="goal-line">
					<span v-if="goalInfo"><strong>{{ goalInfo.label }}</strong><template v-if="goalInfo.cutEnd">: cutting until {{ goalInfo.cutEnd }}, then holding weight to race day</template></span>
					<span v-else>No body goal picked.</span>
					<router-link :to="{ path: '/schedule', query: { open: 'fuel' } }">{{ goalInfo ? 'Change' : 'Pick one' }}</router-link>
				</p>
			</section>

			<!-- One surface, four ruled sections: a day reads as one list, not four boxes. -->
			<section class="day card">
				<div v-if="!shown.length && prevEntries.length" class="copy-day">
					<span>Nothing logged yet.</span>
					<button class="copy-btn" :disabled="copying" @click="copy()">
						<n-icon :component="CopyOutline" /> Copy {{ prevLabel }}, {{ fmt(prevTotal) }} kcal
					</button>
				</div>
				<div v-for="slot in MEAL_SLOTS" :key="slot.key" class="meal">
					<div class="meal-head">
						<h2>{{ slot.label }}</h2>
						<span class="meal-kcal">{{ bySlot[slot.key].total ? fmt(bySlot[slot.key].total) + ' kcal' : '' }}</span>
						<button v-if="shown.length && !bySlot[slot.key].items.length && prevBySlot[slot.key].length"
							class="copy-btn" :disabled="copying" :title="prevBySlot[slot.key].map(e => e.name).join(', ')" @click="copy(slot.key)">
							Same as {{ prevLabel }}
						</button>
						<button class="add-btn" :aria-label="`Add to ${slot.label.toLowerCase()}`" @click="openAdd(slot.key)"><n-icon :component="AddOutline" /></button>
					</div>

					<ul v-if="bySlot[slot.key].items.length" class="entries">
						<li v-for="e in bySlot[slot.key].items" :key="e.id" class="entry" :class="{ pending: e.id < 0 }">
							<form v-if="editingId === e.id" class="edit-form" @submit.prevent="saveEdit(e)">
								<span class="edit-name">{{ e.name }}</span>
								<n-input-number ref="editRef" v-model:value="editAmount" :min="1" :max="10000" :show-button="false" class="edit-num">
									<template #suffix>{{ e.grams ? 'g' : 'kcal' }}</template>
								</n-input-number>
								<n-select v-model:value="editSlot" :options="slotOptions" class="edit-slot" />
								<span class="edit-kcal">{{ editPreview != null ? `${fmt(editPreview)} kcal` : '' }}</span>
								<n-button size="small" quaternary @click="editingId = null">Cancel</n-button>
								<n-button size="small" type="primary" attr-type="submit" :disabled="!editAmount">Save</n-button>
							</form>
							<template v-else>
								<button class="entry-name" :disabled="e.id < 0" :title="e.id < 0 ? '' : 'Change amount or meal'" @click="startEdit(e)">{{ e.name }}</button>
								<span class="entry-sub">{{ e.id < 0 ? 'Waiting for connection' : entrySub(e) }}</span>
								<span class="entry-kcal">{{ fmt(e.kcal) }}</span>
								<button class="del-btn" :aria-label="`Remove ${e.name}`" @click="remove(e)">
									<n-icon :component="CloseOutline" />
								</button>
							</template>
						</li>
					</ul>
				</div>
			</section>
			</div>

			<!-- Two weeks at a glance, stacked by meal. Point at a day to read it, click to open it. -->
			<section v-if="historyDays.some(d => d.kcal != null)" class="history card">
				<ChartHead :value="historyHead.value" unit="kcal" :note="historyHead.note" :trend="historyHead.trend" />
				<div class="h-chart" @pointerleave="reading = null">
					<button v-for="(d, i) in historyDays" :key="d.date" class="h-col" :class="{ selected: d.date === date, dim: reading !== null && reading !== i }"
						:aria-label="d.aria" @click="date = d.date" @pointerenter="reading = i" @focus="reading = i" @blur="reading = null">
						<span class="h-plot">
							<i v-for="m in d.meals" :key="m.key" :class="m.key" :style="{ height: (m.kcal / historyMax) * 100 + '%' }" />
							<u v-if="d.target" :style="{ bottom: (d.target / historyMax) * 100 + '%' }" />
						</span>
						<span class="h-day">{{ d.label }}</span>
					</button>
				</div>
				<ul class="meal-key"><li v-for="m in MEAL_SLOTS" :key="m.key"><i :class="m.key" />{{ m.label }}</li><li><i class="line" />Target</li></ul>
			</section>
		</div>
		<FoodPicker :slot-key="adding" :slot-label="addingLabel" :recent="recent" :saving="saving"
			:left="target ? left : null" @close="adding = null" @add="addAll" @library="adding = null; tab = 'foods'" />
	</div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { NButton, NIcon, NInputNumber, NSelect, useMessage } from 'naive-ui'
import { AddOutline, ChevronBackOutline, ChevronForwardOutline, CloseOutline, CopyOutline, WarningOutline } from '@vicons/ionicons5'
import { addDays, format, parseISO, startOfWeek } from 'date-fns'
import { db, MISSING_MEALS } from '@/db'
import { useFuelPlan } from '@/fuel'
import { foodMissingTable, foods, loadFoodLibrary, savedMeals } from '@/food'
import { hydrateSettings, settings } from '@/settings'
import { BODY_GOALS } from '@/utils/energy'
import { dailyWeights, hillOf, kmOf, loadStats, raceGoals, recordedOf, sportOf, workouts } from '@/stats'
import { isOwner, GENERIC_SCHEMA_MESSAGE } from '@/owner'
import { copyEntries, kcalByDate, MEAL_SLOTS, mealTotals, rescaleEntry, weekBalance } from '@/utils/meals'
import { flushMeals, isNetworkError, pendingMeals, queueMeal, unqueueMeal } from '@/mealQueue'
import ChartHead from '@/components/charts/ChartHead.vue'
import FoodPicker, { type PickedFood } from '@/components/food/FoodPicker.vue'
import FoodsPanel from '@/components/food/FoodsPanel.vue'
import SavedMealsPanel from '@/components/food/SavedMealsPanel.vue'
import type { MealEntry, MealSlot } from '@/types'

const message = useMessage()
const route = useRoute()
const router = useRouter()
const todayISO = () => format(new Date(), 'yyyy-MM-dd')
const fmt = (n: number) => Math.round(n).toLocaleString()

type Tab = 'diary' | 'foods' | 'meals'
const TABS: { key: Tab; label: string; count?: () => number }[] = [
	{ key: 'diary', label: 'Diary' },
	{ key: 'foods', label: 'Foods', count: () => foods.value.length },
	{ key: 'meals', label: 'Meals', count: () => savedMeals.value.length },
]
const tabFromQuery = (): Tab => (['foods', 'meals'] as const).find(t => t === route.query.tab) ?? 'diary'
const tab = ref<Tab>(tabFromQuery())
watch(tab, t => { if (t !== tabFromQuery()) router.replace({ query: t === 'diary' ? {} : { tab: t } }) })
watch(() => route.query.tab, () => { tab.value = tabFromQuery() })

const date = ref(todayISO())
const isToday = computed(() => date.value === todayISO())
const dayLabel = computed(() => {
	const d = parseISO(date.value)
	const diff = Math.round((d.getTime() - parseISO(todayISO()).getTime()) / 86_400_000)
	const rel = diff === 0 ? 'Today' : diff === -1 ? 'Yesterday' : diff === 1 ? 'Tomorrow' : format(d, 'EEEE')
	return `${rel}, ${format(d, 'd MMM')}`
})
const shiftDay = (n: number) => { date.value = format(addDays(parseISO(date.value), n), 'yyyy-MM-dd') }

// Same store and inputs as Home, so the target here is the one on Home and the calendar.
const nextRaceDate = computed(() =>
	raceGoals.value.filter(g => g.date >= todayISO()).sort((a, b) => a.date.localeCompare(b.date))[0]?.date ?? null)
const fuel = useFuelPlan({ workouts, dailyWeights, sportOf, kmOf, recordedOf, hillOf, goalDate: nextRaceDate })
const target = computed(() => fuel.dayFuel(date.value))
const goalInfo = computed(() => {
	const g = settings.bodyGoal
	if (!g) return null
	const race = fuel.raceDate.value
	return { label: BODY_GOALS[g].label, cutEnd: race ? format(parseISO(fuel.goalDate.value), 'd MMM') : null }
})

const entries = ref<MealEntry[]>([])
const prevEntries = ref<MealEntry[]>([])
const pending = ref(pendingMeals())
/** Saved entries plus any waiting to sync; waiting ones get negative ids from their queue position. */
const shown = computed<MealEntry[]>(() => [
	...entries.value,
	...pending.value.map((p, i) => ({ ...p, id: -(i + 1) })).filter(p => p.date === date.value),
])
const recent = ref<MealEntry[]>([])
const entriesMissing = ref(false)
const missingTable = computed(() => entriesMissing.value || foodMissingTable.value)

const totals = computed(() => mealTotals(shown.value))
const left = computed(() => (target.value?.intakeKcal ?? 0) - totals.value.kcal)

const bySlot = computed(() => {
	const out = {} as Record<MealSlot, { items: MealEntry[]; total: number }>
	for (const s of MEAL_SLOTS) out[s.key] = { items: [], total: 0 }
	for (const e of shown.value) { out[e.meal].items.push(e); out[e.meal].total += e.kcal }
	return out
})

// ─── the day before, for copying ──────────────────────────────────────────────
const prevDate = computed(() => format(addDays(parseISO(date.value), -1), 'yyyy-MM-dd'))
const prevLabel = computed(() => (isToday.value ? 'yesterday' : format(parseISO(prevDate.value), 'EEEE')))
const prevTotal = computed(() => mealTotals(prevEntries.value).kcal)
const prevBySlot = computed(() => Object.fromEntries(MEAL_SLOTS.map(s =>
	[s.key, prevEntries.value.filter(e => e.meal === s.key)])) as Record<MealSlot, MealEntry[]>)
const copying = ref(false)

async function copy(slot?: MealSlot) {
	const src = prevEntries.value.filter(e => !slot || e.meal === slot)
	if (!src.length) return
	copying.value = true
	try {
		const rows = await db.addMealEntries(copyEntries(src, date.value))
		entries.value = [...entries.value, ...rows]
		refreshHistory()
	} catch (err) { handleError(err, 'copy those entries') }
	finally { copying.value = false }
}

// ─── editing a logged entry ───────────────────────────────────────────────────
const slotOptions = MEAL_SLOTS.map(s => ({ label: s.label, value: s.key }))
const editingId = ref<number | null>(null)
const editAmount = ref<number | null>(null)
const editSlot = ref<MealSlot>('breakfast')
const editRef = ref<{ focus: () => void }[] | null>(null)
const editing = computed(() => entries.value.find(e => e.id === editingId.value) ?? null)
const editPreview = computed(() => {
	const e = editing.value, a = editAmount.value
	return e && a ? (e.grams ? rescaleEntry(e, a).kcal : Math.round(a)) : null
})

function startEdit(e: MealEntry) {
	adding.value = null
	editingId.value = e.id
	editAmount.value = e.grams ? Math.round(e.grams) : e.kcal
	editSlot.value = e.meal
	nextTick(() => editRef.value?.[0]?.focus())
}

async function saveEdit(e: MealEntry) {
	const a = editAmount.value
	if (!a) return
	const patch = { meal: editSlot.value, ...(e.grams ? rescaleEntry(e, a) : { kcal: Math.round(a) }) }
	entries.value = entries.value.map(x => (x.id === e.id ? { ...x, ...patch } : x))
	editingId.value = null
	try { await db.updateMealEntry(e.id, patch); refreshHistory() }
	catch (err) { entries.value = entries.value.map(x => (x.id === e.id ? e : x)); handleError(err, 'save that change') }
}

// ─── the last two weeks ───────────────────────────────────────────────────────
const HISTORY_DAYS = 14
const history = ref<MealEntry[]>([])
const historyKcal = computed(() => kcalByDate(history.value))
/** The day being pointed at. */
const reading = ref<number | null>(null)

async function refreshHistory() {
	const to = todayISO()
	try { history.value = await db.getMealEntries(format(addDays(parseISO(to), 1 - HISTORY_DAYS), 'yyyy-MM-dd'), to) }
	catch { /* the chart is a nicety; the day still works */ }
}

const historyDays = computed(() => {
	const t = parseISO(todayISO())
	return Array.from({ length: HISTORY_DAYS }, (_, i) => {
		const day = addDays(t, i + 1 - HISTORY_DAYS)
		const d = format(day, 'yyyy-MM-dd')
		const kcal = historyKcal.value.get(d) ?? null
		const target = fuel.dayFuel(d)?.intakeKcal ?? null
		const aria = `${format(day, 'EEE d MMM')}: ${kcal == null ? 'nothing logged' : `${fmt(kcal)} kcal`}${target ? ` of ${fmt(target)}` : ''}`
		const meals = MEAL_SLOTS.map(m => ({ key: m.key, kcal: history.value.filter(e => e.date === d && e.meal === m.key).reduce((s, e) => s + e.kcal, 0) })).filter(m => m.kcal > 0)
		return { date: d, day, kcal, target, meals, label: format(day, 'EEEEE'), aria }
	})
})
const historyMax = computed(() => Math.max(1, ...historyDays.value.flatMap(d => [d.kcal ?? 0, d.target ?? 0])) * 1.05)

/** The day pointed at, or the average: over finished days only, because today is still in progress. */
const historyHead = computed(() => {
	const at = reading.value === null ? null : historyDays.value[reading.value]
	if (at) {
		const off = at.kcal !== null && at.target ? at.kcal - at.target : null
		return { value: at.kcal === null ? '0' : fmt(at.kcal), note: `${format(at.day, 'EEEE d MMMM')}${at.kcal === null ? ', nothing logged' : ''}`, trend: off === null ? null : `${fmt(Math.abs(off))} ${off < 0 ? 'under' : 'over'} target` }
	}
	const done = historyDays.value.filter(d => d.kcal != null && d.date !== todayISO())
	if (!done.length) return { value: fmt(totals.value.kcal), note: 'So far today', trend: null }
	const targeted = done.filter(d => d.target)
	const close = targeted.filter(d => Math.abs(d.kcal! - d.target!) <= d.target! * 0.1).length
	return {
		value: fmt(done.reduce((s, d) => s + d.kcal!, 0) / done.length),
		note: `A day on average, over ${done.length} logged ${done.length === 1 ? 'day' : 'days'} in two weeks`,
		trend: targeted.length >= 3 ? `Close to target ${close} of ${targeted.length} days` : null,
	}
})

/**
 * How the week of the open day stands against the plan, over finished logged days.
 * A cut lives or dies on the week, not on one big Saturday.
 */
const weekLine = computed(() => {
	const monday = format(startOfWeek(parseISO(date.value), { weekStartsOn: 1 }), 'yyyy-MM-dd')
	const b = weekBalance(historyDays.value, monday, todayISO())
	if (!b) return null
	const n = `${b.days} logged ${b.days === 1 ? 'day' : 'days'}`
	// ±150 a day is inside what portions and labels get wrong anyway.
	if (Math.abs(b.perDay) < 150) return { tone: 'ok', text: `This week: on plan over ${n} (${b.diff > 0 ? '+' : '−'}${fmt(Math.abs(b.diff))} kcal).` }
	if (b.perDay < 0) {
		// One short day is life; three in a week is a pattern worth a word.
		return b.perDay <= -400 && b.days >= 3
			? { tone: 'warn', text: `This week: ${fmt(-b.diff)} kcal under plan over ${n}. That's a deeper cut than planned, and it comes out of your running and your muscle. Eat it back on run days.` }
			: { tone: 'ok', text: `This week: ${fmt(-b.diff)} kcal under plan over ${n}.` }
	}
	return { tone: 'over', text: `This week: ${fmt(b.diff)} kcal over plan over ${n}, about ${fmt(b.perDay)} a day.` }
})

/** The bar's scale: the target, or what was eaten when that's more, so going over shows. */
const scale = computed(() => Math.max(target.value?.intakeKcal ?? 0, totals.value.kcal, 1))
const segments = computed(() => MEAL_SLOTS.map(s => ({
	...s, kcal: bySlot.value[s.key].total, pct: (bySlot.value[s.key].total / scale.value) * 100,
})).filter(s => s.kcal > 0))

const macroRows = computed(() => {
	const m = target.value?.macros
	return [
		{ label: 'Protein', eaten: totals.value.proteinG, goal: m?.proteinG ?? 0 },
		{ label: 'Carbs', eaten: totals.value.carbsG, goal: m?.carbsG ?? 0 },
		{ label: 'Fat', eaten: totals.value.fatG, goal: m?.fatG ?? 0 },
	]
})

const entrySub = (e: MealEntry) => {
	const macros = e.protein_g != null ? `${Math.round(e.protein_g)} g protein` : ''
	return [e.grams ? `${Math.round(e.grams)} g` : '', macros].filter(Boolean).join(', ')
}

function handleError(err: unknown, action: string) {
	if (err instanceof Error && err.message === MISSING_MEALS) { entriesMissing.value = true; return }
	console.error(err)
	message.error(`Couldn't ${action}. Check your connection and try again.`)
}

async function loadDay() {
	const d = date.value, prev = prevDate.value
	try {
		const rows = await db.getMealEntries(prev, d)
		if (d !== date.value) return
		entries.value = rows.filter(r => r.date === d)
		prevEntries.value = rows.filter(r => r.date === prev)
		entriesMissing.value = false
	} catch (err) { handleError(err, 'load this day') }
}
watch(date, () => { adding.value = null; editingId.value = null; loadDay() })

/** Send anything logged while offline, then reload so the saved rows replace the waiting ones. */
async function syncPending() {
	if (!pendingMeals().length) return
	try {
		await flushMeals()
		pending.value = pendingMeals()
		await loadDay()
		refreshHistory()
	} catch { /* still offline; try again on the next 'online' event */ }
}

// ─── adding ───────────────────────────────────────────────────────────────────

const adding = ref<MealSlot | null>(null)
const saving = ref(false)
const addingLabel = computed(() => MEAL_SLOTS.find(s => s.key === adding.value)?.label ?? '')

function openAdd(slot: MealSlot) {
	editingId.value = null
	adding.value = slot
}

async function addAll(picked: PickedFood[]) {
	if (!adding.value) return
	saving.value = true
	const list = picked.map(p => ({ ...p, date: date.value, meal: adding.value! }))
	try {
		const rows = await db.addMealEntries(list)
		if (list[0].date === date.value) entries.value = [...entries.value, ...rows]
		recent.value = [...rows, ...recent.value]
		refreshHistory()
	} catch (err) {
		if (!isNetworkError(err)) { handleError(err, 'add that food'); return }
		list.forEach(queueMeal)
		pending.value = pendingMeals()
		message.info("No connection. It's saved on this device and will sync when you're back online.")
	} finally { saving.value = false }
	adding.value = null
}

async function remove(e: MealEntry) {
	if (e.id < 0) { unqueueMeal(-e.id - 1); pending.value = pendingMeals(); return }
	entries.value = entries.value.filter(x => x.id !== e.id)
	try { await db.deleteMealEntry(e.id); refreshHistory() }
	catch (err) { entries.value = [...entries.value, e]; handleError(err, 'remove that food') }
}

onUnmounted(() => window.removeEventListener('online', syncPending))

onMounted(async () => {
	window.addEventListener('online', syncPending)
	syncPending()
	loadDay()
	refreshHistory()
	loadFoodLibrary().catch(err => handleError(err, 'load your foods'))
	db.getRecentMealEntries().then(r => { recent.value = r }).catch(() => { /* ordering only */ })
	await hydrateSettings()
	// Always re-read: sessions move and get completed on other pages.
	await loadStats()
})
</script>

<style scoped>
.food-view { display: flex; flex-direction: column; gap: 16px; }

.food-head { margin-bottom: 0; }
.day-nav { margin-left: auto; display: flex; align-items: center; gap: 4px; }
.day-label { min-width: 140px; text-align: center; font-size: 0.92rem; font-weight: 600; color: var(--text-color); }
.nav-btn, .today-btn, .add-btn, .del-btn {
	display: inline-flex; align-items: center; justify-content: center; gap: 4px;
	border: none; background: none; color: var(--text-secondary); cursor: pointer; font: inherit;
}
.nav-btn { width: 36px; height: 36px; border-radius: 50%; font-size: 1.05rem; }
.nav-btn:hover, .del-btn:hover { background: var(--surface-hover); color: var(--text-color); }
.today-btn { padding: 6px 12px; border-radius: 999px; font-size: 0.82rem; font-weight: 600; color: var(--primary-color); background: var(--primary-soft); }

.tabbar { margin: -4px 0 0; }
/* The diary is the page; the two-week chart sits beside it on a wide screen. */
@media (min-width: 1080px) { .diary-board { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); } }

.card { padding: 26px 28px; }
@media (max-width: 520px) { .card { padding: 20px 18px; } }
.card p { margin: 0; }

/* One hue from light to deep through the day, so the bar reads as one day. */
.breakfast { --meal: var(--meal-1); }
.lunch { --meal: var(--meal-2); }
.dinner { --meal: var(--meal-3); }
.snack { --meal: var(--meal-4); }

/* ─── budget ─── */
.big { font-size: clamp(3.6rem, 9vw, 5.4rem); font-weight: 800; font-stretch: 114%; line-height: 0.95; letter-spacing: -0.055em; font-variant-numeric: tabular-nums; }
.big small { margin-left: 0.2em; font-size: 0.26em; font-weight: 650; font-stretch: 100%; letter-spacing: -0.01em; color: var(--text-secondary); }
.big.over { color: var(--danger-color); }
.budget-sub { margin-top: 10px !important; color: var(--text-secondary); }
.budget-sub a, .goal-line a { color: var(--primary-color); font-weight: 650; }
.bar { display: flex; gap: 4px; height: 62px; margin: 22px 0 12px; }
.seg { flex: 1 1 0; min-width: 4px; display: flex; align-items: flex-end; padding: 0; border-radius: 10px; background: var(--meal); transition: flex-grow 0.4s cubic-bezier(0.2, 0.9, 0.3, 1); overflow: hidden; }
.seg i { padding: 0 0 8px 11px; font-style: normal; font-weight: 700; font-size: 0.86rem; color: #14100a; }
.seg.dinner i { color: var(--meal-3-ink); }
.seg.snack i { color: #fff; }
.seg.rest { background: none; box-shadow: inset 0 0 0 2px var(--border-strong); }
.meal-key { display: flex; flex-wrap: wrap; gap: 4px 18px; margin: 0; padding: 0; list-style: none; font-size: 0.88rem; color: var(--text-secondary); }
.meal-key li { display: inline-flex; align-items: center; gap: 7px; }
.meal-key i { width: 13px; height: 13px; border-radius: 4px; background: var(--meal); }
.meal-key .line { height: 3px; border-radius: 2px; background: var(--text-color); }

.macros { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; margin-top: 28px; }
.macros b { font-size: 1.9rem; font-weight: 800; font-stretch: 110%; letter-spacing: -0.045em; font-variant-numeric: tabular-nums; }
.macros small { margin-left: 5px; font-size: 0.86rem; color: var(--text-secondary); white-space: nowrap; }
.macro-track { height: 20px; margin: 5px 0 8px; border-radius: 7px; box-shadow: inset 0 0 0 2px var(--border-strong); overflow: hidden; }
.macro-track span { display: block; height: 100%; border-radius: 7px; background: var(--primary-color); transition: width 0.4s cubic-bezier(0.2, 0.9, 0.3, 1); }
.macro-name { font-size: 0.88rem; line-height: 1.4; color: var(--text-secondary); }
.macro-name strong { display: block; color: var(--text-color); }
@media (max-width: 480px) { .macros { gap: 12px; } .macros small { display: block; margin: 0; } }

.week-line { margin-top: 24px !important; line-height: 1.5; color: var(--text-secondary); }
.week-line.warn { padding: 14px 16px; border-radius: 16px; background: var(--warning-soft); color: var(--text-color); }
.goal-line { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 14px !important; color: var(--text-secondary); }
.goal-line strong { color: var(--text-color); }

/* ─── the day's list ─── */
.day { padding-top: 10px; padding-bottom: 10px; }
.meal { padding: 16px 0; }
.meal + .meal { border-top: 1px solid var(--border-color); }
.meal-head { display: flex; align-items: center; gap: 12px; min-height: 44px; }
.meal-head h2 { margin: 0; font-size: 1.35rem; font-weight: 800; font-stretch: 108%; letter-spacing: -0.03em; }
.meal-kcal { color: var(--text-secondary); font-weight: 600; }
.add-btn { width: 44px; height: 44px; margin-left: auto; flex: none; border-radius: 50%; background: var(--primary-soft); color: var(--primary-color); font-size: 1.4rem; }
.add-btn:hover { background: var(--primary-fill); color: var(--on-primary); }

.entries { list-style: none; margin: 4px 0 0; padding: 0; }
.entry { display: grid; grid-template-columns: minmax(0, 1fr) auto 44px; align-items: center; column-gap: 12px; padding: 7px 0; }
.entry-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-color); }
.entry-sub { grid-column: 1; grid-row: 2; font-size: 0.88rem; color: var(--text-secondary); }
.entry-kcal { grid-row: 1 / 3; grid-column: 2; font-size: 1.15rem; font-weight: 750; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
.del-btn { grid-row: 1 / 3; grid-column: 3; width: 44px; height: 44px; border-radius: 50%; color: var(--text-secondary); font-size: 1.1rem; }

.schema-warning { display: flex; gap: 10px; padding: 12px 14px; border-radius: var(--radius-sm); background: var(--warning-soft); color: var(--text-secondary); font-size: 0.88rem; line-height: 1.5; }
.schema-warning .n-icon { color: var(--warning-color); font-size: 1.1rem; margin-top: 2px; }

/* ─── copying, editing, waiting ─── */
.copy-btn {
	display: inline-flex; align-items: center; gap: 5px; border: none; background: none; cursor: pointer; font: inherit;
	padding: 6px 10px; border-radius: 999px; font-size: 0.82rem; color: var(--text-muted);
}
.copy-btn:hover:not(:disabled) { background: var(--surface-hover); color: var(--text-color); }
.meal-head .copy-btn { margin-left: auto; }
.meal-head .copy-btn + .add-btn { margin-left: 0; }
.copy-day { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 10px 0 4px; font-size: 0.9rem; color: var(--text-secondary); }
.copy-day .copy-btn { color: var(--primary-color); font-weight: 600; background: var(--primary-soft); }
button.entry-name { border: none; background: none; padding: 0; font: inherit; text-align: left; cursor: pointer; }
button.entry-name:hover:not(:disabled) { color: var(--primary-color); }
button.entry-name:disabled { cursor: default; }
.entry.pending .entry-name, .entry.pending .entry-kcal { color: var(--text-muted); }
.entry.pending .entry-sub { color: var(--warning-color); }
.edit-form { grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 0; }
.edit-name { flex: 1 1 140px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text-color); }
.edit-num { width: 110px; }
.edit-slot { width: 130px; }
.edit-kcal { min-width: 70px; text-align: right; font-size: 0.88rem; font-weight: 600; }

/* ─── two-week history ─── */
.h-chart { display: grid; grid-template-columns: repeat(14, minmax(0, 1fr)); margin: 0 -3px 14px; }
.h-col { display: flex; flex-direction: column; gap: 8px; padding: 0 3px; border: 0; background: none; color: var(--text-secondary); font: 600 0.8rem var(--font-family); cursor: pointer; transition: opacity 0.15s; }
.h-col.dim { opacity: 0.4; }
.h-plot { position: relative; height: 210px; display: flex; flex-direction: column-reverse; }
.h-plot i { flex: none; box-sizing: border-box; border-top: 2px solid transparent; border-radius: 6px; background: var(--meal) padding-box; }
.h-plot u { position: absolute; left: -2px; right: -2px; height: 3px; margin-bottom: -1px; border-radius: 2px; background: var(--text-color); }
.h-day { align-self: center; min-width: 26px; padding: 4px 0; border-radius: 99px; text-align: center; }
.h-col.selected .h-day { background: var(--text-color); color: var(--background-color); font-weight: 750; }
@media (max-width: 520px) { .edit-name { flex-basis: 100%; } .h-day { min-width: 100%; } .h-plot { height: 170px; } }
@media (prefers-reduced-motion: reduce) { .seg, .macro-track span { transition: none; } }
</style>
