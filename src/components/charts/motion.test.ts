import { describe, expect, it } from 'vitest'
import { tweenDisplay } from './motion'

describe('tweenDisplay', () => {
	it('keeps each number in its own format', () => {
		expect(tweenDisplay('', '12.4 km', 0.5)).toBe('6.2 km')
		expect(tweenDisplay('', '42', 0.5)).toBe('21')
		expect(tweenDisplay('', '5:12 /km', 0.5)).toBe('2:36 /km')
		expect(tweenDisplay('', '1:28:30', 1)).toBe('1:28:30')
		expect(tweenDisplay('', '1,250 kcal', 0.5)).toBe('625 kcal')
		expect(tweenDisplay('', '2,000.5', 1)).toBe('2,000.5')
	})

	it('moves from the old value when the shapes match', () => {
		expect(tweenDisplay('10.0 km', '20.0 km', 0.5)).toBe('15.0 km')
		expect(tweenDisplay('5:00', '4:00', 0.5)).toBe('4:30')
		expect(tweenDisplay('3 of 5', '4 of 6', 1)).toBe('4 of 6')
	})

	it('leaves text without numbers alone', () => {
		expect(tweenDisplay('', '—', 0.3)).toBe('—')
	})
})
