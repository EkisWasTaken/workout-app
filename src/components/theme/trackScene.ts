/**
 * The running track behind every page, in 3D: the cards sit on the infield and
 * the seven lanes around them are the week, Monday innermost.
 *
 * Nothing is drawn unless something moves (a new page, a scroll, a lap), so an
 * open app that nobody touches costs no battery.
 */
import {
	AdditiveBlending, BufferGeometry, CanvasTexture, Color, DataTexture, Float32BufferAttribute, Fog, Mesh, MeshBasicMaterial,
	NormalBlending, PerspectiveCamera, PlaneGeometry, RepeatWrapping, Scene, ShaderMaterial, SRGBColorSpace, WebGLRenderer,
} from 'three'

/** Metres, roughly: lanes are drawn wider than real ones so seven of them read as lanes. */
const INNER = 31, LANE = 3.1, STRAIGHT = 130, LANES = 7
const OUTER = INNER + LANES * LANE
const START_Z = -26

export interface TrackColors { ground: string; infield: string; track: string; line: string; dark: boolean; days: (string | null)[] }
/** Where the camera stands: turned `yaw` round the infield, `pitch` above it, `zoom` times the framing distance, `along` the straight from -1 (far bend) to 1. */
export interface TrackView { yaw: number; pitch: number; zoom: number; along: number }

/** A point on the oval at radius `r`; `t` runs once round it, anticlockwise from the start of the home straight. */
function oval(t: number, r: number): [number, number] {
	const q = t * 4, half = STRAIGHT / 2
	if (q < 1) return [r, half - q * STRAIGHT]
	if (q < 2) { const a = (q - 1) * Math.PI; return [r * Math.cos(a), -half - r * Math.sin(a)] }
	if (q < 3) return [-r, -half + (q - 2) * STRAIGHT]
	const a = (q - 3) * Math.PI
	return [-r * Math.cos(a), half + r * Math.sin(a)]
}

/** A closed band between two radii. `uv.x` is how far round it is, by distance, so a light keeps its pace in the bends. */
function band(r0: number, r1: number, y: number) {
	const STEPS = 192, bend = Math.PI * (r0 + r1) / 2, total = 2 * STRAIGHT + 2 * bend
	const pos: number[] = [], uv: number[] = [], idx: number[] = []
	for (let i = 0; i <= STEPS; i++) {
		const t = i / STEPS, q = Math.min(3, Math.floor(t * 4)), f = t * 4 - q
		const dist = [0, STRAIGHT, STRAIGHT + bend, 2 * STRAIGHT + bend][q] + f * (q % 2 ? bend : STRAIGHT)
		for (const r of [r0, r1]) { const [x, z] = oval(Math.min(t, 0.999999), r); pos.push(x, y, z); uv.push(dist / total, r === r0 ? 0 : 1) }
		if (i < STEPS) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
	}
	const g = new BufferGeometry()
	g.setAttribute('position', new Float32BufferAttribute(pos, 3))
	g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
	g.setIndex(idx)
	return g
}

const flat = (w: number, h: number) => new PlaneGeometry(w, h).rotateX(-Math.PI / 2)

function letter(text: string) {
	const c = document.createElement('canvas')
	c.width = c.height = 128
	const g = c.getContext('2d')!
	g.fillStyle = '#fff'
	g.font = "900 104px Archivo, system-ui, sans-serif"
	g.textAlign = 'center'
	g.textBaseline = 'middle'
	g.fillText(text, 64, 70)
	const tex = new CanvasTexture(c)
	tex.anisotropy = 4
	return tex
}

interface Run { lane: number; secs: number; wait: number; t: number }

/** Throws when the browser has no WebGL; the caller then keeps the flat lanes. */
export function createTrackScene(canvas: HTMLCanvasElement) {
	const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' })
	renderer.outputColorSpace = SRGBColorSpace
	const scene = new Scene(), camera = new PerspectiveCamera(46, 1, 1, 600)
	const fog = new Fog(0, 100, 300)
	scene.fog = fog
	scene.background = new Color()

	// Everything lies flat, so it is drawn in order instead of by depth.
	let order = 0
	const add = <T extends Mesh>(m: T) => { m.renderOrder = order++; m.frustumCulled = false; scene.add(m); return m }
	const paint = (opts = {}) => new MeshBasicMaterial({ depthTest: false, side: 2, ...opts })

	const stripes = new DataTexture(new Uint8Array([255, 255, 255, 255, 238, 238, 238, 255]), 1, 2)
	stripes.wrapS = stripes.wrapT = RepeatWrapping
	stripes.repeat.set(1, 11)
	stripes.needsUpdate = true
	const grass = add(new Mesh(flat(INNER * 2, STRAIGHT + INNER * 2), paint({ map: stripes })))
	// The mown rectangle is cut to the oval by the ground outside its bends.
	const cut = add(new Mesh(band(INNER, INNER * 1.5, 0), paint()))
	const lanes = Array.from({ length: LANES }, (_, i) => add(new Mesh(band(INNER + i * LANE, INNER + (i + 1) * LANE, 0), paint())))
	const linePaint = paint({ transparent: true })
	for (let i = 0; i <= LANES; i++) add(new Mesh(band(INNER + i * LANE - 0.11, INNER + i * LANE + 0.11, 0), linePaint))
	const start = add(new Mesh(flat(LANES * LANE, 0.7), linePaint))
	start.position.set((INNER + OUTER) / 2, 0, START_Z)
	const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => {
		const m = add(new Mesh(flat(2.5, 2.9), paint({ map: letter(d), transparent: true })))
		m.position.set(INNER + (i + 0.5) * LANE, 0, START_Z + 2.7)
		return m
	})

	const lights = lanes.map((_, i) => {
		const m = add(new Mesh(band(INNER + i * LANE + 0.35, INNER + (i + 1) * LANE - 0.35, 0), new ShaderMaterial({
			transparent: true, depthTest: false, side: 2,
			uniforms: { head: { value: 0 }, power: { value: 0 }, color: { value: new Color() } },
			vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
			fragmentShader: `varying vec2 v; uniform float head, power; uniform vec3 color;
				void main() {
					float back = fract(head - v.x);
					float tail = pow(1.0 - smoothstep(0.0, 0.17, back), 1.8);
					float side = 1.0 - pow(abs(v.y * 2.0 - 1.0), 3.0);
					gl_FragColor = vec4(mix(color, vec3(1.0), smoothstep(0.012, 0.0, back) * 0.8), tail * side * power);
					#include <colorspace_fragment>
				}`,
		})))
		m.visible = false
		return m
	})
	/** How far round the start line is, per lane. */
	const startAt = lanes.map((_, i) => (STRAIGHT / 2 - START_Z) / (2 * STRAIGHT + 2 * Math.PI * (INNER + (i + 0.5) * LANE)))

	let runs: Run[] = []
	const now: TrackView = { yaw: 0, pitch: 0.9, zoom: 1, along: -1 }
	let goal: TrackView = { ...now }
	let still = false, raf = 0, last = 0, w = 1, h = 1, column = 1200

	function place() {
		const tan = Math.tan((camera.fov * Math.PI) / 360)
		// The infield is as wide as the page's column, so the lanes run beside the cards.
		const dist = ((INNER - 1) * (w / Math.min(column, w))) / (tan * camera.aspect) * now.zoom
		const z = now.along * STRAIGHT * 0.36
		const flatDist = Math.cos(now.pitch) * dist
		camera.position.set(Math.sin(now.yaw) * flatDist, Math.sin(now.pitch) * dist, z + Math.cos(now.yaw) * flatDist)
		camera.lookAt(0, 0, z)
		fog.near = dist * 1.02
		fog.far = dist * 2.1
	}

	function frame(ms: number) {
		raf = 0
		const dt = Math.min(0.05, (ms - last) / 1000 || 0.016)
		last = ms
		let moving = false
		for (const k of ['yaw', 'pitch', 'zoom', 'along'] as const) {
			const gap = goal[k] - now[k]
			if (still || Math.abs(gap) < 0.0004) { now[k] = goal[k]; continue }
			now[k] += gap * (1 - Math.exp(-dt * 3.4))
			moving = true
		}
		runs = runs.filter(r => {
			r.t += dt
			const p = (r.t - r.wait) / r.secs, m = lights[r.lane], u = (m.material as ShaderMaterial).uniforms
			m.visible = p > 0 && p < 1
			u.head.value = startAt[r.lane] + p
			u.power.value = Math.min(1, p * 10, (1 - p) * 5)
			return p < 1
		})
		place()
		renderer.render(scene, camera)
		if (moving || runs.length) request()
	}
	function request() {
		if (raf) return
		raf = requestAnimationFrame(frame)
	}
	/** Waking up: the pause since the last frame isn't part of the movement. */
	const wake = () => { if (!raf) last = performance.now(); request() }

	return {
		size(width: number, height: number, col: number) {
			w = Math.max(1, width); h = Math.max(1, height); column = col
			renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
			renderer.setSize(w, h, false)
			camera.aspect = w / h
			camera.updateProjectionMatrix()
			// Resizing clears the canvas, so this frame can't wait.
			place()
			renderer.render(scene, camera)
		},
		colors(c: TrackColors) {
			const set = (m: Mesh, color: string) => (m.material as MeshBasicMaterial).color.set(color)
			;(scene.background as Color).set(c.ground)
			fog.color.set(c.ground)
			set(grass, c.infield); set(cut, c.ground)
			linePaint.color.set(c.line)
			linePaint.opacity = c.dark ? 0.34 : 0.85
			lanes.forEach((m, i) => {
				// A day's sport towards the page, not towards the track: mixing two strong colours makes mud.
				const lane = c.days[i] ? new Color(c.days[i]!).lerp(new Color(c.dark ? c.ground : '#ffffff'), c.dark ? 0.62 : 0.42) : new Color(c.track)
				;(m.material as MeshBasicMaterial).color.copy(lane)
				const text = letters[i].material as MeshBasicMaterial
				text.color.set(c.line)
				text.opacity = c.days[i] ? 1 : 0.7
			})
			for (const m of lights) (m.material as ShaderMaterial).blending = c.dark ? AdditiveBlending : NormalBlending
			wake()
		},
		view(v: TrackView) { goal = { ...v }; wake() },
		/** One light round one lane, from the start line. */
		lap(lane: number, secs: number, color: string, wait = 0) {
			if (still) return
			runs = runs.filter(r => r.lane !== lane)
			;(lights[lane].material as ShaderMaterial).uniforms.color.value.set(color)
			runs.push({ lane, secs, wait, t: 0 })
			wake()
		},
		motion(on: boolean) { still = !on; if (still) { runs = []; lights.forEach(m => { m.visible = false }) } wake() },
		dispose() {
			cancelAnimationFrame(raf)
			scene.traverse(o => {
				if (!(o instanceof Mesh)) return
				o.geometry.dispose()
				;(o.material as MeshBasicMaterial).map?.dispose()
				;(o.material as MeshBasicMaterial).dispose()
			})
			renderer.dispose()
		},
	}
}
