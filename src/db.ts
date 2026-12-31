import { supabase } from './supabase'
import { currentUserId } from './auth'
import { logText } from './utils/gym'
import { PROFILE_COLUMNS, PROFILE_V4_BLANKS, stripUnstorable, unstorableFields } from './profileFields'
import type { Workout, DailyWeight, WorkoutTemplate, WorkoutTemplateExercise, Exercise, RaceGoal, AddRaceGoalPayload, DistanceGoal, Profile, ProgressPhoto, ProgressPhotoMeta, MealEntry, AddMealEntryPayload, FoodItem, FoodItemPayload, SavedMeal } from './types'

/** Thrown when supabase_goals.sql hasn't been run yet. */
export const MISSING_GOALS_TABLES = 'MISSING_GOALS_TABLES'
/** Thrown when supabase_goals_v2.sql hasn't been run yet. */
export const MISSING_GOALS_COLUMNS = 'MISSING_GOALS_COLUMNS'
/** Thrown when trying to delete a template belonging to another account. */
export const NOT_YOUR_TEMPLATE = 'NOT_YOUR_TEMPLATE'
/** Thrown when supabase_progress_photos.sql hasn't been run yet. */
export const MISSING_PHOTOS = 'MISSING_PHOTOS'
/** Thrown when supabase_meals.sql hasn't been run yet. */
export const MISSING_MEALS = 'MISSING_MEALS'
/** Returned by completeWorkout when supabase_gym_log.sql hasn't been run yet. */
export const LOG_SAVED_AS_NOTES = 2
const MEAL_COLUMNS = 'id, date, meal, name, kcal, protein_g, carbs_g, fat_g, grams, food_id, saved_meal_id'
/** Everything, so the library still loads before the category column has been added. */
const FOOD_COLUMNS = '*'
/** Every food-diary table shares one migration, so any missing one means the same fix. */
const mealsError = (error: { code?: string } | null) => (isMissingTable(error) || isMissingColumn(error) ? new Error(MISSING_MEALS) : error)

/** The private bucket progress photos live in. Never made public. */
export const PHOTO_BUCKET = 'progress-photos'

/** Storage has no error codes worth the name; a missing bucket is a 404 with this message. */
const isMissingBucket = (error: { message?: string; statusCode?: string | number } | null) =>
  !!error && (/bucket not found/i.test(error.message || '') || String(error.statusCode) === '404')

const PHOTO_COLUMNS = 'id, taken_on, pose, path, width, height, weight_kg, note, align_scale, align_x, align_y, created_at'

/**
 * A table that doesn't exist. PostgREST answers PGRST205 ("not found in the
 * schema cache") rather than passing through Postgres's own 42P01, so match both.
 */
const isMissingTable = (error: { code?: string } | null) =>
  error?.code === 'PGRST205' || error?.code === '42P01'

/** 42703 = undefined_column: the v1 tables exist but v2 hasn't been applied. */
const isMissingColumn = (error: { code?: string } | null) => error?.code === '42703'

/**
 * Flipped to false the first time a v2 column comes back missing, so reads fall
 * back and v2-only writes fail loudly instead of silently dropping data.
 */
export const schema = { v2: true, v3: true, v4: true }

/** Which columns each migration added, and what an older schema can hold. */
const { base: PROFILE_BASE, v2: PROFILE_V2, v4: PROFILE_V4 } = PROFILE_COLUMNS

/**
 * Every imported activity, with its full streams, is the heaviest payload in
 * the app, and four stores used to download it separately on each navigation.
 * One shared fetch, dropped on import/delete/sign-out and after a few minutes
 * so an import made on another device still shows up.
 */
const ACTIVITY_CACHE_MS = 5 * 60_000
let activityCache: { at: number; rows: Promise<any[]> } | null = null
export const invalidateActivityCache = () => { activityCache = null }

export const db = {
  // PROFILE (one row per user, keyed on user_id)
  getProfile: async (): Promise<Profile | null> => {
    const uid = currentUserId()
    const read = (columns: string) =>
      supabase.from('profile').select(columns).eq('user_id', uid).maybeSingle()

    // Newest schema first, falling back one migration at a time. Each fallback
    // flips its flag so writes stop trying to send columns that aren't there.
    const full = await read(PROFILE_V4)
    if (!full.error) return full.data as unknown as Profile | null
    if (isMissingTable(full.error)) throw new Error(MISSING_GOALS_TABLES)
    if (!isMissingColumn(full.error)) throw full.error

    // A dynamic column list defeats supabase-js's row typing, so the partial
    // rows come back untyped and are widened by hand.
    schema.v4 = false
    const v2 = await read(PROFILE_V2)
    if (!v2.error) {
      const row = v2.data as Record<string, unknown> | null
      return row ? ({ ...row, ...PROFILE_V4_BLANKS } as unknown as Profile) : null
    }
    if (!isMissingColumn(v2.error)) throw v2.error

    schema.v2 = false
    const base = await read(PROFILE_BASE)
    if (base.error) throw base.error
    const row = base.data as Record<string, unknown> | null
    return row ? ({ ...row, vdot_override: null, ...PROFILE_V4_BLANKS } as unknown as Profile) : null
  },

  saveProfile: async (profile: Partial<Profile>): Promise<void> => {
    const row: Record<string, unknown> = {
      user_id: currentUserId(), ...profile, updated_at: new Date().toISOString(),
    }
    /**
     * Anything this database can't hold yet used to be deleted from the row and
     * the upsert allowed to succeed — which reported a successful save for
     * values that never left the browser, the exact trap `setDistanceGoal`
     * refuses to fall into. The rest of the profile is still written, because a
     * missing migration must not stop you saving your name; then the caller is
     * told, loudly, what didn't land.
     */
    const dropped = unstorableFields(row, schema)
    const storable = stripUnstorable(row, schema)

    const { error } = await supabase.from('profile').upsert([storable], { onConflict: 'user_id' })
    if (error) {
      if (isMissingTable(error)) throw new Error(MISSING_GOALS_TABLES)
      if (isMissingColumn(error)) throw new Error(MISSING_GOALS_COLUMNS)
      throw error
    }
    if (dropped.length) throw new Error(MISSING_GOALS_COLUMNS)
  },

  // DISTANCE GOALS (5k / 10k / half / marathon)
  getDistanceGoals: async (): Promise<DistanceGoal[]> => {
    const full = await supabase
      .from('distance_goals')
      .select('distance_m, goal_time_secs, target_date')
      .order('distance_m', { ascending: true })

    if (!full.error) return full.data as DistanceGoal[]
    if (isMissingTable(full.error)) throw new Error(MISSING_GOALS_TABLES)
    if (!isMissingColumn(full.error)) throw full.error

    schema.v2 = false
    const base = await supabase
      .from('distance_goals')
      .select('distance_m, goal_time_secs')
      .order('distance_m', { ascending: true })
    if (base.error) throw base.error
    return (base.data ?? []).map(g => ({ ...g, target_date: null })) as DistanceGoal[]
  },

  setDistanceGoal: async (goal: DistanceGoal): Promise<void> => {
    // Silently dropping the date would look like a successful save.
    if (!schema.v2 && goal.target_date) throw new Error(MISSING_GOALS_COLUMNS)

    const row: Record<string, unknown> = {
      user_id: currentUserId(),
      distance_m: goal.distance_m,
      goal_time_secs: goal.goal_time_secs,
      updated_at: new Date().toISOString(),
    }
    if (schema.v2) row.target_date = goal.target_date ?? null

    const { error } = await supabase
      .from('distance_goals')
      .upsert([row], { onConflict: 'user_id,distance_m' })
    if (error) {
      if (isMissingTable(error)) throw new Error(MISSING_GOALS_TABLES)
      if (isMissingColumn(error)) throw new Error(MISSING_GOALS_COLUMNS)
      throw error
    }
  },

  deleteDistanceGoal: async (distance_m: number): Promise<void> => {
    const { error } = await supabase
      .from('distance_goals')
      .delete()
      .eq('distance_m', distance_m)
    if (error) throw error
  },

  // RACE GOALS
  getRaceGoals: async (): Promise<RaceGoal[]> => {
    const { data, error } = await supabase
      .from('race_goals')
      .select('*')
      .order('date', { ascending: true })
    if (error) throw error
    // select('*') hides a missing column, so probe for it rather than guess.
    if (data?.length && !('terrain_factor' in data[0])) schema.v3 = false
    return data as RaceGoal[]
  },

  updateRaceGoal: async (goal: RaceGoal): Promise<void> => {
    const { id, ...updates } = goal
    // Dropping the result silently would look like it saved.
    if (!schema.v2 && updates.result_time_secs != null) throw new Error(MISSING_GOALS_COLUMNS)
    if (!schema.v2) delete (updates as Record<string, unknown>).result_time_secs
    if (!schema.v3 && updates.terrain_factor != null) throw new Error(MISSING_GOALS_COLUMNS)
    if (!schema.v3) delete (updates as Record<string, unknown>).terrain_factor

    const { error } = await supabase
      .from('race_goals')
      .update(updates)
      .eq('id', id)
    if (error) {
      if (isMissingColumn(error)) throw new Error(MISSING_GOALS_COLUMNS)
      throw error
    }
  },

  addRaceGoal: async (raceGoal: AddRaceGoalPayload): Promise<number> => {
    const { data, error } = await supabase
      .from('race_goals')
      .insert([{ ...raceGoal, user_id: currentUserId() }])
      .select()
    if (error) throw error
    return data[0].id
  },

  deleteRaceGoal: async (id: number): Promise<number> => {
    const { error } = await supabase
      .from('race_goals')
      .delete()
      .eq('id', id)
    if (error) throw error
    return 1
  },

  // WORKOUTS
  getWorkouts: async (): Promise<Workout[]> => {
    const { data, error } = await supabase
      .from('workouts')
      .select('*')
      .eq('isDeleted', 0)
    if (error) throw error
    return data as Workout[]
  },

  getCompletedWorkouts: async (limit?: number, offset?: number): Promise<Workout[]> => {
    let query = supabase
      .from('workouts')
      .select('*')
      .eq('isCompleted', 1)
      .eq('isDeleted', 0)
      .order('date', { ascending: false })

    if (limit !== undefined) {
      const from = offset || 0
      const to = from + limit - 1
      query = query.range(from, to)
    }

    const { data, error } = await query
    if (error) throw error
    return data as Workout[]
  },

  addWorkout: async (workout: Omit<Workout, 'id'>): Promise<number> => {
    const row = { ...workout, user_id: currentUserId() }
    let attempts = 0
    while (attempts < 50) {
      const { data, error } = await supabase
        .from('workouts')
        .insert([row])
        .select()

      if (!error) return data[0].id

      if (error.code === '23505' && (error.message.includes('id') || error.message.includes('pkey') || (error.details && error.details.includes('id')))) {
        attempts++
        continue
      }
      throw error
    }
    throw new Error('MAX_RETRY_EXCEEDED_SYNC_DB_SEQUENCE')
  },

  updateWorkout: async (workout: Workout): Promise<number> => {
    const { error } = await supabase
      .from('workouts')
      .update(workout)
      .eq('id', workout.id)
    if (error) throw error
    return 1
  },

  /**
   * Insert many sessions in one request.
   *
   * Building a 16-week plan meant sixty-odd sequential inserts: slow enough to
   * watch, and not atomic — a connection dropping halfway left half a plan on
   * the calendar and the error message asking you to go and find it. One insert
   * either lands completely or not at all.
   *
   * The id-collision retry that `addWorkout` carries is deliberately not
   * repeated here: it exists for a desynchronised sequence, which is a
   * per-row-id problem, and retrying a whole batch on it would risk writing
   * some rows twice. If a batch hits it, the caller falls back to one at a time.
   */
  addWorkouts: async (list: Omit<Workout, 'id'>[]): Promise<number> => {
    if (!list.length) return 0
    const uid = currentUserId()
    const { data, error } = await supabase
      .from('workouts')
      .insert(list.map(w => ({ ...w, user_id: uid })))
      .select('id')
    if (error) throw error
    return data?.length ?? 0
  },

  /**
   * Soft-delete every *planned* session in a date range, inclusive.
   *
   * Anything already logged is left alone: the schedule is a plan you can throw
   * away, but a session you actually did is a record. Returns how many rows went.
   */
  deletePlannedWorkoutsBetween: async (fromDate: string, toDate: string): Promise<number> => {
    const { data, error } = await supabase
      .from('workouts')
      .update({ isDeleted: 1 })
      .eq('user_id', currentUserId())
      .eq('isDeleted', 0)
      .neq('isCompleted', 1)
      .gte('date', fromDate)
      .lte('date', toDate)
      .select('id')
    if (error) throw error
    return data?.length ?? 0
  },

  deleteWorkout: async (id: number): Promise<number> => {
    const { error } = await supabase
      .from('workouts')
      .update({ isDeleted: 1 })
      .eq('id', id)
    if (error) throw error
    return 1
  },

  completeWorkout: async (data: any): Promise<number> => {
    const { id, ...updates } = data
    const write = (row: Record<string, unknown>) => supabase.from('workouts').update(row).eq('id', id)
    const { error } = await write(updates)
    if (!error) return 1
    // No `exercises` column yet: keep the logged sets as text rather than losing them.
    if (!updates.exercises || !(error.code === 'PGRST204' || isMissingColumn(error))) throw error
    const { exercises, ...rest } = updates
    const notes = [rest.notes, `Logged: ${logText(exercises)}.`].filter(Boolean).join(' ')
    const retry = await write({ ...rest, notes })
    if (retry.error) throw retry.error
    return LOG_SAVED_AS_NOTES
  },

  getWorkoutById: async (id: number): Promise<Workout | null> => {
    const { data, error } = await supabase
      .from('workouts')
      .select('*')
      .eq('id', id)
      .maybeSingle()
    if (error) throw error
    return data as Workout | null
  },

  // WEIGHTS
  getDailyWeights: async (): Promise<DailyWeight[]> => {
    const { data, error } = await supabase
      .from('daily_weights')
      .select('*')
      .order('date', { ascending: true })
    if (error) throw error
    return data as DailyWeight[]
  },

  addDailyWeight: async (dailyWeight: Omit<DailyWeight, 'id'>): Promise<number> => {
    const row = { ...dailyWeight, user_id: currentUserId() }
    let attempts = 0
    while (attempts < 50) {
      const { data, error } = await supabase
        .from('daily_weights')
        .upsert([row], { onConflict: 'user_id,date' })
        .select()

      if (!error) return data[0].id

      if (error.code === '23505' && (error.message.includes('id') || error.message.includes('pkey') || (error.details && error.details.includes('id')))) {
        attempts++
        continue
      }
      throw error
    }
    throw new Error('MAX_RETRY_EXCEEDED_SYNC_DB_SEQUENCE')
  },

  // COLORS
  getWorkoutTypeColors: async () => {
    const { data, error } = await supabase
      .from('workout_type_colors')
      .select('type, color')
    if (error) throw error
    return data
  },

  setWorkoutTypeColor: async (data: { type: string; color: string }) => {
    const { error } = await supabase
      .from('workout_type_colors')
      .upsert([{ ...data, user_id: currentUserId() }], { onConflict: 'user_id,type' })
    if (error) throw error
    return 1
  },

  // TEMPLATES
  /**
   * The whole shared library, ordered.
   *
   * Postgres returns rows in whatever order it likes, so without this the list
   * reshuffled on every visit and the "From template" dropdown on the schedule
   * never had a session in the same place twice. Grouped by kind, then by name,
   * which is how you look for one.
   */
  getWorkoutTemplates: async (): Promise<WorkoutTemplate[]> => {
    const { data, error } = await supabase
      .from('workout_templates')
      .select('*')
      .order('kind', { ascending: true })
      .order('name', { ascending: true })
    if (error) throw error
    return data as WorkoutTemplate[]
  },

  /** Exercises for many templates at once — one round trip for the whole list. */
  getTemplateExerciseCounts: async (): Promise<Record<number, WorkoutTemplateExercise[]>> => {
    const { data, error } = await supabase
      .from('workout_template_exercises')
      .select('*')
    if (error) throw error
    const byTemplate: Record<number, WorkoutTemplateExercise[]> = {}
    for (const row of (data ?? []) as WorkoutTemplateExercise[]) {
      (byTemplate[row.template_id] ??= []).push(row)
    }
    return byTemplate
  },

  addWorkoutTemplate: async (template: {
    name: string
    kind?: 'gym' | 'run' | 'bike' | 'other'
    workout_type?: string | null
    target_pace?: string | null
    duration?: number | null
    distance?: number | null
    notes?: string | null
    exercises: any[]
  }): Promise<number> => {
    const uid = currentUserId()
    const templateRow = {
      name: template.name,
      kind: template.kind ?? 'gym',
      workout_type: template.workout_type ?? null,
      target_pace: template.target_pace ?? null,
      duration: template.duration ?? null,
      distance: template.distance ?? null,
      notes: template.notes ?? null,
      user_id: uid,
    }
    let attempts = 0
    let templateId: number | null = null

    while (attempts < 50) {
      const { data: tData, error: tError } = await supabase
        .from('workout_templates')
        .insert([templateRow])
        .select()

      if (!tError) {
        templateId = tData[0].id
        break
      }

      if (tError.code === '23505' && (tError.message.includes('id') || tError.message.includes('pkey') || (tError.details && tError.details.includes('id')))) {
        attempts++
        continue
      }
      throw tError
    }

    if (!templateId) throw new Error('MAX_RETRY_EXCEEDED_SYNC_DB_SEQUENCE')

    // Only the known columns, and blanks as null — the editor hands over
    // `{ exercise_name, sets, reps, notes }` with empty strings for the fields
    // left alone, and spreading the row straight in stored those as ''.
    const exercisesToInsert = template.exercises.map(ex => ({
      exercise_name: ex.exercise_name,
      sets: ex.sets ?? null,
      reps: ex.reps || null,
      notes: ex.notes || null,
      template_id: templateId,
      user_id: uid,
    }))

    if (exercisesToInsert.length) {
      const { error: eError } = await supabase
        .from('workout_template_exercises')
        .insert(exercisesToInsert)
      if (eError) throw eError
    }
    return templateId
  },

  /**
   * Edit one of *your* templates, exercise list included.
   *
   * The exercises are replaced wholesale rather than diffed: a template's list
   * is short, and reconciling it row by row would need ids threaded through the
   * editor for no benefit. The owner filter matches `deleteWorkoutTemplate` —
   * RLS blocks someone else's row anyway, but a blocked update would otherwise
   * report success while changing nothing.
   */
  updateWorkoutTemplate: async (templateId: number, template: {
    name: string
    kind?: 'gym' | 'run' | 'bike' | 'other'
    workout_type?: string | null
    target_pace?: string | null
    duration?: number | null
    distance?: number | null
    notes?: string | null
    exercises: any[]
  }): Promise<boolean> => {
    const uid = currentUserId()
    const { data, error } = await supabase
      .from('workout_templates')
      .update({
        name: template.name,
        kind: template.kind ?? 'gym',
        workout_type: template.workout_type ?? null,
        target_pace: template.target_pace ?? null,
        duration: template.duration ?? null,
        distance: template.distance ?? null,
        notes: template.notes ?? null,
      })
      .eq('id', templateId)
      .eq('user_id', uid)
      .select('id')
    if (error) throw error
    if (!data?.length) throw new Error(NOT_YOUR_TEMPLATE)

    const { error: delError } = await supabase
      .from('workout_template_exercises')
      .delete()
      .eq('template_id', templateId)
    if (delError) throw delError

    const rows = template.exercises.map(ex => ({
      exercise_name: ex.exercise_name,
      sets: ex.sets ?? null,
      reps: ex.reps || null,
      notes: ex.notes || null,
      template_id: templateId,
      user_id: uid,
    }))
    if (rows.length) {
      const { error: insError } = await supabase.from('workout_template_exercises').insert(rows)
      if (insError) throw insError
    }
    return true
  },

  getWorkoutTemplateExercises: async (templateId: number): Promise<WorkoutTemplateExercise[]> => {
    const { data, error } = await supabase
      .from('workout_template_exercises')
      .select('*')
      .eq('template_id', templateId)
    if (error) throw error
    return data as WorkoutTemplateExercise[]
  },

  /**
   * Delete one of *your* templates.
   *
   * The library is shared, so the owner filter matters: RLS enforces it server
   * side, but without it here a delete of someone else's row would silently
   * affect nothing and still report success.
   */
  deleteWorkoutTemplate: async (templateId: number): Promise<boolean> => {
    const uid = currentUserId()
    const { data, error } = await supabase
      .from('workout_templates')
      .delete()
      .eq('id', templateId)
      .eq('user_id', uid)
      .select('id')
    if (error) throw error
    if (!data?.length) throw new Error(NOT_YOUR_TEMPLATE)

    // The exercise rows are only reachable through their template, so they'd
    // sit in the table forever if the foreign key isn't set to cascade. Deleting
    // them afterwards is harmless when it is.
    await supabase
      .from('workout_template_exercises')
      .delete()
      .eq('template_id', templateId)
      .eq('user_id', uid)
    return true
  },

  // EXERCISES
  getExercises: async (): Promise<Exercise[]> => {
    const { data, error } = await supabase
      .from('exercises')
      .select('*')
    if (error) throw error
    return data as Exercise[]
  },

  // IMPORTED ACTIVITIES (FIT/GPX/TCX files)
  getImportedActivities: async (): Promise<any[]> => {
    if (!activityCache || Date.now() - activityCache.at > ACTIVITY_CACHE_MS) {
      const rows = (async () => {
        const { data, error } = await supabase
          .from('imported_activities')
          .select('id, data')
          .order('start_date', { ascending: false })
        if (error) throw error
        return (data || []).map(row => ({ ...row.data, id: row.id, source: 'import' }))
      })()
      activityCache = { at: Date.now(), rows }
      rows.catch(() => { if (activityCache?.rows === rows) activityCache = null })
    }
    // A copy of the list, so a caller's sort can't reorder everyone else's.
    return [...await activityCache.rows]
  },

  getImportedActivityById: async (id: number): Promise<any | null> => {
    const { data, error } = await supabase
      .from('imported_activities')
      .select('id, data')
      .eq('id', id)
      .maybeSingle()
    if (error) throw error
    return data ? { ...data.data, id: data.id, source: 'import' } : null
  },

  addImportedActivity: async (activity: any): Promise<{ id: number; duplicate: boolean }> => {
    const row = {
      start_date: activity.start_date,
      name: activity.name,
      sport: activity.sport_type,
      distance: activity.distance,
      moving_time: activity.moving_time,
      data: activity,
      user_id: currentUserId(),
    }
    const { data, error } = await supabase
      .from('imported_activities')
      .insert([row])
      .select('id')
    invalidateActivityCache()
    if (error) {
      // 23505 = unique violation on (start_date, distance): already imported
      if (error.code === '23505') return { id: 0, duplicate: true }
      if (isMissingTable(error)) {
        throw new Error('MISSING_TABLE: run supabase_imported_activities.sql in the Supabase SQL editor first.')
      }
      throw error
    }
    return { id: data[0].id, duplicate: false }
  },

  // PROGRESS PHOTOS — rows are per-user; the images sit in a private bucket
  // under a folder named after the user, and are only ever read through
  // short-lived signed URLs.
  getProgressPhotos: async (): Promise<ProgressPhoto[]> => {
    const { data, error } = await supabase
      .from('progress_photos')
      .select(PHOTO_COLUMNS)
      .order('taken_on', { ascending: true })
    if (error) {
      if (isMissingTable(error)) throw new Error(MISSING_PHOTOS)
      throw error
    }
    return (data ?? []) as ProgressPhoto[]
  },

  /**
   * Upload an already re-encoded JPEG and record it. If the row can't be
   * written the file is removed again, so a failed save never leaves an
   * invisible photo sitting in storage.
   */
  addProgressPhoto: async (
    image: Blob,
    size: { width: number; height: number },
    meta: ProgressPhotoMeta,
  ): Promise<ProgressPhoto> => {
    const uid = currentUserId()
    if (!uid) throw new Error('Not signed in')
    const path = `${uid}/${crypto.randomUUID()}.jpg`

    const up = await supabase.storage.from(PHOTO_BUCKET).upload(path, image, {
      contentType: 'image/jpeg',
      upsert: false,
      cacheControl: '31536000',
    })
    if (up.error) {
      if (isMissingBucket(up.error)) throw new Error(MISSING_PHOTOS)
      throw up.error
    }

    const { data, error } = await supabase
      .from('progress_photos')
      .insert([{ ...meta, path, width: size.width, height: size.height, user_id: uid }])
      .select(PHOTO_COLUMNS)
      .single()
    if (error) {
      await supabase.storage.from(PHOTO_BUCKET).remove([path])
      if (isMissingTable(error)) throw new Error(MISSING_PHOTOS)
      throw error
    }
    return data as ProgressPhoto
  },

  updateProgressPhoto: async (id: number, patch: Partial<ProgressPhotoMeta>): Promise<void> => {
    const { error } = await supabase.from('progress_photos').update(patch).eq('id', id)
    if (error) throw error
  },

  /**
   * Row first, then the file. If the file removal fails the photo is already
   * gone from the app; an orphaned file is invisible, a row pointing at a
   * missing file is a broken image.
   */
  deleteProgressPhoto: async (photo: Pick<ProgressPhoto, 'id' | 'path'>): Promise<void> => {
    const { error } = await supabase.from('progress_photos').delete().eq('id', photo.id)
    if (error) throw error
    const rm = await supabase.storage.from(PHOTO_BUCKET).remove([photo.path])
    if (rm.error) console.warn('Photo row deleted but its file could not be removed', photo.path, rm.error)
  },

  /**
   * Remove every file in the signed-in user's photo folder. Used before deleting
   * the account: storage files can't be deleted from SQL, so this has to happen
   * while the user still has a session. A missing bucket means there's nothing
   * to remove.
   */
  deleteAllMyPhotoFiles: async (): Promise<void> => {
    const uid = currentUserId()
    const bucket = supabase.storage.from(PHOTO_BUCKET)
    for (;;) {
      const { data, error } = await bucket.list(uid, { limit: 100 })
      if (error) {
        if (isMissingBucket(error)) return
        throw error
      }
      if (!data?.length) return
      const rm = await bucket.remove(data.map(f => `${uid}/${f.name}`))
      if (rm.error) throw rm.error
      // Storage reports a blocked delete as success with nothing removed; stop
      // rather than list the same files forever.
      if (!rm.data?.length) throw new Error('Could not remove your photo files.')
    }
  },

  /** Signed URLs for a batch of photos, keyed by path. Missing entries failed to sign. */
  signProgressPhotos: async (paths: string[], expiresInSecs = 3600): Promise<Record<string, string>> => {
    if (!paths.length) return {}
    const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, expiresInSecs)
    if (error) {
      if (isMissingBucket(error)) throw new Error(MISSING_PHOTOS)
      throw error
    }
    const out: Record<string, string> = {}
    for (const row of data ?? []) {
      if (row.path && row.signedUrl && !row.error) out[row.path] = row.signedUrl
    }
    return out
  },

  // FOOD DIARY — per-user rows, one per thing eaten.
  getMealEntries: async (fromDate: string, toDate: string): Promise<MealEntry[]> => {
    const { data, error } = await supabase
      .from('meal_entries')
      .select(MEAL_COLUMNS)
      .gte('date', fromDate)
      .lte('date', toDate)
      .order('created_at', { ascending: true })
    if (error) throw mealsError(error)
    return (data ?? []) as MealEntry[]
  },

  /** The most recent entries, newest first — the source of "recent foods". */
  getRecentMealEntries: async (limit = 300): Promise<MealEntry[]> => {
    const { data, error } = await supabase
      .from('meal_entries')
      .select(MEAL_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) throw mealsError(error)
    return (data ?? []) as MealEntry[]
  },

  addMealEntry: async (entry: AddMealEntryPayload): Promise<MealEntry> => {
    const { data, error } = await supabase
      .from('meal_entries')
      .insert([{ ...entry, user_id: currentUserId() }])
      .select(MEAL_COLUMNS)
      .single()
    if (error) throw mealsError(error)
    return data as MealEntry
  },

  /** Several entries in one insert: copying a day or a meal, or flushing the offline queue. */
  addMealEntries: async (entries: AddMealEntryPayload[]): Promise<MealEntry[]> => {
    if (!entries.length) return []
    const uid = currentUserId()
    const { data, error } = await supabase
      .from('meal_entries')
      .insert(entries.map(e => ({ ...e, user_id: uid })))
      .select(MEAL_COLUMNS)
    if (error) throw mealsError(error)
    return (data ?? []) as MealEntry[]
  },

  updateMealEntry: async (id: number, patch: Partial<AddMealEntryPayload>): Promise<MealEntry> => {
    const { data, error } = await supabase
      .from('meal_entries')
      .update(patch)
      .eq('id', id)
      .select(MEAL_COLUMNS)
      .single()
    if (error) throw mealsError(error)
    return data as MealEntry
  },

  deleteMealEntry: async (id: number): Promise<void> => {
    const { error } = await supabase.from('meal_entries').delete().eq('id', id)
    if (error) throw error
  },

  getFoods: async (): Promise<FoodItem[]> => {
    const { data, error } = await supabase.from('food_items').select(FOOD_COLUMNS).order('name')
    if (error) throw mealsError(error)
    return (data ?? []) as FoodItem[]
  },

  /** Without the category column the food is still saved, and comes back with no category. */
  saveFood: async (food: FoodItemPayload, id?: number): Promise<FoodItem> => {
    const send = (row: FoodItemPayload) => (id
      ? supabase.from('food_items').update(row).eq('id', id)
      : supabase.from('food_items').insert([{ ...row, user_id: currentUserId() }])).select(FOOD_COLUMNS).single()
    let { data, error } = await send(food)
    // PGRST204 is the API not knowing a column it was sent; 42703 is Postgres saying the same.
    if (error && 'category' in food && (error.code === 'PGRST204' || isMissingColumn(error)) && /category/.test(error.message)) {
      const { category: _category, ...rest } = food
      ;({ data, error } = await send(rest))
    }
    if (error) throw mealsError(error)
    return data as FoodItem
  },

  /** Also removes it from saved meals (cascade); past diary entries keep their numbers. */
  deleteFood: async (id: number): Promise<void> => {
    const { error } = await supabase.from('food_items').delete().eq('id', id)
    if (error) throw error
  },

  getSavedMeals: async (): Promise<SavedMeal[]> => {
    const { data, error } = await supabase
      .from('saved_meals')
      .select('id, name, items:saved_meal_items(food_id, grams)')
      .order('name')
    if (error) throw mealsError(error)
    return (data ?? []) as SavedMeal[]
  },

  /** Create or replace a saved meal and its ingredient list. */
  saveSavedMeal: async (meal: { name: string; items: { food_id: number; grams: number }[] }, id?: number): Promise<number> => {
    const uid = currentUserId()
    const head = id
      ? await supabase.from('saved_meals').update({ name: meal.name }).eq('id', id).select('id').single()
      : await supabase.from('saved_meals').insert([{ name: meal.name, user_id: uid }]).select('id').single()
    if (head.error) throw mealsError(head.error)
    const mealId = (head.data as { id: number }).id
    // Insert the new list before deleting the old one, so a failed save never empties the recipe.
    const old = id ? await supabase.from('saved_meal_items').select('id').eq('meal_id', mealId) : null
    if (old?.error) throw old.error
    if (meal.items.length) {
      const ins = await supabase.from('saved_meal_items')
        .insert(meal.items.map(it => ({ ...it, meal_id: mealId, user_id: uid })))
      if (ins.error) throw ins.error
    }
    const oldIds = (old?.data ?? []).map(r => (r as { id: number }).id)
    if (oldIds.length) {
      const del = await supabase.from('saved_meal_items').delete().in('id', oldIds)
      if (del.error) throw del.error
    }
    return mealId
  },

  deleteSavedMeal: async (id: number): Promise<void> => {
    const { error } = await supabase.from('saved_meals').delete().eq('id', id)
    if (error) throw error
  },

  deleteImportedActivity: async (id: number): Promise<number> => {
    const { error } = await supabase
      .from('imported_activities')
      .delete()
      .eq('id', id)
    invalidateActivityCache()
    if (error) throw error
    return 1
  }
}
