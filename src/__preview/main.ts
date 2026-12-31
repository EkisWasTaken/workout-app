// TEMPORARY visual harness — the real app shell with a stubbed database. Delete after review.
import { createApp, defineComponent, h } from 'vue'
import { NConfigProvider, NDialogProvider, NMessageProvider } from 'naive-ui'
import { addDays, format } from 'date-fns'
import '../style.css'
import '../styles/app.css'
import '../styles/themes.css'
import '../styles/stats.css'
import '../styles/forms.css'
import { naiveTheme, themeOverrides } from '../theme'
import { encode } from '@mapbox/polyline'
import { db, schema, MISSING_GOALS_COLUMNS } from '../db'
import { stripUnstorable, unstorableFields } from '../profileFields'
import { auth } from '../auth'
import router from '../router'
import MainLayout from '../layouts/MainLayout.vue'
import TipLayer from '../components/TipLayer.vue'
import { hydrateTheme } from '../theme'

// Same as the real entry point: the chosen theme has to be on the document
// before the first paint.
hydrateTheme()
const now = new Date()
let seed = 11
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
const day = (n: number) => format(addDays(now, -n), 'yyyy-MM-dd')
const rest = 52

/**
 * Where a run started. Most are from home in Stockholm; a scattering are from
 * trips, which is what the place filter on the all-routes map exists for.
 */
const BASES: { lat: number; lng: number }[] = [
	{ lat: 59.3255, lng: 18.1035 },  // Stockholm (home)
	{ lat: 57.7089, lng: 11.9746 },  // Gothenburg
	{ lat: 63.1792, lng: 14.6357 },  // Ostersund
	{ lat: 52.5200, lng: 13.4050 },  // Berlin
	{ lat: 41.3874, lng: 2.1686 },   // Barcelona
]
let runNo = 0
const baseFor = () => {
	runNo++
	return runNo % 11 === 0 ? BASES[1]
		: runNo % 17 === 0 ? BASES[2]
		: runNo % 13 === 0 ? BASES[3]
		: runNo % 23 === 0 ? BASES[4]
		: BASES[0]
}

/** A plausible out-and-back, scaled to distance, around the given base. */
function loop(km: number, seedN: number, base = BASES[0]): [number, number][] {
	const lat0 = base.lat, lng0 = base.lng
	const r = km / 400
	const n = 160
	const out: [number, number][] = []
	for (let i = 0; i < n; i++) {
		const t = (i / (n - 1)) * Math.PI * 2
		const wob = 0.18 * Math.sin(t * 5 + seedN)
		out.push([
			lat0 + r * 0.55 * Math.sin(t) * (1 + wob),
			lng0 + r * Math.sin(t * 2) * (1 + wob * 0.5),
		])
	}
	return out
}

const acts: any[] = []
const ws: any[] = []
let id = 1
// Planned sessions written the way generated plans write them, so the session-plan layout has something to draw.
ws.push(
	{ id: 9001, date: day(0), name: 'VO2 5x1200m', type: 'Running', isCompleted: 0, distance: 10, duration: 55, targetPace: 'Intervals',
		notes: 'Main set: 5x1200 m with 2:30 jog. Even splits, last rep no slower than the first. Warm up 15 min easy + 4 strides, cool down 10 min easy.' },
	{ id: 9002, date: day(0), name: 'Push', type: 'gym', gymType: 'Push', isCompleted: 0, duration: 55,
		notes: 'Bench press 3x6-10; Incline machine press 3x8-12; Pec deck 2x10-15; Triceps pushdown 3x10-12. 1-2 reps in reserve. When every set hits the top of its rep range, go up in weight next time.' },
	{ id: 9003, date: day(-1), name: 'Easy 6k', type: 'Running', isCompleted: 0, distance: 6, duration: 37, targetPace: 'Easy',
		notes: 'Easy and conversational. Heart rate under 155 the whole way: slow down or walk hills to hold it. Finish with 6x20 s strides.' },
	{ id: 9004, date: day(-2), name: '🏁 Julaftonlöpet 10k', type: 'Running', isCompleted: 0, distance: 13,
		notes: 'Race. Goal under 45:00: open at 4:30/km, do not chase faster in the first 3 km, push from 7 km. Warm up 2 km easy with strides, cool down 1 km.' },
)
for (let d = 120; d >= -10; d--) {
	const dow = addDays(now, -d).getDay()
	const future = d < 0
	if ([2, 4, 6].includes(dow)) {
		const km = dow === 6 ? 14 + rnd() * 5 : 6 + rnd() * 4
		if (future) { ws.push({ id: id++, date: day(d), name: dow === 6 ? 'Long run' : 'Easy run', type: 'Running', isCompleted: 0, distance: Math.round(km), duration: 50 }); continue }
		const frac = 0.55 + rnd() * 0.25
		const speed = 2.75 * (1 + (120 - d) * 0.0009) * (frac / 0.65)
		const hr = Math.round(rest + frac * (190 - rest))
		// Matches MAX_STREAM_POINTS in the importer, so the sample spacing here is
		// what a real imported activity actually has (~5 s, not ~12 s).
		const n = 900
		const T = Math.round((km * 1000) / speed)
		const time = Array.from({ length: n }, (_, i) => Math.round((i * T) / n))
		const a = {
			id: id++, sport_type: 'Run', name: 'Run', start_date_local: `${day(d)}T07:15:00`, start_date: `${day(d)}T05:15:00Z`,
			distance: km * 1000, moving_time: T, average_speed: speed, average_heartrate: hr, max_heartrate: hr + 15,
			total_elevation_gain: 60,
			best_efforts: [{ name: '5 km', distance: 5000, elapsed_time: Math.round(5000 / (speed * 1.18)) }, ...(km > 10 ? [{ name: '10 km', distance: 10000, elapsed_time: Math.round(10000 / (speed * 1.13)) }] : [])],
			splits_metric: Array.from({ length: Math.floor(km) }, (_, i) => ({ split: i + 1, distance: 1000, moving_time: Math.round((1000 / speed) * (1.06 - (i / km) * 0.1 + (rnd() - 0.5) * 0.05)), average_speed: speed, elevation_difference: Math.round((rnd() - 0.5) * 20), average_heartrate: hr + Math.round((rnd() - 0.5) * 8), pace_zone: 0 })),
			map: { polyline: encode(loop(km, d, baseFor())) },
			streams: {
				time,
				// A realistically imperfect recording, so the repair in `hrStream.ts`
				// has something to do: every third run logs HR every fifth sample
				// (the sparse-sampling watch), every seventh drops out for a stretch,
				// and one sample in ~120 is an interference spike.
				heartrate: time.map((_, i) => {
					const clean = Math.round(hr - 20 * Math.exp(-i / 40) + 6 * Math.sin(i / 30) + (rnd() - 0.5) * 4)
					if (d % 3 === 0 && i % 5 !== 0) return null
					if (d % 7 === 0 && i > n * 0.4 && i < n * 0.55) return 0
					if (i > 5 && i % 120 === 0) return clean + 70
					return clean
				}),
				velocity: time.map((_, i) => speed * (1 + 0.08 * Math.sin(i / 25)) + (rnd() - 0.5) * 0.6),
				cadence: time.map(() => 170 + Math.round((rnd() - 0.5) * 8)),
				altitude: time.map((_, i) => 12 + 28 * Math.sin((i / n) * Math.PI * 3) + 6 * Math.sin(i / 11)),
			},
		}
		acts.push(a)
		ws.push({ id: id++, date: day(d), name: dow === 6 ? 'Long run' : 'Easy run', type: 'Running', isCompleted: 1, distance: Math.round(km * 10) / 10, stravaActivityId: a.id, rpe: 5 })
	}
	if ([1, 3, 5].includes(dow)) {
		const split = ['Push', 'Pull', 'Legs'][dow === 1 ? 0 : dow === 3 ? 1 : 2]
		ws.push({ id: id++, date: day(d), name: `${split} day`, type: 'Gym', gymType: split, isCompleted: future ? 0 : 1, totalWeightLifted: future ? undefined : Math.round((split === 'Legs' ? 7200 : 5200) * (1 + (120 - d) * 0.001) * (0.93 + rnd() * 0.14)),
			exercises: future ? undefined : [{ name: { Push: 'Bench press', Pull: 'Barbell row', Legs: 'Hack squat' }[split], sets: 3, reps: '6-10', log: [{ kg: { Push: 70, Pull: 60, Legs: 95 }[split]! + Math.round((120 - d) / 24) * 2.5, reps: 6 + Math.round(rnd() * 3) }] }] })
	}
	if (dow === 0 && !future && rnd() > 0.5) {
		const a = { id: id++, sport_type: 'Ride', name: 'Ride', start_date_local: `${day(d)}T09:00:00`, distance: 45000 + rnd() * 20000, moving_time: 6000, average_speed: 8, average_heartrate: 138, total_elevation_gain: 300 + rnd() * 400 }
		acts.push(a)
		ws.push({ id: id++, date: day(d), name: 'Sunday ride', type: 'Bike', isCompleted: 1, stravaActivityId: a.id })
	}
}
const weights = Array.from({ length: 70 }, (_, i) => 70 - i).filter(() => rnd() > 0.5).map(d => ({ id: d, date: day(d), weight: Math.round((82.5 - (70 - d) * 0.04 + (rnd() - 0.5) * 1.2) * 10) / 10 }))
const races = [{ id: 1, name: 'Stockholm Half', date: format(addDays(now, 40), 'yyyy-MM-dd'), distance_km: 21.1, goal_time_secs: Number(new URLSearchParams(location.search).get('goal') ?? 5100), priority: 'A' }]

const d = db as any
// A fresh array each time, as a real query gives: handing back the same one hides updates.
d.getWorkouts = async () => [...ws]
d.getDailyWeights = async () => weights
d.addDailyWeight = async (w: any) => { const id = 10000 + weights.length; weights.push({ id, ...w }); return id }
d.getRaceGoals = async () => [...races]
d.getImportedActivities = async () => acts
d.getImportedActivityById = async (i: number) => acts.find(a => a.id === i) ?? null
d.getWorkoutById = async (i: number) => ws.find(w => w.id === i) ?? null
const tpls: any[] = [
	{ id: 1, name: 'Push day', kind: 'gym', workout_type: 'Push', duration: 60, user_id: 'me' },
	{ id: 2, name: 'Pull day', kind: 'gym', workout_type: 'Pull', duration: 60, user_id: 'me' },
	{ id: 3, name: 'Threshold 5×1k', kind: 'run', workout_type: 'Threshold', distance: 10, target_pace: '4:30', notes: '2 km warm-up, 5×1k, 2 km cool-down', user_id: 'other' },
	{ id: 4, name: 'Long run', kind: 'run', workout_type: 'Long', distance: 22, target_pace: '5:30', user_id: 'me' },
]
const tplEx: any[] = [
	{ id: 1, template_id: 1, exercise_name: 'Bench press', sets: 4, reps: '6-8', notes: null },
	{ id: 2, template_id: 1, exercise_name: 'Incline dumbbell press', sets: 3, reps: '8-12', notes: null },
	{ id: 3, template_id: 1, exercise_name: 'Overhead press', sets: 3, reps: '8', notes: null },
	{ id: 4, template_id: 1, exercise_name: 'Triceps pushdown', sets: 3, reps: '12-15', notes: null },
	{ id: 5, template_id: 2, exercise_name: 'Pull-up', sets: 4, reps: '6-10', notes: null },
	{ id: 6, template_id: 2, exercise_name: 'Barbell row', sets: 3, reps: '8', notes: null },
]
// Above whatever the seed loop reached, so a newly added row can never collide
// with a seeded id — duplicate v-for keys silently drop a card from the calendar.
let tplId = 100000
d.getWorkoutTemplates = async () =>
	[...tpls].sort((a, b) => String(a.kind).localeCompare(String(b.kind)) || a.name.localeCompare(b.name))
d.getTemplateExerciseCounts = async () => {
	const out: Record<number, any[]> = {}
	for (const e of tplEx) (out[e.template_id] ??= []).push(e)
	return out
}
d.getWorkoutTemplateExercises = async (id: number) => tplEx.filter(e => e.template_id === id)
d.addWorkoutTemplate = async (t: any) => {
	const id = tplId++
	tpls.push({ ...t, id, user_id: 'me' })
	for (const ex of t.exercises ?? []) tplEx.push({ ...ex, id: tplId++, template_id: id })
	return id
}
d.updateWorkoutTemplate = async (id: number, t: any) => {
	const row = tpls.find(x => x.id === id)
	if (!row || row.user_id !== 'me') throw new Error('NOT_YOUR_TEMPLATE')
	Object.assign(row, t, { id, user_id: 'me' })
	for (let i = tplEx.length - 1; i >= 0; i--) if (tplEx[i].template_id === id) tplEx.splice(i, 1)
	for (const ex of t.exercises ?? []) tplEx.push({ ...ex, id: tplId++, template_id: id })
	return true
}
d.deleteWorkoutTemplate = async (id: number) => {
	const i = tpls.findIndex(x => x.id === id)
	if (i < 0 || tpls[i].user_id !== 'me') throw new Error('NOT_YOUR_TEMPLATE')
	tpls.splice(i, 1)
	return true
}
d.addWorkout = async (w: any) => { const id = tplId++; ws.push({ ...w, id }); return id }
d.addWorkouts = async (list: any[]) => { for (const w of list) ws.push({ ...w, id: tplId++ }); return list.length }
d.deletePlannedWorkoutsBetween = async (from: string, to: string) => {
	let n = 0
	for (let i = ws.length - 1; i >= 0; i--) {
		const w = ws[i]
		if (w.date >= from && w.date <= to && w.isCompleted !== 1) { ws.splice(i, 1); n++ }
	}
	return n
}
d.updateWorkout = async (w: any) => { const i = ws.findIndex(x => x.id === w.id); if (i >= 0) ws[i] = { ...ws[i], ...w }; return 1 }
d.completeWorkout = async (w: any) => { const i = ws.findIndex(x => x.id === w.id); if (i >= 0) ws[i] = { ...ws[i], ...w }; return 1 }
d.deleteWorkout = async (id: number) => { const i = ws.findIndex(x => x.id === id); if (i >= 0) ws.splice(i, 1); return 1 }
d.getRaceGoals = async () => [...races]
d.addRaceGoal = async (g: any) => { const id = 900 + races.length; races.push({ ...g, id }); return id }
d.deleteRaceGoal = async (id: number) => { const i = races.findIndex((r: any) => r.id === id); if (i >= 0) races.splice(i, 1); return 1 }
d.getExercises = async () => [
	{ id: 1, name: 'Bench press', body_part: 'chest' }, { id: 2, name: 'Incline dumbbell press', body_part: 'chest' },
	{ id: 3, name: 'Squat', body_part: 'legs' }, { id: 4, name: 'Romanian deadlift', body_part: 'legs' },
	{ id: 5, name: 'Pull-up', body_part: 'back' },
]
/** The stored row, so a save in the harness is readable back like a real one. */
const profileRow: Record<string, any> = {
	user_name: 'Elias', goal_weight: 78, resting_hr: rest, max_hr: null, vdot_override: null,
	birth_year: now.getFullYear() - 29, height_cm: 183, sex: 'male', activity_level: 'light',
}
d.getProfile = async () => ({ ...profileRow })
// Exposed so the stored row can be inspected from the console — a dynamic
// import of db.ts in the page gets a second module instance without these
// stubs on it, and tries to reach the real Supabase.
;(window as any).__previewProfileRow = profileRow
/**
 * Writes go through the same schema-tier policy the real one does.
 *
 * It used to accept everything silently, which is precisely the fiction that
 * hid a real bug: body stats looked saved in the harness while a database
 * behind `supabase_body_stats.sql` was dropping them. Set `schema.v4 = false`
 * from the console to see what that account actually gets.
 */
/**
 * `?behind=body-stats` pretends the account's database has not had
 * `supabase_body_stats.sql` applied, which is the state most people will
 * actually be in. It is the only way to judge that path without a second
 * Supabase project.
 */
const previewFlags = new URLSearchParams(location.search)
if (previewFlags.get('behind') === 'body-stats') schema.v4 = false
/**
 * `?stats=empty` is the row you have the moment the migration lands: the
 * columns exist and are all null, because every write that would have filled
 * them was dropped by the schema that came before. Whatever is cached in this
 * browser has to survive that read, which is the bug it exists to prove.
 */
if (previewFlags.get('stats') === 'empty') {
	Object.assign(profileRow, { birth_year: null, height_cm: null, sex: null, activity_level: null })
}

/**
 * `?user=new` is a brand-new account: no sessions, recordings, weights or races,
 * and only the name typed at sign-up. It's what a friend with an invite code
 * sees first, so the onboarding checklist and empty schedule can be judged.
 */
if (previewFlags.get('user') === 'new') {
	ws.length = 0
	acts.length = 0
	weights.length = 0
	races.length = 0
	Object.assign(profileRow, {
		goal_weight: null, max_hr: null, birth_year: null, height_cm: null, sex: null, activity_level: null,
	})
}

const meals: any[] = previewFlags.get('user') === 'new' ? [] : [
	{ id: 1, date: day(0), meal: 'breakfast', name: 'Oatmeal with banana', kcal: 420, protein_g: 14, carbs_g: 72, fat_g: 8 },
	{ id: 2, date: day(0), meal: 'breakfast', name: 'Coffee with milk', kcal: 45, protein_g: 2, carbs_g: 4, fat_g: 2 },
	{ id: 3, date: day(0), meal: 'lunch', name: 'Chicken, rice and broccoli', kcal: 640, protein_g: 48, carbs_g: 78, fat_g: 12 },
	{ id: 4, date: day(1), meal: 'dinner', name: 'Salmon pasta', kcal: 780, protein_g: 42, carbs_g: 85, fat_g: 26 },
	{ id: 5, date: day(1), meal: 'snack', name: 'Greek yoghurt', kcal: 160, protein_g: 17, carbs_g: 6, fat_g: 8 },
	...([['breakfast', 'Oats', 1, 80, 311], ['breakfast', 'Banana', 2, 120, 107], ['breakfast', 'Kvarg vanilla', 7, 250, 155], ['breakfast', 'Eggs', 6, 120, 172], ['lunch', 'Chicken breast', 4, 180, 216], ['lunch', 'Basmati rice, cooked', 5, 250, 325], ['dinner', 'Potatoes', 11, 300, 231]] as any[])
		.flatMap(([meal, name, food_id, grams, kcal], i) => [2, 3, 4].map(n => ({ id: 40 + i * 3 + n, date: day(n), meal, name, food_id, grams, kcal, protein_g: null, carbs_g: null, fat_g: null }))),
	// Five logged days last week, so the week review's diary bar has something to show.
	...[8, 9, 10, 12, 13].map((n, i) => ({ id: 20 + i, date: day(n), meal: 'dinner', name: 'Logged day', kcal: 1750 + i * 40, protein_g: 140, carbs_g: 230, fat_g: 65 })),
]
let mealId = 100
d.getMealEntries = async (from: string, to: string) => meals.filter(m => m.date >= from && m.date <= to)
d.getRecentMealEntries = async () => [...meals].reverse()
d.addMealEntry = async (m: any) => { const row = { ...m, id: mealId++ }; meals.push(row); return row }
d.addMealEntries = async (list: any[]) => list.map(m => { const row = { ...m, id: mealId++ }; meals.push(row); return row })
d.updateMealEntry = async (id: number, patch: any) => { const row = meals.find(m => m.id === id); Object.assign(row, patch); return { ...row } }
d.deleteMealEntry = async (id: number) => { const i = meals.findIndex(m => m.id === id); if (i >= 0) meals.splice(i, 1) }
const foodLib: any[] = previewFlags.get('user') === 'new' ? [] : [
	{ id: 1, name: 'Oats', kcal_per_100g: 389, protein_per_100g: 13.2, carbs_per_100g: 60, fat_per_100g: 7 },
	{ id: 2, name: 'Banana', kcal_per_100g: 89, protein_per_100g: 1.1, carbs_per_100g: 23, fat_per_100g: 0.3 },
	{ id: 3, name: 'Milk 1.5%', kcal_per_100g: 47, protein_per_100g: 3.5, carbs_per_100g: 4.9, fat_per_100g: 1.5 },
	{ id: 4, name: 'Chicken breast', kcal_per_100g: 120, protein_per_100g: 23, carbs_per_100g: 0, fat_per_100g: 2.6 },
	{ id: 5, name: 'Basmati rice, cooked', kcal_per_100g: 130, protein_per_100g: 2.7, carbs_per_100g: 28, fat_per_100g: 0.3 },
	...([['Eggs', 143, 12.6, 0.7, 9.5, 60, 'egg'], ['Kvarg vanilla', 62, 10, 4.5, 0.2], ['Salmon fillet', 206, 20, 0, 13.4], ['Rye bread', 240, 7, 42, 3, 40, 'slice'], ['Pasta, cooked', 158, 5.8, 31, 0.9], ['Potatoes', 77, 2, 17, 0.1], ['Broccoli', 34, 2.8, 4, 0.4], ['Apple', 52, 0.3, 14, 0.2, 150, 'apple'], ['Olive oil', 884, 0, 0, 100, 14, 'tablespoon'], ['Peanut butter', 610, 25, 13, 50, 15, 'spoon'], ['Dark chocolate', 580, 8, 35, 43, 10, 'square'], ['Whey protein', 390, 78, 7, 6, 30, 'scoop'], ['Orange juice', 45, 0.7, 10, 0.2]] as any[])
		.map(([name, k, p, c, f, g, s], i) => ({ id: 6 + i, name, kcal_per_100g: k, protein_per_100g: p, carbs_per_100g: c, fat_per_100g: f, serving_g: g ?? null, serving_name: s ?? null })),
]
const savedLib: any[] = previewFlags.get('user') === 'new' ? [] : [
	{ id: 1, name: 'Oat porridge', items: [{ food_id: 1, grams: 80 }, { food_id: 3, grams: 250 }, { food_id: 2, grams: 120 }] },
]
let libId = 500
foodLib.forEach((f: any) => { if (f.name === 'Banana') Object.assign(f, { serving_g: 120, serving_name: 'banana' }) })
d.getFoods = async () => [...foodLib].sort((a, b) => a.name.localeCompare(b.name))
d.saveFood = async (f: any, id?: number) => {
	if (id) { const row = foodLib.find(x => x.id === id); Object.assign(row, f); return { ...row } }
	const row = { ...f, id: libId++ }; foodLib.push(row); return row
}
d.deleteFood = async (id: number) => {
	foodLib.splice(foodLib.findIndex(x => x.id === id), 1)
	for (const m of savedLib) m.items = m.items.filter((i: any) => i.food_id !== id)
}
d.getSavedMeals = async () => savedLib.map(m => ({ ...m, items: [...m.items] }))
d.saveSavedMeal = async (m: any, id?: number) => {
	if (id) { Object.assign(savedLib.find(x => x.id === id), m); return id }
	const nid = libId++; savedLib.push({ ...m, id: nid }); return nid
}
d.deleteSavedMeal = async (id: number) => { savedLib.splice(savedLib.findIndex(x => x.id === id), 1) }

d.saveProfile = async (profile: any) => {
	const dropped = unstorableFields(profile, schema)
	Object.assign(profileRow, stripUnstorable(profile, schema))
	if (dropped.length) throw new Error(MISSING_GOALS_COLUMNS)
}
d.getDistanceGoals = async () => []

// Progress photos: drawn silhouettes that slim down over five months, each
// framed slightly differently so the alignment tool has something to fix.
function fakePhoto(i: number, n: number, pose: string): Promise<string> {
	const c = document.createElement('canvas')
	c.width = 900
	c.height = 1200
	const g = c.getContext('2d')!
	const wall = g.createLinearGradient(0, 0, 0, 1200)
	wall.addColorStop(0, '#d9d2c5')
	wall.addColorStop(1, '#b9b0a0')
	g.fillStyle = wall
	g.fillRect(0, 0, 900, 1200)
	g.fillStyle = '#8a7f6e'
	g.fillRect(0, 1020, 900, 180)
	const t = i / Math.max(1, n - 1)
	const shift = (rnd() - 0.5) * 90
	const zoom = 0.9 + rnd() * 0.2
	g.translate(450 + shift, 600)
	g.scale(zoom, zoom)
	g.fillStyle = '#c98f6f'
	const waist = (pose === 'side' ? 95 : 150) - 38 * t
	const chest = (pose === 'side' ? 110 : 185) - 10 * t
	g.beginPath(); g.arc(0, -330, 62, 0, Math.PI * 2); g.fill()                 // head
	g.beginPath()
	g.moveTo(-chest, -230); g.lineTo(chest, -230)                              // shoulders
	g.quadraticCurveTo(waist + 20, -20, waist, 120)
	g.lineTo(-waist, 120)
	g.quadraticCurveTo(-waist - 20, -20, -chest, -230)
	g.fill()
	g.fillStyle = '#2c3e66'
	g.fillRect(-waist - 6, 110, (waist + 6) * 2, 120)                           // shorts
	g.fillStyle = '#c98f6f'
	g.fillRect(-waist + 10, 230, 60, 190); g.fillRect(waist - 70, 230, 60, 190) // legs
	if (pose !== 'side') {
		g.fillRect(-chest - 40, -220, 42, 300); g.fillRect(chest - 2, -220, 42, 300) // arms
	}
	return new Promise(res => c.toBlob(b => res(URL.createObjectURL(b!)), 'image/jpeg', 0.85))
}

const photoUrls: Record<string, string> = {}
const photoRows: any[] = []
let photoId = 1
async function seedPhotos() {
	const plan = [
		...Array.from({ length: 11 }, (_, i) => ({ pose: 'front', i, n: 11, days: 150 - i * 14 })),
		...Array.from({ length: 3 }, (_, i) => ({ pose: 'side', i, n: 3, days: 150 - i * 70 })),
	]
	for (const p of plan) {
		const path = `me/${photoId}.jpg`
		photoUrls[path] = await fakePhoto(p.i, p.n, p.pose)
		photoRows.push({
			id: photoId++, taken_on: day(p.days), pose: p.pose, path, width: 900, height: 1200,
			weight_kg: Math.round((86.5 - (150 - p.days) * 0.03) * 10) / 10,
			note: p.i === 0 ? 'Start of the block' : null,
			align_scale: 1, align_x: 0, align_y: 0, created_at: `${day(p.days)}T07:00:00Z`,
		})
	}
}
const photosReady = seedPhotos()
d.getProgressPhotos = async () => { await photosReady; return [...photoRows] }
d.signProgressPhotos = async (paths: string[]) => { await photosReady; return Object.fromEntries(paths.filter(p => photoUrls[p]).map(p => [p, photoUrls[p]])) }
d.addProgressPhoto = async (blob: Blob, size: any, meta: any) => {
	const path = `me/${photoId}.jpg`
	photoUrls[path] = URL.createObjectURL(blob)
	const row = { id: photoId++, path, width: size.width, height: size.height, created_at: new Date().toISOString(), ...meta }
	photoRows.push(row)
	return row
}
d.updateProgressPhoto = async (id: number, patch: any) => { Object.assign(photoRows.find(r => r.id === id), patch) }
d.deleteProgressPhoto = async (ph: any) => { photoRows.splice(photoRows.findIndex(r => r.id === ph.id), 1) }
/**
 * Every stub above answers in the same tick, which the real database never
 * does — so loading states flashed past and couldn't be judged in the harness
 * at all. Wrapping the reads in a round-trip-ish delay makes this behave like
 * the app talking to Supabase over a network.
 */
const LATENCY_MS = Number(new URLSearchParams(location.search).get('latency') ?? 450)
for (const name of [
	'getWorkouts', 'getDailyWeights', 'getRaceGoals', 'getImportedActivities',
	'getImportedActivityById', 'getWorkoutById', 'getExercises', 'getProfile',
	'getDistanceGoals', 'getWorkoutTemplates', 'getTemplateExerciseCounts',
	'getWorkoutTemplateExercises', 'getProgressPhotos',
]) {
	const original = d[name]
	if (typeof original !== 'function') continue
	d[name] = async (...args: any[]) => {
		const value = await original(...args)
		await new Promise(res => setTimeout(res, LATENCY_MS))
		// A fresh array, like a real query returns. The stubs hand back their own
		// backing array, and assigning the same object reference to a ref is a
		// no-op in Vue — so a row added here never appeared until a full reload.
		return Array.isArray(value) ? [...value] : value
	}
}

;(auth as any).user = { id: 'me', email: 'preview@example.com' }
;(auth as any).ready = true

const Root = defineComponent(() => () =>
	h(NConfigProvider, { theme: naiveTheme.value, themeOverrides: themeOverrides.value, class: 'full-height' }, () =>
		h(NDialogProvider, null, () => h(NMessageProvider, null, () => [h(MainLayout), h(TipLayer)]))))

createApp(Root).use(router).mount('#app')
