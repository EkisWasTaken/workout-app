-- =============================================================================
-- GYM LOG — keeps the sets, reps and weight of every exercise on a gym session:
--   [{ "name": "Bench press", "sets": 3, "reps": "6-10",
--      "log": [{ "kg": 80, "reps": 8 }] }]
--
-- Until this is run the app still saves what you log, as text in the session's
-- notes, but it can't track progress per exercise.
--
-- Run once in the Supabase SQL editor. Safe to re-run.
-- The column is covered by the existing row-level security on workouts.
-- =============================================================================

alter table public.workouts add column if not exists exercises jsonb;
