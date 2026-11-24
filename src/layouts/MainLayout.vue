<template>
	<div class="layout" :class="{ 'is-mobile': isMobile }">
		<!-- Desktop Sidebar -->
		<aside class="sidebar" :class="{ collapsed }">
			<div class="sidebar-header">
				<router-link to="/" class="brand" title="Trainlog · Home">
					<BrandLogo :size="30" />
					<span class="brand-name">Train<span class="brand-accent">log</span></span>
				</router-link>
			</div>

			<!-- Sits on the sidebar's edge so it never takes a row of its own. -->
			<button class="collapse-handle" @click="toggleCollapse"
				:title="collapsed ? 'Expand sidebar' : 'Collapse sidebar'"
				:aria-label="collapsed ? 'Expand sidebar' : 'Collapse sidebar'" :aria-expanded="!collapsed">
				<n-icon :component="collapsed ? ChevronForwardOutline : ChevronBackOutline" />
			</button>

			<nav class="navigation" aria-label="Main">
				<div v-for="(group, gi) in NAV_GROUPS" :key="gi" class="nav-group">
					<div v-if="group.label" class="nav-group-label"><span>{{ group.label }}</span></div>
					<ul>
						<li v-for="item in group.items" :key="item.key">
							<router-link :to="item.to" class="navigation-link" :class="{ active: activeKey === item.key }"
								:aria-current="activeKey === item.key ? 'page' : undefined"
								:title="collapsed ? item.label : undefined">
								<span class="icon"><n-icon :component="item.icon" /></span>
								<span class="label">{{ item.label }}</span>
							</router-link>
						</li>
					</ul>
				</div>
			</nav>

			<div class="sidebar-footer">
				<!-- Who is signed in, one click from their profile. -->
				<router-link to="/profile" class="account" :class="{ active: activeKey === 'Profile' }"
					:title="collapsed ? 'Profile & settings' : undefined">
					<span class="avatar">{{ initials }}</span>
					<span class="account-text">
						<span class="account-name">{{ displayName }}</span>
						<span class="account-sub">{{ auth.user?.email || 'Profile & settings' }}</span>
					</span>
					<n-icon :component="SettingsOutline" class="account-cog" />
				</router-link>
			</div>
		</aside>

		<div class="workspace">
			<!-- Where you are on the left; tools that work on every page on the right. -->
			<header class="topbar">
				<router-link to="/" class="topbar-brand" aria-label="Trainlog · Home">
					<BrandLogo :size="28" />
				</router-link>
				<nav class="breadcrumbs" aria-label="Breadcrumb">
					<ol>
						<li v-for="(c, i) in crumbs" :key="i" :aria-current="i === crumbs.length - 1 ? 'page' : undefined">
							<router-link v-if="c.to && i < crumbs.length - 1" :to="c.to">{{ c.label }}</router-link>
							<span v-else>{{ c.label }}</span>
						</li>
					</ol>
				</nav>
				<div class="topbar-tools">
					<button class="search-trigger" @click="paletteOpen = true" :aria-label="`Search and jump to (${modKey}+K)`">
						<n-icon :component="SearchOutline" />
						<span class="search-text">Search or jump to…</span>
						<kbd class="search-kbd">{{ modKey }} K</kbd>
					</button>
					<RaceCountdown />
					<button class="tool-btn" @click="toggleTheme"
						:title="isDark ? 'Light theme' : 'Dark theme'"
						:aria-label="isDark ? 'Switch to light theme' : 'Switch to dark theme'">
						<n-icon :component="isDark ? SunnyOutline : MoonOutline" />
					</button>
					<router-link to="/profile" class="avatar topbar-avatar" aria-label="Profile & settings">{{ initials }}</router-link>
				</div>
			</header>

			<main ref="mainEl" class="main-content">
				<router-view v-slot="{ Component }">
					<!-- The page scrolls inside <main>, not the window, so the router's own
					     scroll handling never reaches it: every page used to open wherever
					     the last one had been scrolled to. -->
					<transition name="fade" mode="out-in" @before-enter="resetScroll">
						<component :is="Component" />
					</transition>
				</router-view>
			</main>
		</div>

		<!-- Mobile bottom navigation: the daily four, and "More" for everything else. -->
		<nav class="mobile-nav" aria-label="Main">
			<ul>
				<li v-for="item in MOBILE_NAV" :key="item.key">
					<router-link :to="item.to" :class="{ active: activeKey === item.key }"
						:aria-current="activeKey === item.key ? 'page' : undefined">
						<span class="icon"><n-icon :component="item.icon" /></span>
						<span class="mobile-label">{{ item.short || item.label }}</span>
					</router-link>
				</li>
				<li>
					<button :class="{ active: moreActive }" @click="paletteOpen = true" aria-label="More pages and actions">
						<span class="icon"><n-icon :component="AppsOutline" /></span>
						<span class="mobile-label">More</span>
					</button>
				</li>
			</ul>
		</nav>

		<CommandPalette v-model:open="paletteOpen" />
	</div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { RouterLink, RouterView, useRoute, type RouteLocationRaw } from 'vue-router'
import RaceCountdown from '@/components/RaceCountdown.vue'
import BrandLogo from '@/components/BrandLogo.vue'
import CommandPalette from '@/components/CommandPalette.vue'
import { auth } from '@/auth'
import { settings } from '@/settings'
import { NIcon } from 'naive-ui'
import {
	ChevronBackOutline,
	ChevronForwardOutline,
	MoonOutline,
	SunnyOutline,
	SearchOutline,
	SettingsOutline,
	AppsOutline,
} from '@vicons/ionicons5'
import { isDark, toggleTheme } from '@/theme'
import { NAV_GROUPS, MOBILE_NAV, findNav } from '@/nav'

const route = useRoute()
/** Sub-pages (a workout) light up the section they belong to. */
const activeKey = computed(() => (route.meta.nav as string | undefined) ?? (route.name as string | undefined))

/** "More" stands in for every page that isn't on the bottom bar. */
const moreActive = computed(() => !MOBILE_NAV.some(i => i.key === activeKey.value))

/** Group › page › sub-page, all read from the one nav map. */
const crumbs = computed(() => {
	const found = findNav(activeKey.value)
	const out: { label: string; to?: RouteLocationRaw }[] = []
	if (!found) return out
	if (found.group) out.push({ label: found.group })
	out.push({ label: found.item.label, to: found.item.to })
	const sub = route.meta.title as string | undefined
	if (sub && route.name !== found.item.key) out.push({ label: sub })
	return out
})

const paletteOpen = ref(false)
const modKey = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'

// Remembered per browser: it is a layout preference, not account data.
const COLLAPSE_KEY = 'sidebarCollapsed'
function readCollapsed() {
	try { return localStorage.getItem(COLLAPSE_KEY) === '1' } catch { return false }
}
const collapsed = ref(readCollapsed())
watch(collapsed, v => {
	try { localStorage.setItem(COLLAPSE_KEY, v ? '1' : '0') } catch { /* storage blocked */ }
})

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
const isMobile = ref(window.innerWidth <= 768)

function toggleCollapse() {
	collapsed.value = !collapsed.value
}

const handleResize = () => {
	isMobile.value = window.innerWidth <= 768
}

onMounted(() => {
	window.addEventListener('resize', handleResize)
})

onUnmounted(() => {
	window.removeEventListener('resize', handleResize)
})
</script>

<style scoped>
.layout {
	display: flex;
	height: 100vh;
	/* dvh tracks the shrinking mobile URL bar; vh above is the fallback. */
	height: 100dvh;
	width: 100vw;
	position: relative;
	background-color: var(--background-color);
	overflow: hidden;
}

/*
 * Sidebar. Icons sit at a fixed x in both states — only the width changes and
 * the labels fade — so collapsing never makes the rail jump sideways.
 * Geometry: 12px sidebar padding + 12px link padding puts every 20px icon's
 * centre 34px from the left edge, which is also the centre of the 68px rail.
 */
.sidebar {
	position: relative;
	width: var(--sidebar-width);
	background: linear-gradient(180deg, var(--sidebar-bg-top), var(--sidebar-bg-bottom));
	border-right: 1px solid var(--border-color);
	display: flex;
	flex-direction: column;
	transition: width 0.22s ease;
	padding: 0 12px 12px;
	z-index: var(--z-chrome);
	flex-shrink: 0;
}
.sidebar.collapsed { width: var(--sidebar-collapsed-width); }

/* Same height as the top bar, so the two read as one header line. */
.sidebar-header {
	height: var(--topbar-height);
	display: flex;
	align-items: center;
	margin-bottom: 12px;
	border-bottom: 1px solid var(--border-color);
	margin-inline: -12px;
	padding-inline: 12px;
}

.brand {
	display: flex;
	align-items: center;
	gap: 11px;
	/* 7px + half the 30px logo = 22px from the padding edge: the icon column. */
	padding: 4px 7px;
	border-radius: var(--radius-sm);
	text-decoration: none;
	overflow: hidden;
}
.brand:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
.brand-name {
	font-family: var(--font-display);
	font-size: 1.12rem;
	font-weight: 700;
	letter-spacing: -0.02em;
	color: var(--text-color);
	white-space: nowrap;
	transition: opacity 0.15s;
}
.brand-accent { color: var(--primary-color); }

/* Collapse handle on the sidebar's right edge. Shown while the sidebar is
   hovered or focused into; always on touch, where there is no hover. */
.collapse-handle {
	position: absolute;
	top: calc(var(--topbar-height) / 2 - 12px);
	right: -12px;
	width: 24px;
	height: 24px;
	border-radius: 50%;
	border: 1px solid var(--border-color);
	background: var(--surface-elevated);
	color: var(--text-secondary);
	display: flex;
	align-items: center;
	justify-content: center;
	font-size: 0.8rem;
	cursor: pointer;
	opacity: 0;
	box-shadow: 0 2px 8px rgba(0, 0, 0, 0.18);
	transition: opacity 0.15s, color 0.15s, border-color 0.15s;
}
.sidebar:hover .collapse-handle,
.sidebar:focus-within .collapse-handle { opacity: 1; }
.collapse-handle:hover { color: var(--primary-color); border-color: var(--primary-color); }
.collapse-handle:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
@media (hover: none) { .collapse-handle { opacity: 1; } }

.navigation { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; }
.nav-group + .nav-group { margin-top: 18px; }
.navigation ul {
	list-style: none;
	padding: 0;
	margin: 0;
	display: flex;
	flex-direction: column;
	gap: 2px;
}

/* Section label. Collapsed, the words give way to a short rule so the groups
   still read as groups on the rail. */
.nav-group-label {
	height: 22px;
	display: flex;
	align-items: center;
	padding: 0 12px;
	margin-bottom: 4px;
	font-size: 0.68rem;
	font-weight: 600;
	letter-spacing: 0.08em;
	text-transform: uppercase;
	color: var(--text-muted);
	white-space: nowrap;
	position: relative;
}
.nav-group-label span { transition: opacity 0.15s; }
.nav-group-label::after {
	content: '';
	position: absolute;
	left: 12px;
	width: 20px;
	height: 1px;
	background: var(--border-strong);
	opacity: 0;
	transition: opacity 0.15s;
}
.sidebar.collapsed .nav-group-label span { opacity: 0; }
.sidebar.collapsed .nav-group-label::after { opacity: 1; }

.navigation-link {
	display: flex;
	align-items: center;
	gap: 12px;
	width: 100%;
	height: 38px;
	padding: 0 12px;
	color: var(--text-secondary);
	text-decoration: none;
	border-radius: var(--radius-sm);
	white-space: nowrap;
	overflow: hidden;
	transition: background-color 0.15s ease, color 0.15s ease;
	font-size: 0.9rem;
	font-weight: 500;
	font-family: inherit;
	background: transparent;
	border: none;
	cursor: pointer;
	text-align: left;
	box-sizing: border-box;
	position: relative;
}
.navigation-link:hover { background-color: var(--surface-hover); color: var(--text-color); }
.navigation-link:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
.navigation-link.active { background-color: var(--primary-soft); color: var(--text-color); font-weight: 600; }
.navigation-link.active .icon { color: var(--primary-color); }

/* A fixed square keeps every label on the same x, whatever the glyph's width. */
.icon {
	display: flex;
	align-items: center;
	justify-content: center;
	width: var(--nav-icon-size);
	height: var(--nav-icon-size);
	font-size: var(--nav-icon-size);
	flex-shrink: 0;
}

.label, .account-text { overflow: hidden; text-overflow: ellipsis; transition: opacity 0.15s; }
.sidebar.collapsed .label,
.sidebar.collapsed .brand-name,
.sidebar.collapsed .account-text,
.sidebar.collapsed .account-cog { opacity: 0; pointer-events: none; }

.sidebar-footer {
	margin-top: auto;
	padding-top: 10px;
	border-top: 1px solid var(--border-color);
}

.account {
	display: flex;
	align-items: center;
	gap: 10px;
	/* 7px + half the 30px avatar = 22px from the padding edge: the icon column. */
	padding: 6px 8px 6px 7px;
	border-radius: var(--radius-sm);
	text-decoration: none;
	overflow: hidden;
	transition: background-color 0.15s;
}
.account:hover { background: var(--surface-hover); }
.account:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; }
.account.active { background: var(--primary-soft); }
.account-cog { margin-left: auto; color: var(--text-muted); font-size: 1rem; flex-shrink: 0; transition: opacity 0.15s; }
.account:hover .account-cog { color: var(--text-color); }

.avatar {
	width: 30px;
	height: 30px;
	border-radius: 50%;
	flex-shrink: 0;
	display: flex;
	align-items: center;
	justify-content: center;
	background: var(--primary-soft);
	color: var(--primary-color);
	box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--primary-color) 35%, transparent);
	font-family: var(--font-display);
	font-size: 0.74rem;
	font-weight: 700;
	letter-spacing: 0.02em;
	text-decoration: none;
}
.account-text { display: flex; flex-direction: column; min-width: 0; line-height: 1.25; }
.account-name, .account-sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.account-name { font-size: 0.86rem; font-weight: 600; color: var(--text-color); }
.account-sub { font-size: 0.72rem; color: var(--text-muted); }

/* ── Workspace: top bar over the scrolling page ───────────────────────────── */
.workspace {
	flex: 1;
	min-width: 0;
	display: flex;
	flex-direction: column;
}

.topbar {
	height: var(--topbar-height);
	flex-shrink: 0;
	display: flex;
	align-items: center;
	gap: 16px;
	padding: 0 20px 0 28px;
	border-bottom: 1px solid var(--border-color);
	background: var(--background-color);
}
.topbar-brand { display: none; }

.breadcrumbs { min-width: 0; flex: 1; }
.breadcrumbs ol {
	display: flex;
	align-items: center;
	list-style: none;
	margin: 0;
	padding: 0;
	font-size: 0.86rem;
	white-space: nowrap;
	overflow: hidden;
}
.breadcrumbs li { color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; }
.breadcrumbs li + li::before { content: '/'; margin: 0 9px; color: var(--border-strong); }
.breadcrumbs li[aria-current='page'] { color: var(--text-color); font-weight: 600; }
.breadcrumbs a { color: var(--text-muted); }
.breadcrumbs a:hover { color: var(--text-color); }

.topbar-tools { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }

.search-trigger {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	height: 34px;
	width: 260px;
	padding: 0 6px 0 11px;
	border: 1px solid var(--border-color);
	border-radius: var(--radius-sm);
	background: var(--surface-color);
	color: var(--text-muted);
	font: inherit;
	font-size: 0.84rem;
	cursor: pointer;
	transition: border-color 0.15s, color 0.15s;
}
.search-trigger:hover { border-color: var(--border-strong); color: var(--text-secondary); }
.search-text { flex: 1; text-align: left; }
.search-kbd {
	padding: 2px 6px;
	border: 1px solid var(--border-color);
	border-radius: 5px;
	background: var(--surface-2);
	font-family: inherit;
	font-size: 0.7rem;
	font-weight: 600;
}

.tool-btn {
	width: 34px;
	height: 34px;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border: 1px solid transparent;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--text-secondary);
	font-size: 1.1rem;
	cursor: pointer;
	transition: background-color 0.15s, color 0.15s;
}
.tool-btn:hover { background: var(--surface-hover); color: var(--text-color); }
/* The sidebar already shows who you are on desktop. */
.topbar-avatar { display: none; }

@media (max-width: 1100px) {
	.search-trigger { width: auto; }
	.search-text, .search-kbd { display: none; }
}

.main-content {
	flex: 1;
	min-width: 0;
	overflow-y: auto;
	/* No z-index here: it would create a stacking context and trap modals
	   beneath the bottom nav. */
	position: relative;
	width: 100%;
}

/* Mobile bottom nav */
.mobile-nav {
	display: none;
	position: fixed;
	bottom: 0;
	left: 0;
	width: 100%;
	/* The bar is nav-height tall; the inset is extra room under it, not a squeeze. */
	height: var(--mobile-nav-total);
	padding-bottom: env(safe-area-inset-bottom, 0px);
	background-color: color-mix(in srgb, var(--surface-color) 92%, transparent);
	backdrop-filter: blur(12px);
	border-top: 1px solid var(--border-color);
	z-index: var(--z-chrome);
	box-sizing: border-box;
}
.mobile-nav ul {
	display: flex;
	justify-content: space-around;
	align-items: center;
	height: var(--mobile-nav-height);
	padding: 0;
	margin: 0;
	list-style: none;
}
.mobile-nav li { flex: 1; height: 100%; }
.mobile-nav a,
.mobile-nav button {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	width: 100%;
	color: var(--text-muted);
	text-decoration: none;
	font: inherit;
	font-size: 0.72rem;
	font-weight: 500;
	gap: 3px;
	height: 100%;
	background: none;
	border: none;
	cursor: pointer;
	position: relative;
}
.mobile-nav .icon { width: auto; height: auto; font-size: 1.3rem; }
.mobile-nav .active { color: var(--primary-color); font-weight: 600; }
/* A short bar over the active tab, so the selection reads at a glance. */
.mobile-nav .active::before {
	content: '';
	position: absolute;
	top: 0;
	left: 50%;
	width: 28px;
	height: 2px;
	margin-left: -14px;
	border-radius: 0 0 2px 2px;
	background: var(--primary-color);
}

@media (max-width: 768px) {
	.sidebar { display: none !important; }
	.mobile-nav { display: block !important; }
	.topbar { gap: 10px; padding: 0 12px 0 16px; padding-top: env(safe-area-inset-top, 0px); height: calc(var(--topbar-height) + env(safe-area-inset-top, 0px)); }
	.topbar-brand { display: flex; }
	.topbar-avatar { display: flex; }
	/* Every page opens with its own title just below; a crumb here would repeat it. */
	.breadcrumbs { visibility: hidden; }
	.topbar-tools { gap: 6px; }
	/* No height override: .main-content is `flex: 1` in a column flex container,
	   so flex sizing wins and any `height` here is silently ignored. Reserve the
	   nav's space with padding on the scroll container instead. */
	.main-content {
		padding-bottom: calc(var(--mobile-nav-total) + 12px);
		scroll-padding-bottom: var(--mobile-nav-total);
	}
}

.fade-enter-active, .fade-leave-active { transition: opacity 0.16s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
