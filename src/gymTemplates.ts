/**
 * Your own gym templates and their exercises, shared by everything that lists a
 * session's exercises. Cards mounting together share one fetch; the next visit
 * fetches again, so template edits show up.
 */
import { ref } from 'vue'
import { db } from './db'
import { auth } from './auth'
import type { WorkoutTemplate, WorkoutTemplateExercise } from './types'

const templates = ref<WorkoutTemplate[]>([])
const rows = ref<Record<number, WorkoutTemplateExercise[]>>({})
let inFlight: Promise<void> | null = null

export function useGymTemplates() {
	inFlight ??= Promise.all([db.getWorkoutTemplates(), db.getTemplateExerciseCounts()])
		.then(([t, r]) => {
			templates.value = t.filter(x => !x.user_id || x.user_id === auth.user?.id)
			rows.value = r
		})
		// Without templates the built-in program still lists every session.
		.catch(() => {})
		.finally(() => { inFlight = null })
	return { templates, rows }
}
