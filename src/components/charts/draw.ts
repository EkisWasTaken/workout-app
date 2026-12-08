/**
 * Small D3 helpers shared by the chart components. Each chart draws into its
 * own <svg>; these keep the layers, transitions and tooltip consistent.
 */
import { onBeforeUnmount, watch, type Ref, type WatchSource } from 'vue'
import { pointer, select, type Selection } from 'd3-selection'
import 'd3-transition'
import { easeCubicInOut } from 'd3-ease'
import { motionOK } from './motion'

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

/**
 * The stroke-dasharray trick: the line draws itself left to right. A named
 * transition, so a data update sliding the path doesn't cancel it. The line's
 * own dash is kept in `data-dash` until it finishes (see `finishDraws`).
 */
export function drawLineIn(path: Sel, delay = 0) {
	const node = path.node() as SVGPathElement | null
	if (!node) return
	const len = node.getTotalLength()
	path.attr('data-dash', node.style.strokeDasharray)
		.style('stroke-dasharray', `${len} ${len}`).style('stroke-dashoffset', len)
		.transition('draw').delay(delay).duration(DRAW_MS).ease(easeCubicInOut)
		.style('stroke-dashoffset', 0)
		.on('end interrupt', () => finishDraw(node))
}

function finishDraw(node: SVGPathElement) {
	node.style.strokeDasharray = node.dataset.dash ?? ''
	node.style.strokeDashoffset = ''
	delete node.dataset.dash
}

/**
 * Stops every transition in the chart where it stands, and gives back any line
 * still waiting to draw in its own dash: D3 sends no 'interrupt' for a
 * transition cancelled during its delay, and the line would stay invisible.
 */
function finishDraws(svg: Element) {
	const all = select(svg).selectAll('*')
	all.interrupt()
	all.interrupt('draw')
	svg.querySelectorAll<SVGPathElement>('[data-dash]').forEach(finishDraw)
}

/** Widest of the strings in the chart's tick font, for sizing the left margin. */
function textWidth(svg: Sel, strings: string[]): number {
	const g = svg.append('g').attr('class', 'vc-axis')
	const t = g.append('text')
	let w = 0
	for (const s of strings) w = Math.max(w, (t.text(s).node() as SVGTextElement).getComputedTextLength())
	g.remove()
	return w
}

export const MARGIN = { top: 8, right: 10, bottom: 26 }

/**
 * Sizes the <svg>, leaves room on the left for the widest y label, and returns
 * the plot group with its inner width and height.
 */
export function frame(svg: Sel, W: number, H: number, yLabels: string[]) {
	svg.attr('width', W).attr('height', H)
	const left = Math.ceil(textWidth(svg, yLabels)) + 10
	const iw = Math.max(10, W - left - MARGIN.right), ih = Math.max(10, H - MARGIN.top - MARGIN.bottom)
	const root = layer(svg, 'vc-root').attr('transform', `translate(${left},${MARGIN.top})`)
	return { root, iw, ih }
}

/**
 * The crosshair layer and, over everything, the invisible rectangle that
 * catches the pointer. Returns the crosshair layer, hidden.
 */
export function hitArea(root: Sel, iw: number, ih: number, onMove: (ev: PointerEvent) => void, onLeave: (ev: PointerEvent) => void): Sel {
	const cross = layer(root, 'vc-cross').style('display', 'none')
	layer(root, 'vc-hit').selectAll('rect').data([0]).join('rect')
		.attr('width', iw).attr('height', ih)
		.on('pointermove pointerdown', onMove)
		.on('pointerleave', onLeave)
	return cross
}

/** Bar outline with the top corners rounded, standing on `base`. Same shape of path at any height, so it tweens. */
export function barPath(x: number, base: number, w: number, h: number, r: number): string {
	const k = Math.max(0, Math.min(r, w / 2, h))
	const top = base - h
	return `M${x},${base}V${top + k}Q${x},${top} ${x + k},${top}H${x + w - k}Q${x + w},${top} ${x + w},${top + k}V${base}Z`
}

/**
 * The HTML tooltip: `show` puts it next to the pointer (left of it when there's
 * no room on the right), `leave` hides it with the crosshair. A finger lifting
 * is a pointerleave too, so on touch the reading stays up long enough to read.
 */
export function useChartTip(box: Ref<HTMLElement | undefined>, tip: Ref<HTMLElement | undefined>) {
	let timer: ReturnType<typeof setTimeout> | undefined
	const hide = () => {
		clearTimeout(timer)
		if (tip.value) tip.value.hidden = true
		if (box.value) select(box.value).selectAll('.vc-cross').style('display', 'none')
	}
	const leave = (ev: PointerEvent) => {
		clearTimeout(timer)
		if (ev.pointerType === 'touch') timer = setTimeout(hide, 2500)
		else hide()
	}
	const show = (ev: PointerEvent, html: string) => {
		clearTimeout(timer)
		const el = tip.value, container = box.value
		if (!el || !container) return
		if (!html) { el.hidden = true; return }
		const [x, y] = pointer(ev, container)
		el.innerHTML = html
		el.hidden = false
		const tw = el.offsetWidth, th = el.offsetHeight
		const left = x + 14 + tw > container.clientWidth ? Math.max(0, x - 14 - tw) : x + 14
		const top = Math.max(0, Math.min(y + 14, container.clientHeight - th))
		el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`
	}
	onBeforeUnmount(() => clearTimeout(timer))
	return { show, hide, leave }
}

/**
 * Calls `draw` at the right moments: with the entry animation the first time
 * the chart is in view, straight to the end state on a resize, and animated
 * when the data changes (each only once the chart has been shown).
 */
export function useRedraw(svg: Ref<Element | undefined>, shown: Ref<boolean>, size: WatchSource[], data: WatchSource[], draw: (mode: DrawMode) => void) {
	const run = (mode: DrawMode) => {
		if (!svg.value || !shown.value) return
		if (mode !== 'update') finishDraws(svg.value)
		draw(mode)
	}
	watch(shown, v => v && run(motionOK.value ? 'enter' : 'instant'))
	watch(size, () => run('instant'))
	// After the DOM update: a data change can add elements to draw into (a new strip).
	watch(data, () => run(motionOK.value ? 'update' : 'instant'), { flush: 'post' })
	onBeforeUnmount(() => { if (svg.value) finishDraws(svg.value) })
}
