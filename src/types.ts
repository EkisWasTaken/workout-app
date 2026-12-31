export interface Workout {
	id: number;
	date: string;
	name: string;
	duration?: number;
	caloriesBurned?: number;
	type?: string;
	targetPace?: string;
	gymType?: string;
	isCompleted?: number;
	/**
	 * The imported activity that recorded this session.
	 *
	 * A number. Older rows hold the same id as a string, some of them decimal
	 * ("17045921530.0") from a pre-migration Strava id — so anything reading it
	 * goes through `toActivityId` in `utils/workoutSport.ts` rather than
	 * comparing it directly.
	 */
	stravaActivityId?: number;
	actualDuration?: number;
	rpe?: number;
	notes?: string;
	totalWeightLifted?: number;
	distance?: number;
	/** Gym sessions logged exercise by exercise (supabase_gym_log.sql). */
	exercises?: SessionExercise[] | null;
}

export interface LoggedSet {
	kg: number;
	reps: number;
}

export interface SessionExercise {
	name: string;
	/** Planned working sets. */
	sets: number;
	/** Planned reps, e.g. "8-12". */
	reps: string;
	log?: LoggedSet[];
}

/** Normalised activity shape (originally modelled on the Strava API response). */
export interface Activity {
	id: number;
	name: string;
	distance: number;
	moving_time: number;
	type: string;
	sport_type?: string;
	start_date?: string; // Added for activity list data
	start_date_local: string;
	map?: {
		polyline?: string;
		summary_polyline?: string;
	};
	calories?: number;
	average_heartrate?: number;
	total_elevation_gain?: number;
	splits_metric?: Array<{
		distance: number;
		elapsed_time: number;
		elevation_difference: number;
		pace_zone: number;
		moving_time: number;
		split: number;
		average_speed: number;
		average_heartrate?: number;
		achievements?: any[];
		key_feature?: boolean;
	}>;
}

/** Downsampled per-second sensor data kept from an imported FIT/GPX file. */
export interface ActivityStreams {
	time: number[];        // seconds since start
	heartrate?: (number | null)[];
	velocity?: (number | null)[]; // m/s
	altitude?: (number | null)[]; // m
	distance?: (number | null)[]; // cumulative metres
	cadence?: (number | null)[];  // spm (runs) or rpm (rides)
}

export interface BestEffort {
	name: string;          // e.g. "1 km", "5 km"
	distance: number;      // metres
	elapsed_time: number;  // seconds
}

/**
 * An activity imported from a FIT/GPX file, plus raw streams and best
 * efforts extracted during parsing.
 */
export interface ImportedActivity extends Activity {
	source: 'import';
	average_speed?: number;      // m/s
	max_heartrate?: number;
	average_cadence?: number;    // spm (runs) or rpm (rides)
	elapsed_time?: number;
	streams?: ActivityStreams;
	best_efforts?: BestEffort[];
}

export interface CompleteWorkoutFormValues {
    notes: string;
    totalWeightLifted?: number;
    stravaActivityId?: number;
    distance?: number;
    actualDuration?: number;
    /** How hard it felt, 1–10. */
    rpe?: number;
}

export interface DateDataPoint {
  timestamp: number;
  value: number;
}

export type AddWorkoutPayload = Omit<Workout, "id">;
export type AddNutritionPayload = Omit<Nutrition, 'id'>;

export interface Nutrition {
	id: number;
	date: string;
	name: string;
	energyTarget_kcal?: number;
	proteinTarget_g?: number;
	carbTarget_g?: number;
	fatTarget_g?: number;
	mealsPerDay?: number;
	preWorkoutCarbs_g?: number;
	postWorkoutProtein_g?: number;
	hydration_ml?: number;
	fiber_g?: number;
	bodyWeightTarget_kg?: number;
	notes?: string;
}

export interface DailyWeight {
	id: number;
	date: string;
	weight: number;
}

export type AddDailyWeightPayload = Omit<DailyWeight, 'id'>;

export type TemplateKind = 'gym' | 'run' | 'bike' | 'other';

export interface WorkoutTemplate {
	id: number;
	name: string;
	/**
	 * Who created it. The template library is shared across accounts, so this is
	 * what tells the UI whose row it is — only the owner may edit or delete.
	 */
	user_id?: string | null;
	/** What sort of session this template builds. Older rows default to 'gym'. */
	kind?: TemplateKind;
	/** Run flavour ("Easy", "Threshold") or gym split ("Push"); copied onto the workout. */
	workout_type?: string | null;
	/** Runs only, e.g. "5:00". */
	target_pace?: string | null;
	/** Planned minutes. */
	duration?: number | null;
	/** Runs only, planned kilometres. */
	distance?: number | null;
	notes?: string | null;
}

export interface WorkoutTemplateExercise {
	id: number;
	template_id: number;
	exercise_name: string;
	sets?: number;
	reps?: string;
	notes?: string;
}

export interface Exercise {
  id: number;
  name: string;
  body_part: string;
}

export type RacePriority = 'A' | 'B' | 'C';

export interface RaceGoal {
	id: number;
	name: string;
	date: string;
	distance_km?: number | null;
	goal_time_secs?: number | null;
	/** What you actually ran. The most trustworthy input to current VDOT. */
	result_time_secs?: number | null;
	/** Expected time multiplier vs flat road: 1.10 = a hilly course runs 10% slower. */
	terrain_factor?: number | null;
	priority?: RacePriority;
}

export type AddRaceGoalPayload = Omit<RaceGoal, 'id'>;

/**
 * A standing target time for one canonical distance.
 * `target_date` null means "someday": tracked as a gap, never drives paces.
 */
export interface DistanceGoal {
	distance_m: number;
	goal_time_secs: number;
	target_date?: string | null;
}

/** Single-row settings, previously scattered across localStorage. */
export interface Profile {
	user_name: string | null;
	goal_weight: number | null;
	resting_hr: number | null;
	max_hr: number | null;
	/** Manual current VDOT; overrides everything derived from activities. */
	vdot_override: number | null;
	/**
	 * Body stats for the energy planner (supabase_body_stats.sql).
	 *
	 * A year rather than an age, so it doesn't silently go stale on a birthday.
	 */
	birth_year: number | null;
	height_cm: number | null;
	/** 'male' | 'female'. A term in the BMR equation, nothing more. */
	sex: string | null;
	/** Daily life outside training: 'sedentary' | 'light' | 'moderate' | 'very'. */
	activity_level: string | null;
}

/**
 * A dated thing you are training for — the unification of a race goal and a
 * standing distance goal. `date` null means aspirational.
 */
export interface Target {
	key: string;
	name: string;
	distanceM: number;
	goalTimeSecs: number;
	date: string | null;
	/** VDOT this goal demands, already adjusted for the course's terrain. */
	neededVdot: number;
	/** 1.0 for a flat road; distance goals are always flat by definition. */
	terrainFactor: number;
	kind: 'race' | 'distance';
}

export type PhotoPose = 'front' | 'side' | 'back';

/** A body-progress photo. The image itself lives in the private storage bucket. */
export interface ProgressPhoto {
	id: number;
	taken_on: string;
	pose: PhotoPose;
	/** Object key in the `progress-photos` bucket: "<user_id>/<uuid>.jpg". */
	path: string;
	width?: number | null;
	height?: number | null;
	weight_kg?: number | null;
	note?: string | null;
	align_scale: number;
	align_x: number;
	align_y: number;
	created_at?: string;
}

export type ProgressPhotoMeta = Pick<ProgressPhoto, 'taken_on' | 'pose' | 'weight_kg' | 'note' | 'align_scale' | 'align_x' | 'align_y'>;

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

/** One thing eaten. Macros are optional: often all you know is the kcal. */
export interface MealEntry {
	id: number;
	date: string;
	meal: MealSlot;
	name: string;
	kcal: number;
	protein_g: number | null;
	carbs_g: number | null;
	fat_g: number | null;
	grams?: number | null;
	food_id?: number | null;
	saved_meal_id?: number | null;
}

export type AddMealEntryPayload = Omit<MealEntry, 'id'>;

export type FoodCategory = 'protein' | 'dairy' | 'grains' | 'plants' | 'fats' | 'snacks' | 'drinks' | 'sport' | 'other';

/** A food in your own library. Nutrition is per 100 g, as on a packet. */
export interface FoodItem {
	id: number;
	name: string;
	kcal_per_100g: number;
	protein_per_100g: number | null;
	carbs_per_100g: number | null;
	fat_per_100g: number | null;
	/** One serving's weight, e.g. 60 for an egg, so it can be logged as "2 eggs". */
	serving_g?: number | null;
	/** What one serving is called: "egg", "scoop", "slice". */
	serving_name?: string | null;
	/** Only when you chose one; otherwise it is worked out from the name. */
	category?: FoodCategory | null;
}

export type FoodItemPayload = Omit<FoodItem, 'id'>;

/** A named recipe made of library foods. */
export interface SavedMeal {
	id: number;
	name: string;
	items: { food_id: number; grams: number }[];
}
