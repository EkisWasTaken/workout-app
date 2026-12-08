/**
 * Small D3 helpers shared by the chart components. Each chart draws into its
 * own <svg>; these keep the layers, transitions and tooltip consistent.
 */
import type { Selection } from 'd3-selection'
import 'd3-transition'
import { easeCubicInOut } from 'd3-ease'

// Loose selection type: the helpers don't care what data is bound.
export type Sel = Selection<any, any, any, any>

/** Entry: a line drawing itself in. Update: things sliding to their new place. */
export const DRAW_MS = 900
export const MOVE_MS = 600

/** How a draw happens: first appearance, a data or range change, or straight to the end state. */
export type DrawMode = 'enter' | 'update' | 'instant'

/**
 * The `<g class=cls>` directly under `parent` (found by its first class),
 * created on first use, so layer order is the order of the first calls.
 */
export function layer(parent: Sel, cls: string): Sel {
	const found = parent.select<SVGGElement>(`:scope > g.${cls.split(' ')[0]}`)
	return found.empty() ? parent.append('g').attr('class', cls) : found
}

/**
 * The selection itself, or a transition on it in update mode. Typed as a
 * selection: call only what both have (attr, style).
 */
export function move(sel: Sel, mode: DrawMode, ms = MOVE_MS): Sel {
	return (mode === 'update' ? sel.transition().duration(ms).ease(easeCubicInOut) : sel) as unknown as Sel
}

/**
 * Sets a path's `d`, sliding it there in update mode. Only when the point count
 * is unchanged: interpolating between paths of different lengths scrambles them.
 */
export function setPath(path: Sel, d: string, points: number, mode: DrawMode) {
	const same = Number(path.attr('data-n')) === points
	path.attr('data-n', points)
	move(path, same ? mode : 'instant').attr('d', d)
}

/** The stroke-dasharray trick: the line draws itself left to right. */
export function drawLineIn(path: Sel, delay = 0) {
	const node = path.node() as SVGPathElement | null
	if (!node) return
	const len = node.getTotalLength()
	const dash = path.style('stroke-dasharray')
	path.style('stroke-dasharray', `${len} ${len}`).style('stroke-dashoffset', len)
		.transition().delay(delay).duration(DRAW_MS).ease(easeCubicInOut)
		.style('stroke-dashoffset', 0)
		.on('end interrupt', () => path.style('stroke-dasharray', () => (dash === 'none' ? null : dash)).style('stroke-dashoffset', null))
}

/** Widest of the strings in the chart's tick font, for sizing the left margin. */
export function textWidth(svg: Sel, strings: string[], cls = 'vc-axis'): number {
	const g = svg.append('g').attr('class', cls)
	const t = g.append('text')
	let w = 0
	for (const s of strings) w = Math.max(w, (t.text(s).node() as SVGTextElement).getComputedTextLength())
	g.remove()
	return w
}

/**
 * Puts the HTML tooltip next to the pointer (x, y in container pixels), on the
 * left of it when there's no room on the right, and inside the container.
 */
export function placeTip(tip: HTMLElement, container: HTMLElement, x: number, y: number, html: string) {
	if (!html) { tip.hidden = true; return }
	tip.innerHTML = html
	tip.hidden = false
	const cw = container.clientWidth, ch = container.clientHeight
	const tw = tip.offsetWidth, th = tip.offsetHeight
	const left = x + 14 + tw > cw ? Math.max(0, x - 14 - tw) : x + 14
	const top = Math.max(0, Math.min(y + 14, ch - th))
	tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`
}
