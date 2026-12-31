import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { resolveInitialTheme, THEMES } from './theme'

describe('resolveInitialTheme', () => {
	it('honours a saved choice over the system setting', () => {
		expect(resolveInitialTheme('daybreak', true)).toBe('daybreak')
		expect(resolveInitialTheme('ember', false)).toBe('ember')
	})

	it('keeps light light and dark dark for someone whose old theme is gone', () => {
		expect(resolveInitialTheme('light', true)).toBe('daybreak')
		expect(resolveInitialTheme('dark', false)).toBe('dusk')
		expect(resolveInitialTheme('lagoon', false)).toBe('dusk')
	})

	it('follows the system when nothing has been chosen', () => {
		expect(resolveInitialTheme(null, true)).toBe('dusk')
		expect(resolveInitialTheme(null, false)).toBe('daybreak')
	})

	it('ignores a value it does not recognise', () => {
		// A stale key from an older build, or someone editing localStorage.
		expect(resolveInitialTheme('linen', false)).toBe('daybreak')
		expect(resolveInitialTheme('', true)).toBe('dusk')
		expect(resolveInitialTheme('DARK', false)).toBe('daybreak')
	})
})

describe('every theme can be read', () => {
	const css = readFileSync('src/styles/themes.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
	/** A theme's tokens: every block that names it, later ones winning, as the browser does it. */
	const tokens = (name: string) => Object.fromEntries([...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
		.filter(([, sel]) => sel.includes(`[data-theme='${name}']`))
		.flatMap(([, , body]) => [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()])))
	const lum = (hex: string) => {
		const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
		return 0.2126 * r + 0.7152 * g + 0.0722 * b
	}
	const contrast = (a: string, b: string) => {
		const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
		return (hi + 0.05) / (lo + 0.05)
	}
	const TEXT = ['--text-color', '--text-secondary', '--text-muted', '--primary-color', '--success-color', '--warning-color', '--danger-color']
	const SPORTS = ['--color-running-primary', '--color-gym-primary', '--color-bike-primary', '--color-other-primary']

	it.each(THEMES.map(t => t.value))('%s', (name) => {
		const t = tokens(name)
		const low: string[] = []
		const need = (min: number, fg: string, bg: string) => {
			const c = contrast(t[fg], t[bg])
			if (!(c >= min)) low.push(`${fg} on ${bg}: ${c.toFixed(2)}, needs ${min}`)
		}
		for (const bg of ['--background-color', '--infield', '--card-background-color', '--surface-elevated']) for (const fg of TEXT) need(4.5, fg, bg)
		need(4.5, '--on-primary', '--primary-fill')
		need(4.5, '--meal-3-ink', '--meal-3')
		// A finished session's tile: the page's own ground as ink on the sport's colour.
		for (const s of SPORTS) { need(3, s, '--card-background-color'); need(4.5, '--background-color', s) }
		expect(low).toEqual([])
	})
})
