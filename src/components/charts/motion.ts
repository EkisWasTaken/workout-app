/**
 * When charts animate, and the small composables that time it.
 *
 * Everything here falls back to the final state at once: with reduced motion
 * asked for by the system, with the app's own Animations switch off, or in a
 * browser without IntersectionObserver.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'
import { useDebounceFn, useMediaQuery, useResizeObserver } from '@vueuse/core'

const STORAGE_KEY = 'animations'
const stored = () => {
	try { return localStorage.getItem(STORAGE_KEY) } catch { return null }
}

/** The switch in Profile → Appearance. Saved on this device. */
export const animationsOn = ref(typeof localStorage === 'undefined' || stored() !== 'off')
const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
export const motionOK = computed(() => animationsOn.value && !reducedMotion.value)

/** `html[data-motion='off']` switches off the CSS animations too (styles/app.css). */
export function hydrateMotion() {
	if (typeof document !== 'undefined') document.documentElement.dataset.motion = animationsOn.value ? 'on' : 'off'
}

export function setAnimations(on: boolean) {
	animationsOn.value = on
	try { localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off') } catch { /* storage blocked: this session only */ }
	hydrateMotion()
}

/**
 * True from the first time `target` is 30% on screen (plus a short beat), and
 * then for good, so an entry animation plays once and never on scroll back.
 */
export function useInView(target: Ref<Element | null | undefined>, delay = 250) {
	const inView = ref(false)
	let io: IntersectionObserver | undefined
	let timer: ReturnType<typeof setTimeout> | undefined
	onMounted(() => {
		if (!motionOK.value || typeof IntersectionObserver === 'undefined' || !target.value) {
			inView.value = true
			return
		}
		// Content loading above can push the chart off screen during the beat,
		// so it only counts if the chart is still on screen when the beat ends.
		io = new IntersectionObserver(entries => {
			clearTimeout(timer)
			if (!entries[entries.length - 1].isIntersecting) return
			timer = setTimeout(() => {
				inView.value = true
				io?.disconnect()
			}, delay)
		}, { threshold: 0.3 })
		io.observe(target.value)
	})
	onBeforeUnmount(() => {
		io?.disconnect()
		clearTimeout(timer)
	})
	return inView
}

/** The element's width, measured on mount and again 200 ms after it stops resizing. */
export function useChartWidth(target: Ref<HTMLElement | null | undefined>) {
	const width = ref(0)
	const measure = () => (width.value = Math.round(target.value?.clientWidth ?? 0))
	onMounted(measure)
	useResizeObserver(target, useDebounceFn(measure, 200))
	return width
}

// ─── count-up ─────────────────────────────────────────────────────────────────

/** Times (5:12, 1:28:30), grouped numbers (1,234.5) and plain numbers (12.4), in that order. */
const NUM = /\d+(?::\d{2})+|\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g

const parse = (tok: string) =>
	tok.includes(':') ? tok.split(':').reduce((s, p) => s * 60 + Number(p), 0) : Number(tok.replace(/,/g, ''))

/** Formats `v` the way `tok` is written: same parts for a time, same decimals and grouping otherwise. */
function like(tok: string, v: number): string {
	if (tok.includes(':')) {
		const parts = tok.split(':').length
		let s = Math.round(v)
		const out: string[] = []
		for (let i = 1; i < parts; i++) { out.unshift(String(s % 60).padStart(2, '0')); s = Math.floor(s / 60) }
		return [String(s), ...out].join(':')
	}
	const dp = tok.split('.')[1]?.length ?? 0
	return tok.includes(',')
		? v.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })
		: v.toFixed(dp)
}

/**
 * `to` with each of its numbers moved fraction `t` of the way from the matching
 * number in `from` (or from zero, when the two don't line up), written to the
 * target's own precision. Text without numbers, like "—", comes back as is.
 */
export function tweenDisplay(from: string, to: string, t: number): string {
	const a = from.match(NUM) ?? []
	const b = to.match(NUM) ?? []
	const start = a.length === b.length ? a.map(parse) : b.map(() => 0)
	let i = 0
	return to.replace(NUM, tok => {
		const s = start[i++]
		return like(tok, s + (parse(tok) - s) * t)
	})
}

const cubicOut = (t: number) => 1 - (1 - t) ** 3

/**
 * A display string that counts up to `source()` over ~700 ms once `start` is
 * true, and from its old value to the new one whenever it changes after that.
 */
export function useCountUp(source: () => string, start: Ref<boolean> = ref(true), duration = 700) {
	const shown = ref(source())
	let raf = 0
	let shownTarget: string | null = null
	watch([source, start, motionOK], ([to, go, ok]) => {
		cancelAnimationFrame(raf)
		if (!ok || typeof requestAnimationFrame === 'undefined') { shown.value = to; shownTarget = to; return }
		if (!go) { shown.value = tweenDisplay('', to, 0); return }
		const from = shownTarget === null ? tweenDisplay('', to, 0) : shown.value
		shownTarget = to
		const t0 = performance.now()
		const step = (now: number) => {
			const t = Math.min(1, (now - t0) / duration)
			shown.value = tweenDisplay(from, to, cubicOut(t))
			if (t < 1) raf = requestAnimationFrame(step)
		}
		raf = requestAnimationFrame(step)
	}, { immediate: true })
	onBeforeUnmount(() => cancelAnimationFrame(raf))
	return shown
}
