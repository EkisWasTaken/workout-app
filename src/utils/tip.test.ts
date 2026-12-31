import { describe, expect, it } from 'vitest'
import { formatTip } from './tip'

describe('formatTip', () => {
	it('makes a short label before a colon the heading', () => {
		expect(formatTip('Thu 31 Dec: gym and running')).toEqual({ head: 'Thu 31 Dec', lines: ['gym and running'] })
	})
	it('heads several lines with the first', () => {
		expect(formatTip('Race day\n Pace 4:02 ')).toEqual({ head: 'Race day', lines: ['Pace 4:02'] })
	})
	it('leaves sentences and times alone', () => {
		expect(formatTip('Hold 4:32/km')).toEqual({ head: null, lines: ['Hold 4:32/km'] })
		const long = 'Paced from what you can run today, not from the goal: ease off if it is hot'
		expect(formatTip(long)).toEqual({ head: null, lines: [long] })
	})
})
