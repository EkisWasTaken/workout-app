<script setup lang="ts">
/**
 * Pick everything you ate at one meal, then add it in one go.
 *
 * Opens on what you usually have at this meal with last time's portion filled in,
 * so a normal breakfast is a few taps. Categories are for browsing; typing
 * searches everything, and a name that isn't in the library is logged by kcal.
 */
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { NButton, NIcon, NInput, NInputNumber } from 'naive-ui'
import { AddOutline, CheckmarkOutline, RemoveOutline } from '@vicons/ionicons5'
import CustomModal from '@/components/CustomModal.vue'
import { foods, mealFoods } from '@/food'
import { portion } from '@/utils/meals'
import { categoryOf, firstPortion, FOOD_CATEGORIES, portionChoices, portionGrams, usageFor, type Portion, type Serving } from '@/utils/foodPicker'
import type { AddMealEntryPayload, FoodCategory, FoodItem, MealEntry, MealSlot } from '@/types'

const props = defineProps<{
	/** The meal being filled, or null when closed. */
	slotKey: MealSlot | null
	slotLabel: string
	/** Your latest entries, newest first. */
	recent: MealEntry[]
	/** kcal left today, or null without a target. */
	left: number | null
	saving: boolean
}>()
export type PickedFood = Omit<AddMealEntryPayload, 'date' | 'meal'>
const emit = defineEmits<{ close: []; add: [PickedFood[]]; library: [] }>()

type Per100 = Pick<FoodItem, 'kcal_per_100g' | 'protein_per_100g' | 'carbs_per_100g' | 'fat_per_100g'>
interface Item {
	key: string
	name: string
	id: number | null
	/** Null for something logged by kcal alone. */
	per100: Per100 | null
	serving: Serving | null
	/** A saved meal's full weight. */
	whole: number | null
	category: FoodCategory | 'meals' | null
	used: number[]
	score: number
	kcal: number
}

const usage = computed(() => usageFor(props.slotKey ?? 'snack', props.recent))
const items = computed<Item[]>(() => {
	const use = (key: string) => ({ key, used: usage.value.get(key)?.grams ?? [], score: usage.value.get(key)?.score ?? 0, kcal: 0 })
	const known = [
		...mealFoods.value.map(m => ({ ...use(`m:${m.meal.id}`), name: m.meal.name, id: m.meal.id, per100: m, serving: null, whole: m.totalGrams, category: 'meals' as const })),
		...foods.value.map(f => ({
			...use(`f:${f.id}`), name: f.name, id: f.id, per100: f, whole: null, category: categoryOf(f),
			serving: f.serving_g ? { g: f.serving_g, name: f.serving_name || 'serving' } : null,
		})),
	]
	const typed = [...usage.value].filter(([k]) => k.startsWith('q:')).map(([key, u]) =>
		({ ...use(key), name: key.slice(2), id: null, per100: null, serving: null, whole: null, category: null, kcal: u.kcal }))
	return [...known, ...typed]
})

// ─── what is on screen ───
type Tab = 'usual' | 'all' | 'meals' | FoodCategory
const tab = ref<Tab>('usual')
const query = ref('')
const usual = computed(() => items.value.filter(i => i.score > 0).sort((a, b) => b.score - a.score).slice(0, 14))
const tabs = computed(() => {
	const has = (k: string) => items.value.some(i => i.category === k)
	return [
		...(usual.value.length ? [{ key: 'usual' as Tab, label: 'Usual' }] : []),
		...(has('meals') ? [{ key: 'meals' as Tab, label: 'Your meals' }] : []),
		...FOOD_CATEGORIES.filter(c => has(c.key)),
		...(items.value.some(i => i.category) ? [{ key: 'all' as Tab, label: 'All' }] : []),
	]
})
const shown = computed(() => {
	const words = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean)
	if (!words.length && tab.value === 'usual') return usual.value
	return items.value
		.filter(i => (words.length ? words.every(w => i.name.toLowerCase().includes(w)) : tab.value === 'all' ? i.category : i.category === tab.value))
		.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
})
/** Typed text that isn't already a food: offer it by kcal. */
const newName = computed(() => {
	const q = query.value.trim().slice(0, 120)
	return q && !items.value.some(i => i.name.toLowerCase() === q.toLowerCase()) ? q : ''
})

// ─── what you have picked ───
const list = ref<HTMLElement | null>(null)
interface Chosen extends Portion { item: Item }
const picks = reactive(new Map<string, Chosen>())
const start = (i: Item): Portion => (i.per100 ? firstPortion(i.used, i.serving, i.whole) : { amount: i.kcal, unit: 'g' })
function toggle(i: Item) {
	if (!picks.delete(i.key)) picks.set(i.key, { item: i, ...start(i) })
}
function addTyped() {
	const name = newName.value
	picks.set(`q:${name}`, { item: { key: `q:${name}`, name, id: null, per100: null, serving: null, whole: null, category: null, used: [], score: 0, kcal: 0 }, amount: 0, unit: 'g' })
	query.value = ''
	nextTick(() => list.value?.querySelector('input')?.focus())
}
/** Enter takes the best match and clears the box for the next food. */
function pickFirst() {
	const first = shown.value[0]
	if (!query.value.trim()) return
	if (!first) return addTyped()
	if (!picks.has(first.key)) toggle(first)
	query.value = ''
}
/** Picks from another category or an earlier search stay on top, so nothing you chose goes out of sight. */
const rows = computed(() => {
	const listed = new Set(shown.value.map(i => i.key))
	const extra = [...picks.values()].filter(p => !listed.has(p.item.key)).map(p => p.item).reverse()
	return [...(query.value.trim() ? [] : extra), ...shown.value]
})

const nutrition = (i: Item, p: Portion) => (i.per100
	? portion(i.per100, portionGrams(p, i.serving))
	: { kcal: Math.round(p.amount), protein_g: null, carbs_g: null, fat_g: null })
const words = (i: Item, p: Portion) => {
	if (!i.per100) return 'by calories'
	const n = p.amount === 0.5 ? '½' : p.amount === 0.25 ? '¼' : String(p.amount)
	if (p.unit === 'serving') return p.amount > 1 ? `${n} × ${i.serving!.name}` : `${n} ${i.serving!.name}`
	return i.whole && p.amount === i.whole ? `all of it, ${p.amount} g` : `${n} g`
}
const chosen = computed(() => [...picks.values()].filter(p => p.amount > 0))
/** Something picked without an amount: say so, rather than leave it out quietly. */
const unfinished = computed(() => [...picks.values()].find(p => !(p.amount > 0))?.item ?? null)
const total = computed(() => chosen.value.reduce((s, p) => s + nutrition(p.item, p).kcal, 0))

const stepOf = (p: Chosen) => (!p.item.per100 ? 50 : p.unit === 'serving' ? 0.5 : p.amount < 50 ? 5 : 10)
function step(p: Chosen, dir: 1 | -1) {
	const s = stepOf(p)
	p.amount = Math.min(10000, Math.max(s, Math.round((p.amount + dir * s) * 100) / 100))
}
/** Switching unit keeps about the same weight. */
function setUnit(p: Chosen, unit: Portion['unit']) {
	const s = p.item.serving
	if (!s || unit === p.unit) return
	p.amount = unit === 'serving' ? Math.max(0.25, Math.round((p.amount / s.g) * 4) / 4) : Math.round(p.amount * s.g)
	p.unit = unit
}

function submit() {
	if (!chosen.value.length || unfinished.value || props.saving) return
	emit('add', chosen.value.map(p => ({
		name: p.item.name.trim().slice(0, 120), ...nutrition(p.item, p),
		grams: p.item.per100 ? Math.round(portionGrams(p, p.item.serving) * 10) / 10 : null,
		food_id: p.item.key.startsWith('f:') ? p.item.id : null,
		saved_meal_id: p.item.key.startsWith('m:') ? p.item.id : null,
	})))
}

watch(() => props.slotKey, k => {
	if (!k) return
	picks.clear()
	query.value = ''
	tab.value = tabs.value[0]?.key ?? 'all'
})
const fmt = (n: number) => Math.round(n).toLocaleString()
</script>

<template>
	<CustomModal :show="slotKey !== null" :title="`Add to ${slotLabel.toLowerCase()}`" @update:show="emit('close')">
		<form class="fp" @submit.prevent="submit">
			<div class="fp-top">
				<n-input v-model:value="query" placeholder="Search, or type anything" clearable :input-props="{ 'aria-label': 'Search your foods', enterkeyhint: 'search' }"
					@keydown.enter.prevent="pickFirst" />
				<div v-if="!query.trim() && tabs.length > 1" class="fp-tabs" role="group" aria-label="Categories">
					<button v-for="t in tabs" :key="t.key" type="button" class="fp-chip" :aria-pressed="tab === t.key" @click="tab = t.key">{{ t.label }}</button>
				</div>
			</div>

			<ul ref="list" class="fp-list">
				<li v-for="i in rows" :key="i.key" class="fp-item" :class="{ on: picks.has(i.key) }">
					<button type="button" class="fp-row" :aria-pressed="picks.has(i.key)" @click="toggle(i)">
						<span class="fp-name">{{ i.name }}<small>{{ words(i, picks.get(i.key) ?? start(i)) }}</small></span>
						<span class="fp-kcal">{{ fmt(nutrition(i, picks.get(i.key) ?? start(i)).kcal) }}<small> kcal</small></span>
						<span class="fp-mark"><n-icon :component="picks.has(i.key) ? CheckmarkOutline : AddOutline" /></span>
					</button>
					<div v-for="p in picks.has(i.key) ? [picks.get(i.key)!] : []" :key="i.key" class="fp-portion">
						<div v-if="i.per100" class="fp-sizes">
							<button v-for="c in portionChoices(i.used, i.serving, i.whole)" :key="c.unit + c.amount" type="button" class="fp-chip"
								:aria-pressed="c.amount === p.amount && c.unit === p.unit" @click="Object.assign(p, c)">{{ words(i, c) }}</button>
						</div>
						<div class="fp-exact">
							<button type="button" class="fp-step" :aria-label="`Less ${i.name}`" @click="step(p, -1)"><n-icon :component="RemoveOutline" /></button>
							<n-input-number :value="p.amount || null" :min="0" :max="10000" :show-button="false" :placeholder="i.per100 ? 'Amount' : 'kcal'"
								:input-props="{ 'aria-label': `Amount of ${i.name}`, inputmode: 'decimal' }" class="fp-num" @update:value="v => p.amount = v ?? 0">
								<template v-if="!i.serving" #suffix>{{ i.per100 ? 'g' : 'kcal' }}</template>
							</n-input-number>
							<button type="button" class="fp-step" :aria-label="`More ${i.name}`" @click="step(p, 1)"><n-icon :component="AddOutline" /></button>
							<div v-if="i.serving" class="fp-units" role="group" aria-label="Unit">
								<button type="button" class="fp-chip" :aria-pressed="p.unit === 'serving'" @click="setUnit(p, 'serving')">{{ i.serving.name }}</button>
								<button type="button" class="fp-chip" :aria-pressed="p.unit === 'g'" @click="setUnit(p, 'g')">grams</button>
							</div>
						</div>
					</div>
				</li>
				<li v-if="newName" class="fp-item">
					<button type="button" class="fp-row" @click="addTyped">
						<span class="fp-name">{{ newName }}<small>Not in your foods. Add it by calories.</small></span>
						<span class="fp-mark"><n-icon :component="AddOutline" /></span>
					</button>
				</li>
			</ul>
			<p v-if="!items.some(i => i.category) && !query.trim()" class="fp-empty">
				Type what you ate to add it by calories, or
				<button type="button" class="fp-link" @click="emit('library')">save foods you eat often</button>
				to add them by weight.
			</p>

			<div class="fp-foot">
				<p aria-live="polite">
					<span v-if="unfinished">{{ unfinished.per100 ? 'How much' : 'How many calories' }} was the {{ unfinished.name }}?</span>
					<template v-else-if="chosen.length">
						<strong>{{ fmt(total) }} kcal</strong>
						<span v-if="left !== null">{{ left - total >= 0 ? `${fmt(left - total)} left after this` : `${fmt(total - left)} over after this` }}</span>
					</template>
					<span v-else>Tap everything you ate.</span>
				</p>
				<n-button type="primary" attr-type="submit" size="large" :loading="saving" :disabled="!chosen.length || !!unfinished">
					{{ picks.size > 1 ? `Add ${picks.size} foods` : 'Add' }}
				</n-button>
			</div>
		</form>
	</CustomModal>
</template>

<style scoped>
@import './food-shared.css';

/* A steady height, so switching category doesn't make the dialog jump. The list scrolls; search and total stay put. */
.fp { display: flex; flex-direction: column; height: min(660px, calc(90dvh - 130px)); margin: -4px calc(var(--x) * -1) calc((var(--y) + env(safe-area-inset-bottom, 0px)) * -1); }
.fp-top { padding: 0 var(--x) 12px; border-bottom: 1px solid var(--border-color); }
.fp-tabs { display: flex; gap: 6px; margin: 12px calc(var(--x) * -1) 0; padding: 0 var(--x) 2px; overflow-x: auto; scrollbar-width: none; }
@media (min-width: 769px) { .fp-tabs { flex-wrap: wrap; } }

.fp-list { flex: 1; min-height: 0; list-style: none; margin: 0; padding: 6px 12px; overflow-y: auto; overscroll-behavior: contain; }
.fp-item { border-radius: var(--radius-sm); }
.fp-item.on { background: var(--surface-2); margin: 4px 0; }
.fp-row {
	width: 100%; min-height: 56px; padding: 8px; display: grid; grid-template-columns: minmax(0, 1fr) auto 36px; align-items: center; gap: 12px;
	border: none; border-radius: var(--radius-sm); background: none; color: var(--text-color); font: inherit; text-align: left; cursor: pointer;
}
.fp-row:hover { background: var(--surface-hover); }
.fp-name { font-size: 1rem; font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
.fp-name small { display: block; font-size: 0.85rem; font-weight: 500; color: var(--text-muted); }
.fp-kcal { font-weight: 700; font-variant-numeric: tabular-nums; }
.fp-kcal small { font-weight: 500; color: var(--text-muted); }
.fp-mark { grid-column: 3; width: 36px; height: 36px; display: grid; place-items: center; border-radius: 50%; background: var(--primary-soft); color: var(--primary-color); font-size: 1.15rem; }
.on .fp-mark { background: var(--primary-color); color: var(--surface-elevated); }

.fp-portion { display: flex; flex-direction: column; gap: 10px; padding: 2px 8px 12px; }
.fp-sizes { display: flex; flex-wrap: wrap; gap: 6px; }
.fp-exact { display: flex; align-items: center; gap: 6px; }
.fp-num { width: 104px; }
.fp-step { width: 40px; height: 40px; flex: none; display: grid; place-items: center; border: none; border-radius: 50%; background: var(--surface-hover); color: var(--text-color); font-size: 1.1rem; cursor: pointer; }
.fp-units { display: flex; gap: 6px; margin-left: auto; }

.fp-empty { padding: 0 20px 20px; margin: 0; font-size: 0.92rem; line-height: 1.5; color: var(--text-secondary); }
.fp-link { border: none; background: none; padding: 0; font: inherit; cursor: pointer; color: var(--primary-color); text-decoration: underline; text-underline-offset: 2px; }
.fp-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px var(--x) calc(14px + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--border-color); }
.fp-foot p { margin: 0; font-size: 0.88rem; color: var(--text-secondary); }
.fp-foot strong { display: block; font-size: 1.15rem; color: var(--text-color); }
</style>
