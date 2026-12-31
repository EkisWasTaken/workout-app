export interface Tip { head: string | null; lines: string[] }

/** A tooltip's text, laid out: "Thu 31 Dec: gym" and multi-line ones get their first part as a heading. */
export function formatTip(text: string): Tip {
	const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
	const at = lines[0]?.indexOf(': ') ?? -1
	if (at > 0 && at <= 32) return { head: lines[0].slice(0, at), lines: [lines[0].slice(at + 2), ...lines.slice(1)] }
	return lines.length > 1 ? { head: lines[0], lines: lines.slice(1) } : { head: null, lines }
}
