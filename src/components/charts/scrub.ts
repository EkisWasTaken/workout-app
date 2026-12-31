/**
 * Reading a graph by pointing at it. A graph's headline shows the newest value
 * until a column is pointed at, and that column's value while it is: by mouse,
 * by finger, or with the arrow keys.
 */
import { onBeforeUnmount, ref } from 'vue'

export function useScrub(count: () => number) {
	const at = ref<number | null>(null)
	let timer: ReturnType<typeof setTimeout> | undefined
	const clear = () => { clearTimeout(timer); at.value = null }
	const move = (e: PointerEvent) => {
		clearTimeout(timer)
		const r = (e.currentTarget as Element).getBoundingClientRect(), n = count()
		if (n && r.width) at.value = Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - r.left) / r.width) * n)))
	}
	onBeforeUnmount(() => clearTimeout(timer))
	return {
		at,
		on: {
			pointermove: move,
			pointerdown: move,
			// A lifted finger leaves too, so the reading stays long enough to read.
			pointerleave: (e: PointerEvent) => { if (e.pointerType === 'mouse') clear(); else timer = setTimeout(clear, 2500) },
			keydown: (e: KeyboardEvent) => {
				const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
				if (e.key === 'Escape') return clear()
				if (!step) return
				e.preventDefault()
				at.value = Math.max(0, Math.min(count() - 1, (at.value ?? count() - (step < 0 ? 0 : 1)) + step))
			},
			blur: clear,
		},
	}
}
