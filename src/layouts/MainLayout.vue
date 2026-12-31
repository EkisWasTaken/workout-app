<template>
	<div class="layout">
		<TrackBackdrop ref="lanes" :days="weekDays" :view="view" />

		<!-- The whole page scrolls in here, header included; only the dock and the track stay put. -->
		<main ref="mainEl" class="main-content" @scroll.passive="onScroll">
			<header class="topbar">
				<router-link to="/" class="brand" aria-label="Trainlog, go to Today">
					<BrandLogo :size="28" />
					<span class="brand-name">Trainlog</span>
				</router-link>
				<nav class="links" aria-label="More pages">
					<router-link v-for="item in HEADER_LINKS" :key="item.key" :to="item.to" :class="{ active: activeKey === item.key }"
						:aria-current="activeKey === item.key ? 'page' : undefined"><n-icon :component="item.icon" /> {{ item.short || item.label }}</router-link>
				</nav>
				<div class="tools">
					<RaceCountdown class="race" />
					<button class="tool-btn" :title="`Search and more pages (${modKey}+K)`" aria-label="Search and more pages" @click="paletteOpen = true">
						<n-icon :component="SearchOutline" />
					</button>
					<n-popover trigger="click" placement="bottom-end" :show-arrow="false" raw>
						<template #trigger>
							<button class="tool-btn" title="Theme" aria-label="Choose a theme">
								<n-icon :component="ColorPaletteOutline" />
							</button>
						</template>
						<div class="pop theme-pop"><ThemePicker /></div>
					</n-popover>
					<router-link to="/profile" class="tool-btn avatar" :title="displayName" aria-label="Profile & settings">{{ initials }}</router-link>
				</div>
			</header>

			<router-view v-slot="{ Component }">
				<!-- The page scrolls inside <main>, not the window, so the router's own
				     scroll handling never reaches it: every page used to open wherever
				     the last one had been scrolled to. -->
				<transition name="fade" mode="out-in" @before-enter="resetScroll">
					<component :is="Component" />
				</transition>
			</router-view>
		</main>

		<nav class="dock" aria-label="Main">
			<template v-for="(item, i) in DOCK" :key="item.key">
				<n-popover v-if="i === 2" v-model:show="addOpen" trigger="click" placement="top" :show-arrow="false" raw>
					<template #trigger>
						<button class="add" :aria-expanded="addOpen" aria-label="Add something"><n-icon :component="AddOutline" /></button>
					</template>
					<div class="pop add-pop">
						<router-link v-for="a in ADD" :key="a.label" :to="a.to" @click="addOpen = false">
							<n-icon :component="a.icon" /> {{ a.label }}
						</router-link>
					</div>
				</n-popover>
				<router-link :to="item.to" class="dock-link" :class="{ active: activeKey === item.key }"
					:aria-current="activeKey === item.key ? 'page' : undefined">
					<n-icon :component="item.icon" />
					<span>{{ item.short || item.label }}</span>
				</router-link>
			</template>
		</nav>

		<CommandPalette v-model:open="paletteOpen" />
	</div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { NIcon, NPopover } from 'naive-ui'
import {
	AddOutline, CalendarOutline, ColorPaletteOutline, RestaurantOutline, ScaleOutline, SearchOutline, WatchOutline,
} from '@vicons/ionicons5'
import { addDays, format, startOfWeek } from 'date-fns'
import RaceCountdown from '@/components/RaceCountdown.vue'
import BrandLogo from '@/components/BrandLogo.vue'
import CommandPalette from '@/components/CommandPalette.vue'
import ThemePicker from '@/components/theme/ThemePicker.vue'
import TrackBackdrop from '@/components/theme/TrackBackdrop.vue'
import { auth } from '@/auth'
import { settings } from '@/settings'
import { DOCK, HEADER_LINKS } from '@/nav'
import type { TrackView } from '@/components/theme/trackScene'
import { kmOf, loaded, raceGoals, sportOf, today, workouts } from '@/stats'
import { weekLanes } from '@/utils/weekLanes'

const route = useRoute()
/** Sub-pages (a workout) light up the section they belong to. */
const activeKey = computed(() => (route.name === 'Home' && route.query.tab ? 'Progress' : (route.meta.nav as string | undefined) ?? (route.name as string | undefined)))

/** The dialogs behind these live on the schedule, which opens them from the link. */
const ADD = [
	{ label: 'Plan a session', icon: CalendarOutline, to: { name: 'Schedule', query: { open: 'add' } } },
	{ label: 'Log food', icon: RestaurantOutline, to: { name: 'Food' } },
	{ label: 'Import watch files', icon: WatchOutline, to: { name: 'Schedule', query: { open: 'import' } } },
	{ label: 'Log weight', icon: ScaleOutline, to: { name: 'Schedule', query: { open: 'weight' } } },
]
const addOpen = ref(false)
const paletteOpen = ref(false)
const modKey = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'

// ─── the week, as lanes ───────────────────────────────────────────────────────

const lanes = ref<InstanceType<typeof TrackBackdrop> | null>(null)
const monday = computed(() => startOfWeek(today.value, { weekStartsOn: 1 }))
const week = computed(() => weekLanes(workouts.value, format(monday.value, 'yyyy-MM-dd'), sportOf, kmOf))
const weekDays = computed(() => week.value.map(d => d.sport && `--color-${d.sport}-primary`))

const todayLane = computed(() => (today.value.getDay() + 6) % 7)
const raceToday = computed(() => raceGoals.value.some(r => r.date === format(addDays(monday.value, todayLane.value), 'yyyy-MM-dd')))

/** One lap when the app opens; on race day all seven lanes, one after the other. */
watch(loaded, ready => {
	if (!ready) return
	if (raceToday.value) for (let i = 0; i < 7; i++) lanes.value?.lap(i, 4, '--primary-color', i * 0.35)
	else lanes.value?.lap(todayLane.value, 4, '--primary-color')
}, { immediate: true, flush: 'post' })

/** And one, at the pace you ran, when a session this week is ticked off. */
watch(week, (now, before) => {
	if (!loaded.value || !before) return
	now.forEach((d, i) => {
		if (d.done > before[i].done && d.sport) lanes.value?.lap(i, d.lapSecs, `--color-${d.sport}-primary`)
	})
})

// ─── where the camera stands ──────────────────────────────────────────────────

/** Every page has its own place on the track, so going somewhere looks like going somewhere. */
const PLACES: Record<string, Omit<TrackView, 'along'>> = {
	Home: { yaw: 0, pitch: 0.92, zoom: 1 },
	Schedule: { yaw: -0.42, pitch: 0.8, zoom: 1.12 },
	Progress: { yaw: 0.42, pitch: 0.74, zoom: 1.05 },
	Food: { yaw: Math.PI, pitch: 0.95, zoom: 0.94 },
	Templates: { yaw: -0.8, pitch: 0.9, zoom: 1.2 },
	Goals: { yaw: 0.16, pitch: 0.55, zoom: 0.9 },
	ProgressPhotos: { yaw: 0.8, pitch: 0.9, zoom: 1.2 },
	Profile: { yaw: 0, pitch: 1.35, zoom: 1.45 },
}
/** Scrolling runs you down the straight, from the first bend to the last. */
const scrolled = ref(0)
function onScroll() {
	const el = mainEl.value!
	scrolled.value = Math.min(1, el.scrollTop / Math.max(600, el.scrollHeight - el.clientHeight))
}
const view = computed<TrackView>(() => ({ ...(PLACES[activeKey.value ?? ''] ?? PLACES.Home), along: scrolled.value * 2 - 1 }))

// ─── account ──────────────────────────────────────────────────────────────────

/** The name from Profile, else the part of the email before the @. */
const displayName = computed(() =>
	settings.userName?.trim() || auth.user?.email?.split('@')[0] || 'Profile')
const initials = computed(() => {
	const parts = displayName.value.split(/[\s._-]+/).filter(Boolean)
	return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?'
})

const mainEl = ref<HTMLElement | null>(null)
/** Start each page at the top. Profile's own `?focus=` scroll runs after this. */
function resetScroll() {
	mainEl.value?.scrollTo({ top: 0 })
}
</script>

<style scoped>
.layout {
	height: 100vh;
	/* dvh tracks the shrinking mobile URL bar; vh above is the fallback. */
	height: 100dvh;
	width: 100vw;
	position: relative;
	/* Keeps the track's z-index: -1 above this background and below everything else. */
	isolation: isolate;
	background-color: var(--background-color);
	overflow: hidden;
}

.main-content {
	position: relative;
	height: 100%;
	overflow-y: auto;
	overflow-x: hidden;
	box-sizing: border-box;
	padding-bottom: var(--dock-total);
	scroll-padding-bottom: var(--dock-total);
}

/* Same column as .page, so the mark sits right above every title. */
.topbar {
	display: flex;
	align-items: center;
	gap: 28px;
	max-width: 1200px;
	margin: 0 auto;
	padding: calc(16px + env(safe-area-inset-top, 0px)) 28px 8px;
	box-sizing: border-box;
}
.brand { display: flex; align-items: center; gap: 11px; color: var(--text-color); }
.brand-name { font-size: 1.2rem; font-weight: 800; font-stretch: 118%; letter-spacing: -0.03em; }
.links { display: flex; gap: 3px; padding: 4px; border-radius: 999px; background: var(--surface-color); box-shadow: var(--shadow-card); }
.links a { display: flex; align-items: center; gap: 7px; padding: 8px 14px; border-radius: 999px; font-size: 0.92rem; font-weight: 650; color: var(--text-color); }
.links a .n-icon { font-size: 1.05rem; color: var(--primary-color); }
.links a:hover { background: var(--surface-elevated); color: var(--text-color); }
.links a.active { background: var(--text-color); color: var(--background-color); }
.links a.active .n-icon { color: inherit; }
.tools { display: flex; align-items: center; gap: 8px; margin-left: auto; }
/* Solid, because the lanes run right behind them. */
.tool-btn {
	width: 42px;
	height: 42px;
	flex-shrink: 0;
	display: grid;
	place-items: center;
	border: 0;
	border-radius: 50%;
	background: var(--surface-elevated);
	box-shadow: var(--shadow-btn);
	color: var(--text-color);
	font-size: 1.2rem;
	cursor: pointer;
}
.tool-btn:hover { color: var(--primary-color); }
.avatar { font-size: 0.86rem; font-weight: 750; }

.pop { border-radius: var(--radius); background: var(--surface-elevated); border: 1px solid var(--border-color); box-shadow: var(--shadow-pop); }
.theme-pop { width: min(370px, calc(100vw - 90px)); max-height: calc(100dvh - 90px); overflow-y: auto; box-sizing: border-box; padding: 14px; }
.add-pop { display: grid; padding: 8px; }
.add-pop a { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 20px 0 14px; border-radius: 13px; font-weight: 600; color: var(--text-color); }
.add-pop a:hover { background: var(--surface-hover); }
.add-pop .n-icon { font-size: 1.3rem; color: var(--primary-color); }

/* The page fades out before it reaches the dock, so nothing is read through it. */
.layout::after { content: ''; position: absolute; inset: auto 12px 0 0; height: 104px; z-index: 100; pointer-events: none; background: linear-gradient(transparent, color-mix(in srgb, var(--background-color) 94%, transparent) 78%); }

.dock {
	position: absolute;
	z-index: var(--z-chrome);
	left: 50%;
	bottom: calc(16px + env(safe-area-inset-bottom, 0px));
	transform: translateX(-50%);
	display: grid;
	grid-template-columns: repeat(5, 1fr);
	align-items: center;
	width: min(470px, calc(100vw - 24px));
	box-sizing: border-box;
	padding: 6px;
	border-radius: 36px;
	background: var(--surface-elevated);
	border: 1px solid var(--border-color);
	box-shadow: var(--shadow-pop);
}
.dock-link { display: grid; justify-items: center; align-content: center; gap: 2px; min-height: 56px; border-radius: 30px; color: var(--text-secondary); font-size: 0.82rem; font-weight: 650; transition: background 0.2s, color 0.2s; }
.dock-link:not(.active):hover { background: var(--surface-hover); }
.dock-link .n-icon { font-size: 1.4rem; }
.dock-link:hover { color: var(--text-color); }
.dock-link.active { background: var(--text-color); color: var(--background-color); }
.add { justify-self: center; width: 56px; height: 56px; display: grid; place-items: center; border: 0; border-radius: 50%; background: var(--primary-fill); color: var(--on-primary); box-shadow: var(--shadow-btn); font-size: 1.7rem; cursor: pointer; transition: transform 0.3s; }
.add:hover { background: var(--primary-fill-hover); }
.add[aria-expanded='true'] { transform: rotate(45deg); }

@media (max-width: 900px) { .links { display: none; } }
@media (max-width: 768px) { .topbar { gap: 12px; padding-inline: 16px; } }
@media (max-width: 560px) { .race { display: none; } }

.fade-enter-active, .fade-leave-active { transition: opacity 0.16s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
