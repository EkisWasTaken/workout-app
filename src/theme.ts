// src/theme.ts
//
// The themes, and everything that has to follow when one is picked.
//
// Each theme is a block of colour tokens in `styles/themes.css`, and everything
// in the app is written against those, so switching is one attribute — except
// for two things that custom properties cannot reach, and this module exists
// for those two:
//
//   **Naive UI** takes its palette as JS values, not custom properties, and its
//   components carry a compiled dark or light theme of their own. Without this
//   the library's buttons, inputs, dropdowns and modals would stay dark over a
//   white page.
//
//   **Charts** read colours through `getComputedStyle` and memoise them, so the
//   cache has to be dropped when the ground changes.
import { ref, computed, nextTick } from 'vue'
import { darkTheme, GlobalThemeOverrides } from 'naive-ui'
import { clearSportColorCache } from './utils/workouts'
import { motionOK } from './components/charts/motion'

export const THEMES = [
	{ value: 'dusk', label: 'Blue track', base: 'dark' },
	{ value: 'ember', label: 'Red track', base: 'dark' },
	{ value: 'night', label: 'Night run', base: 'dark' },
	{ value: 'pine', label: 'Forest trail', base: 'dark' },
	{ value: 'violet', label: 'Purple track', base: 'dark' },
	{ value: 'daybreak', label: 'Daylight', base: 'light' },
	{ value: 'sunrise', label: 'Sunrise', base: 'light' },
	{ value: 'infield', label: 'Infield', base: 'light' },
] as const

export type ThemeName = typeof THEMES[number]['value']

/** Themes that are gone, and the nearest one still here, so a saved choice keeps its light or dark. */
const RETIRED: Record<string, ThemeName> = { light: 'daybreak', dark: 'dusk', aurora: 'dusk', lagoon: 'dusk', dunes: 'ember' }

const STORAGE_KEY = 'theme'

/**
 * Which theme to start in.
 *
 * A saved choice always wins — someone who picked light on a machine set to
 * dark meant it. Absent one, follow the operating system, because that is the
 * answer the person has already given everywhere else.
 *
 * Pure, so the decision is testable without a DOM.
 */
export function resolveInitialTheme(saved: string | null, prefersDark: boolean): ThemeName {
	return THEMES.find(t => t.value === saved)?.value ?? RETIRED[saved ?? ''] ?? (prefersDark ? 'dusk' : 'daybreak')
}

export const theme = ref<ThemeName>('dusk')

const current = computed(() => THEMES.find(t => t.value === theme.value)!)

/** Whether the current theme is dark or light. */
export const themeBase = computed(() => current.value.base)

/** Naive's own light theme is `null`; it is the library's default. */
export const naiveTheme = computed(() => (current.value.base === 'dark' ? darkTheme : null))

/** Fallbacks mirror Blue track in styles/themes.css, for the case where CSS hasn't applied. */
const FALLBACK = {
	primary: '#ffc76b',
	primaryFill: '#ffc76b',
	primaryFillHover: '#ffd58f',
	onPrimary: '#2a1800',
	body: '#060b1c',
	card: '#1c2743',
	input: 'rgba(255, 255, 255, 0.08)',
	border: 'rgba(255, 255, 255, 0.13)',
	radius: '12px',
	popover: '#2f3f66',
	text: '#ffffff',
	font: "'Archivo', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
}

export const primaryColor = ref(FALLBACK.primary)
export const primaryFill = ref(FALLBACK.primaryFill)
export const primaryFillHover = ref(FALLBACK.primaryFillHover)
export const bodyColor = ref(FALLBACK.body)
export const cardColor = ref(FALLBACK.card)
export const inputColor = ref(FALLBACK.input)
export const borderColor = ref(FALLBACK.border)
export const borderRadius = ref(FALLBACK.radius)
export const popoverColor = ref(FALLBACK.popover)
export const textColor = ref(FALLBACK.text)
export const onPrimary = ref(FALLBACK.onPrimary)
export const fontFamily = ref(FALLBACK.font)

/** Primary buttons are solid: the one thing to press on a screen should look like it. */
export const themeOverrides = computed<GlobalThemeOverrides>(() => ({
	common: {
		primaryColor: primaryColor.value,
		primaryColorHover: primaryFillHover.value,
		primaryColorPressed: primaryFill.value,
		primaryColorSuppl: primaryColor.value,
		bodyColor: bodyColor.value,
		cardColor: cardColor.value,
		modalColor: popoverColor.value,
		popoverColor: popoverColor.value,
		inputColor: inputColor.value,
		borderColor: borderColor.value,
		dividerColor: borderColor.value,
		borderRadius: borderRadius.value,
		textColorBase: textColor.value,
		fontFamily: fontFamily.value,
	},
	Button: {
		heightSmall: '38px', heightMedium: '44px', borderRadiusTiny: '99px', borderRadiusSmall: '99px', borderRadiusMedium: '99px', fontWeight: '650', fontSizeSmall: '14px', fontSizeMedium: '15px',
		colorPrimary: primaryFill.value,
		colorHoverPrimary: primaryFillHover.value,
		colorPressedPrimary: primaryFill.value,
		colorFocusPrimary: primaryFill.value,
		borderPrimary: '1px solid transparent',
		borderHoverPrimary: '1px solid transparent',
		borderPressedPrimary: '1px solid transparent',
		borderFocusPrimary: '1px solid transparent',
		textColorPrimary: onPrimary.value,
		textColorHoverPrimary: onPrimary.value,
		textColorPressedPrimary: onPrimary.value,
		textColorFocusPrimary: onPrimary.value,
	},
	Layout: {
		color: bodyColor.value,
		siderColor: cardColor.value,
	},
	Input: { border: '2px solid transparent', borderHover: '2px solid transparent', borderRadius: '14px', heightSmall: '40px', heightMedium: '46px', fontSizeSmall: '15px', fontSizeMedium: '16px' },
	InternalSelection: { border: '2px solid transparent', borderHover: '2px solid transparent', borderRadius: '14px', heightSmall: '40px', heightMedium: '46px', fontSizeSmall: '15px', fontSizeMedium: '16px' },
	Card: { color: cardColor.value, borderRadius: '18px' },
	Menu: { color: cardColor.value },
}))

/**
 * Re-read every colour Naive UI needs from the live custom properties.
 *
 * Synchronous on purpose: `data-theme` has just changed, and deferring behind a
 * timeout left Naive painting the old ground for a frame.
 */
function refreshFromCss() {
	if (typeof document === 'undefined') return
	const style = getComputedStyle(document.documentElement)
	const cssVar = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback

	primaryColor.value = cssVar('--primary-color', FALLBACK.primary)
	primaryFill.value = cssVar('--primary-fill', FALLBACK.primaryFill)
	primaryFillHover.value = cssVar('--primary-fill-hover', FALLBACK.primaryFillHover)
	bodyColor.value = cssVar('--background-color', FALLBACK.body)
	cardColor.value = cssVar('--card-background-color', '') || cssVar('--surface-color', FALLBACK.card)
	inputColor.value = cssVar('--surface-2', FALLBACK.input)
	borderColor.value = cssVar('--border-color', FALLBACK.border)
	borderRadius.value = cssVar('--radius-sm', FALLBACK.radius)
	popoverColor.value = cssVar('--surface-elevated', FALLBACK.popover)
	textColor.value = cssVar('--text-color', FALLBACK.text)
	onPrimary.value = cssVar('--on-primary', FALLBACK.onPrimary)
	fontFamily.value = cssVar('--font-family', FALLBACK.font)

	// The phone's own bars match the page.
	document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bodyColor.value)
	clearSportColorCache()
}

function apply(next: ThemeName) {
	theme.value = next
	document.documentElement.setAttribute('data-theme', next)
	refreshFromCss()
}

/** Switch theme now. `from` is the point on screen the new one opens out from. */
export const setTheme = (next: ThemeName, from?: { clientX: number; clientY: number }) => {
	if (typeof document === 'undefined') { theme.value = next; return }
	try {
		localStorage.setItem(STORAGE_KEY, next)
	} catch {
		// Private mode or a full quota: the choice just won't outlive the tab.
	}
	if (next === theme.value) return
	const doc = document as Document & { startViewTransition?: (update: () => Promise<void>) => { ready: Promise<void> } }
	if (!doc.startViewTransition || !motionOK.value) return apply(next)
	// A key press reports 0,0: fall back to the corner the picker sits in.
	document.documentElement.style.setProperty('--reveal-x', from?.clientX ? `${from.clientX}px` : '100%')
	document.documentElement.style.setProperty('--reveal-y', from?.clientY ? `${from.clientY}px` : '0px')
	// Rejects when a second pick interrupts the first; the theme is still applied.
	doc.startViewTransition(async () => { apply(next); await nextTick() }).ready.catch(() => {})
}

/**
 * Called once from the entry point, before the app mounts, so the first paint
 * is already in the right ground rather than flashing the other one and
 * correcting itself.
 */
export function hydrateTheme() {
	if (typeof document === 'undefined') return
	let saved: string | null = null
	try {
		saved = localStorage.getItem(STORAGE_KEY)
	} catch {
		// Storage blocked: fall through to the system preference.
	}
	const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true
	const initial = resolveInitialTheme(saved, prefersDark)

	// Written directly rather than through `setTheme`, so a first run that is
	// only following the system preference doesn't record a choice the person
	// never made — they keep following the OS until they pick one.
	apply(initial)
}
