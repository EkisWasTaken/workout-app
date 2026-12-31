import { describe, expect, it } from 'vitest'
import { resolveInitialTheme } from './theme'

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
