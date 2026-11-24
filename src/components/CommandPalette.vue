<template>
	<Teleport to="body">
		<transition name="palette">
			<div v-if="open" class="palette-overlay" @mousedown.self="close">
				<div class="palette" role="dialog" aria-modal="true" aria-label="Search and jump to">
					<div class="palette-search">
						<n-icon :component="SearchOutline" class="search-icon" />
						<input ref="inputEl" v-model="query" type="text" placeholder="Search pages and actions…"
							role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"
							:aria-activedescendant="results[active] ? `palette-opt-${active}` : undefined"
							@keydown.down.prevent="move(1)" @keydown.up.prevent="move(-1)"
							@keydown.enter.prevent="run(results[active])" @keydown.esc.prevent="close" />
						<kbd class="esc">Esc</kbd>
					</div>

					<ul id="palette-list" ref="listEl" class="palette-list" role="listbox">
						<template v-for="(cmd, i) in results" :key="cmd.id">
							<li v-if="i === 0 || results[i - 1].group !== cmd.group" class="palette-group" role="presentation">
								{{ cmd.group }}
							</li>
							<li :id="`palette-opt-${i}`" role="option" :aria-selected="i === active" class="palette-item"
								:class="{ active: i === active }" @mousemove="active = i" @click="run(cmd)">
								<span class="item-icon"><n-icon :component="cmd.icon" /></span>
								<span class="item-label">{{ cmd.label }}</span>
								<span v-if="cmd.hint" class="item-hint">{{ cmd.hint }}</span>
							</li>
						</template>
						<li v-if="!results.length" class="palette-empty">Nothing matches “{{ query }}”.</li>
					</ul>

					<footer class="palette-foot">
						<span><kbd>↑</kbd><kbd>↓</kbd> to move</span>
						<span><kbd>Enter</kbd> to open</span>
					</footer>
				</div>
			</div>
		</transition>
	</Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch, markRaw, type Component } from 'vue'
import { useRouter, type RouteLocationRaw } from 'vue-router'
import { NIcon } from 'naive-ui'
import {
	SearchOutline, AddCircleOutline, TrendingUpOutline, WatchOutline, RestaurantOutline,
	MoonOutline, SunnyOutline, BarbellOutline, WalkOutline, BicycleOutline, BodyOutline,
	ListOutline, FastFoodOutline, ReturnDownForwardOutline, PulseOutline,
} from '@vicons/ionicons5'
import { NAV_GROUPS, PROFILE_ITEM } from '@/nav'
import { isDark, toggleTheme } from '@/theme'

const open = defineModel<boolean>('open', { required: true })

interface Command {
	id: string
	group: string
	label: string
	icon: Component
	hint?: string
	/** Extra words the search should match. */
	keywords?: string
	to?: RouteLocationRaw
	action?: () => void
}

const router = useRouter()
const query = ref('')
const active = ref(0)
const inputEl = ref<HTMLInputElement | null>(null)
const listEl = ref<HTMLElement | null>(null)
let returnFocus: HTMLElement | null = null

const icon = (c: Component) => markRaw(c)

const commands = computed<Command[]>(() => [
	{ id: 'add', group: 'Actions', label: 'Add a session', icon: icon(AddCircleOutline), hint: 'Schedule', keywords: 'new workout run gym plan', to: { name: 'Schedule', query: { open: 'add' } } },
	{ id: 'log-food', group: 'Actions', label: 'Log food', icon: icon(RestaurantOutline), hint: 'Food', keywords: 'meal eat calories diary', to: { name: 'Food' } },
	{ id: 'build', group: 'Actions', label: 'Build a training plan', icon: icon(TrendingUpOutline), hint: 'Schedule', keywords: 'race block phases', to: { name: 'Schedule', query: { open: 'plan' } } },
	{ id: 'import', group: 'Actions', label: 'Import watch files', icon: icon(WatchOutline), hint: '.fit .gpx .tcx', keywords: 'garmin upload activity', to: { name: 'Schedule', query: { open: 'import' } } },
	{ id: 'theme', group: 'Actions', label: isDark.value ? 'Switch to light theme' : 'Switch to dark theme', icon: icon(isDark.value ? SunnyOutline : MoonOutline), keywords: 'appearance mode', action: toggleTheme },
	...[...NAV_GROUPS.flatMap(g => g.items), PROFILE_ITEM].map(i => ({
		id: `page-${i.key}`, group: 'Pages', label: i.label, icon: i.icon, to: i.to,
	})),
	{ id: 'fitness', group: 'Sections', label: 'Fitness & form', icon: icon(PulseOutline), hint: 'Home', keywords: 'training load fatigue ctl atl tsb', to: { name: 'Home', query: { tab: 'fitness' } } },
	{ id: 'running', group: 'Sections', label: 'Running progress', icon: icon(WalkOutline), hint: 'Home', keywords: 'pace vdot', to: { name: 'Home', query: { tab: 'running' } } },
	{ id: 'gym', group: 'Sections', label: 'Gym progress', icon: icon(BarbellOutline), hint: 'Home', keywords: 'lifts strength', to: { name: 'Home', query: { tab: 'gym' } } },
	{ id: 'bike', group: 'Sections', label: 'Bike progress', icon: icon(BicycleOutline), hint: 'Home', keywords: 'cycling ride', to: { name: 'Home', query: { tab: 'bike' } } },
	{ id: 'body', group: 'Sections', label: 'Body & weight', icon: icon(BodyOutline), hint: 'Home', keywords: 'weight scale', to: { name: 'Home', query: { tab: 'body' } } },
	{ id: 'foods', group: 'Sections', label: 'Food library', icon: icon(FastFoodOutline), hint: 'Food', to: { name: 'Food', query: { tab: 'foods' } } },
	{ id: 'meals', group: 'Sections', label: 'Saved meals', icon: icon(ReturnDownForwardOutline), hint: 'Food', to: { name: 'Food', query: { tab: 'meals' } } },
	{ id: 'exercises', group: 'Sections', label: 'Exercise library', icon: icon(ListOutline), hint: 'Templates', to: { name: 'Templates', query: { tab: 'exercises' } } },
])

const results = computed(() => {
	const words = query.value.toLowerCase().split(/\s+/).filter(Boolean)
	if (!words.length) return commands.value
	return commands.value.filter(c => {
		const hay = `${c.label} ${c.hint ?? ''} ${c.group} ${c.keywords ?? ''}`.toLowerCase()
		return words.every(w => hay.includes(w))
	})
})

watch(results, () => { active.value = 0 })

function move(step: number) {
	const n = results.value.length
	if (!n) return
	active.value = (active.value + step + n) % n
	nextTick(() => listEl.value?.querySelector('.palette-item.active')?.scrollIntoView({ block: 'nearest' }))
}

function run(cmd: Command | undefined) {
	if (!cmd) return
	close()
	if (cmd.action) cmd.action()
	else if (cmd.to) router.push(cmd.to)
}

function close() {
	open.value = false
}

watch(open, isOpen => {
	if (isOpen) {
		returnFocus = document.activeElement as HTMLElement | null
		query.value = ''
		active.value = 0
		nextTick(() => inputEl.value?.focus())
	} else {
		returnFocus?.focus?.()
	}
})

function onKey(e: KeyboardEvent) {
	if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
		e.preventDefault()
		open.value = !open.value
	}
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<style scoped>
.palette-overlay {
	position: fixed;
	inset: 0;
	z-index: var(--z-modal);
	display: flex;
	justify-content: center;
	align-items: flex-start;
	padding: 12vh 16px 16px;
	background: rgba(0, 0, 0, 0.5);
	backdrop-filter: blur(2px);
}
.palette {
	width: 100%;
	max-width: 580px;
	max-height: 70vh;
	display: flex;
	flex-direction: column;
	background: var(--surface-elevated);
	border: 1px solid var(--border-color);
	border-radius: var(--radius);
	box-shadow: var(--shadow-pop);
	overflow: hidden;
}
.palette-search {
	display: flex;
	align-items: center;
	gap: 10px;
	padding: 0 14px;
	border-bottom: 1px solid var(--border-color);
}
.search-icon { color: var(--text-muted); font-size: 1.1rem; flex-shrink: 0; }
.palette-search input {
	flex: 1;
	min-width: 0;
	height: 52px;
	border: none;
	outline: none;
	background: transparent;
	color: var(--text-color);
	font: inherit;
	font-size: 1rem;
}
.palette-search input::placeholder { color: var(--text-muted); }

kbd {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	min-width: 20px;
	height: 20px;
	padding: 0 5px;
	border: 1px solid var(--border-color);
	border-bottom-width: 2px;
	border-radius: 5px;
	background: var(--surface-2);
	color: var(--text-muted);
	font-family: inherit;
	font-size: 0.7rem;
	font-weight: 600;
}

.palette-list {
	list-style: none;
	margin: 0;
	padding: 6px;
	overflow-y: auto;
}
.palette-group {
	padding: 10px 10px 4px;
	font-size: 0.7rem;
	font-weight: 600;
	letter-spacing: 0.06em;
	text-transform: uppercase;
	color: var(--text-muted);
}
.palette-item {
	display: flex;
	align-items: center;
	gap: 11px;
	padding: 9px 10px;
	border-radius: var(--radius-sm);
	color: var(--text-secondary);
	font-size: 0.9rem;
	cursor: pointer;
}
.palette-item.active { background: var(--primary-soft); color: var(--text-color); }
.item-icon { display: flex; font-size: 1.05rem; color: var(--text-muted); }
.palette-item.active .item-icon { color: var(--primary-color); }
.item-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.item-hint { font-size: 0.76rem; color: var(--text-muted); }
.palette-empty { padding: 22px 10px; text-align: center; color: var(--text-muted); font-size: 0.88rem; }

.palette-foot {
	display: flex;
	gap: 16px;
	padding: 9px 14px;
	border-top: 1px solid var(--border-color);
	font-size: 0.74rem;
	color: var(--text-muted);
}
.palette-foot kbd { margin-right: 3px; }
@media (hover: none) { .palette-foot, .esc { display: none; } }

.palette-enter-active, .palette-leave-active { transition: opacity 0.14s ease; }
.palette-enter-active .palette, .palette-leave-active .palette { transition: transform 0.14s ease; }
.palette-enter-from, .palette-leave-to { opacity: 0; }
.palette-enter-from .palette, .palette-leave-to .palette { transform: translateY(-6px) scale(0.99); }
</style>
