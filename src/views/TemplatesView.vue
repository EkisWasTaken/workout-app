<template>
  <div class="templates-view-wrapper">
    <div class="templates-content page">
      <header class="page-head">
        <div>
          <h1 class="page-title">Templates</h1>
          <p class="page-hint">
            Sessions you do again and again. Build one once, then add it to any date. You can use and
            copy anyone's templates, but only edit your own.
          </p>
        </div>
        <div class="tpl-top">
          <button v-if="missingProgram.length && !loadingTemplates" type="button" class="action-button" :disabled="addingProgram" @click="addProgram">Add gym program ({{ missingProgram.join(', ') }})</button>
          <button type="button" class="action-button primary" @click="showAddTemplateModal = true"><n-icon :component="AddOutline" />New template</button>
        </div>
      </header>

      <!-- The exercise library used to be its own page in the menu. It only
           exists to feed gym templates, so it lives here as a second tab. -->
      <nav class="tabbar" role="tablist" aria-label="Templates sections">
        <button :class="{ active: tab === 'templates' }" role="tab"
          :aria-selected="tab === 'templates'" @click="setTab('templates')">
          Templates<span class="tab-count">{{ templates.length }}</span>
        </button>
        <button :class="{ active: tab === 'exercises' }" role="tab"
          :aria-selected="tab === 'exercises'" @click="setTab('exercises')">
          Exercise library<span class="tab-count">{{ exerciseLibrary.length }}</span>
        </button>
      </nav>

      <ExerciseLibrary
        v-if="tab === 'exercises'"
        :exercises="exerciseLibrary"
        :templates="templates"
        :template-exercises="exercisesByTemplate"
        :loading="loadingTemplates || loadingExercises"
        :failed="exercisesFailed"
        @open-template="openTemplateById"
        @new-template="startNewGymTemplate"
        @show-templates="setTab('templates')"
      />

      <template v-else>
      <div v-if="loadingTemplates" class="tpl-grid">
        <div v-for="i in 3" :key="i" class="tpl-card">
          <Skeleton height="84px" radius="14px" :delay="i * 90" />
          <Skeleton width="60%" height="24px" :delay="i * 90 + 40" />
          <Skeleton width="80%" height="14px" :delay="i * 90 + 80" />
        </div>
      </div>

      <div v-else-if="templates.length" class="tpl-grid">
        <article v-for="t in templates" :key="t.id" class="tpl-card" :style="{ '--tag-color': kindColor(t.kind) }">
          <div class="tpl-draw">
            <SessionGraph v-if="partsFor(t).length" :parts="partsFor(t)" bare compact aria-hidden="true" />
          </div>
          <h2>{{ t.name }}</h2>
          <p class="tpl-facts">{{ templateSummary(t) }}</p>
          <!-- The exercises are the point of a gym template: without them every push day looks the same. -->
          <ul v-if="exercisesByTemplate[t.id]?.length" class="tpl-lifts">
            <li v-for="ex in exercisesByTemplate[t.id].slice(0, 4)" :key="ex.id"><span>{{ ex.exercise_name }}</span><b>{{ setsReps(ex) }}</b></li>
            <li v-if="exercisesByTemplate[t.id].length > 4" class="more">and {{ exercisesByTemplate[t.id].length - 4 }} more</li>
          </ul>
          <footer>
            <button type="button" class="action-button primary" @click="openSchedule(t)">Add to schedule</button>
            <button v-if="isOwn(t)" type="button" class="action-button" @click="openEdit(t)">Edit</button>
            <!-- Someone else's template can't be edited; a copy is yours to change. -->
            <button v-else type="button" class="action-button" :disabled="duplicatingId === t.id" @click="duplicate(t)">Copy to mine</button>
          </footer>
        </article>
      </div>
      <div v-else class="tpl-empty">
        <p>No templates yet. Make one for a session you repeat every week.</p>
        <button type="button" class="action-button primary" @click="showAddTemplateModal = true">New template</button>
      </div>
      </template>

      <CustomModal v-model:show="showAddTemplateModal" :title="editingId ? 'Edit template' : 'New template'">
        <form class="form-container" :style="{ '--tag-color': kindColor(newTemplate.kind) }" @submit.prevent="saveTemplate">
          <div class="choices" role="group" aria-label="Sport">
            <button v-for="k in KINDS" :key="k" type="button" :aria-pressed="newTemplate.kind === k" @click="newTemplate.kind = k">{{ KIND_LABELS[k] }}</button>
          </div>

          <div class="form-row">
            <label class="form-group"><span class="form-legend">Name</span><input v-model="newTemplate.name" type="text" :placeholder="newTemplate.kind === 'gym' ? 'Push day' : 'Threshold 5×1k'" /></label>
            <label class="form-group"><span class="form-legend">{{ newTemplate.kind === 'gym' ? 'Split' : 'Type' }}</span><input v-model="newTemplate.workout_type" type="text" :placeholder="typeFieldPlaceholder" /></label>
          </div>

          <div class="form-row">
            <NumField v-if="isDistanceKind" v-model="newTemplate.distance" label="Distance" unit="km" :min="0" :max="500" :step="0.1" />
            <NumField v-model="newTemplate.duration" label="Time" unit="min" :min="0" :max="1440" />
          </div>
          <label v-if="isDistanceKind" class="form-group"><span class="form-legend">Target pace per km</span><input v-model="newTemplate.target_pace" type="text" placeholder="5:00" /></label>

          <SessionGraph v-if="formParts.length" :key="formParts.length" :parts="formParts" :bare="newTemplate.kind === 'gym'" class="tpl-live" />

          <div v-if="newTemplate.kind === 'gym'" class="form-group">
            <span class="form-legend">Exercises</span>
            <datalist id="tpl-exercises"><option v-for="n in exerciseNames" :key="n" :value="n" /></datalist>
            <div v-for="(ex, i) in newTemplate.exercises" :key="i" class="ex-edit">
              <input v-model="ex.exercise_name" type="text" list="tpl-exercises" :aria-label="`Exercise ${i + 1}`" placeholder="Bench press" />
              <input v-model.number="ex.sets" type="number" inputmode="numeric" min="0" max="20" aria-label="Sets" placeholder="Sets" />
              <input v-model="ex.reps" type="text" aria-label="Reps" placeholder="8-12" />
              <button type="button" class="ex-drop" :aria-label="`Remove ${ex.exercise_name || 'exercise'}`" @click="newTemplate.exercises.splice(i, 1)"><n-icon :component="CloseOutline" /></button>
              <input v-model="ex.notes" class="ex-note" type="text" aria-label="Note" placeholder="Note, if it needs one" />
            </div>
            <button type="button" class="action-button" @click="addExercise">Add exercise</button>
          </div>

          <label class="form-group"><span class="form-legend">{{ isDistanceKind ? 'Notes and plan' : 'Notes' }}</span>
            <textarea v-model="newTemplate.notes" :placeholder="isDistanceKind ? 'Warm-up 2 km, 5 x 1200 m with 90 s jog, cool-down 2 km' : 'Copied onto the session you schedule'" />
          </label>

          <div class="modal-actions">
            <button v-if="editingId" type="button" class="action-button delete-button" @click="confirming ? deleteTemplate(editingId) : (confirming = true)">{{ confirming ? 'Tap again to delete' : 'Delete' }}</button>
            <button type="submit" class="action-button primary" :disabled="saving">{{ saving ? 'Saving' : editingId ? 'Save changes' : 'Create template' }}</button>
          </div>
        </form>
      </CustomModal>

      <CustomModal v-model:show="showScheduleModal" :title="scheduleTarget?.name ?? 'Add to schedule'">
        <form class="form-container" :style="{ '--tag-color': kindColor(scheduleTarget?.kind) }" @submit.prevent="confirmSchedule">
          <SessionGraph v-if="scheduleTarget && partsFor(scheduleTarget).length" :parts="partsFor(scheduleTarget)" :bare="(scheduleTarget.kind ?? 'gym') === 'gym'" class="tpl-live" />
          <label class="form-group"><span class="form-legend">Date</span><input v-model="scheduleDate" type="date" required /></label>
          <div class="form-group"><span class="form-legend">How many weeks in a row</span>
            <div class="choices" role="group" aria-label="Weeks in a row"><button v-for="n in REPEATS" :key="n" type="button" :aria-pressed="scheduleWeeks === n" @click="scheduleWeeks = n">{{ n === 1 ? 'Just once' : n }}</button></div>
          </div>
          <div class="modal-actions"><button type="submit" class="action-button primary" :disabled="scheduling || !scheduleDate">{{ scheduleWeeks === 1 ? 'Add session' : `Add ${scheduleWeeks} sessions` }}</button></div>
        </form>
      </CustomModal>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NIcon, useMessage } from 'naive-ui';
import { AddOutline, CloseOutline } from '@vicons/ionicons5';
import { addWeeks, format, parseISO } from 'date-fns';
import type { Workout, WorkoutTemplate, WorkoutTemplateExercise, TemplateKind, Exercise } from '../types';
import { db, NOT_YOUR_TEMPLATE } from '@/db';
import Skeleton from '@/components/Skeleton.vue';
import ExerciseLibrary from '@/components/ExerciseLibrary.vue';
import { auth } from '@/auth';
import { buildWorkoutFromTemplate, KIND_TO_TYPE } from '@/utils/templateSession';
import { GYM_PROGRAM, withLibraryExercises } from '@/utils/gym';
import { gymSplit } from '@/utils/workouts';
import { gymGraph, sessionGraph, type SessionPart } from '@/utils/sessionGraph';
import CustomModal from '@/components/CustomModal.vue';
import NumField from '@/components/NumField.vue';
import SessionGraph from '@/components/SessionGraph.vue';

/** Templates are a shared library; only the creator gets the destructive actions. */
const isOwn = (t: WorkoutTemplate) => !t.user_id || t.user_id === auth.user?.id;

const message = useMessage();
const templates = ref<WorkoutTemplate[]>([]);
const showAddTemplateModal = ref(false);
const saving = ref(false);
/** Set while the modal is editing an existing row; null while creating one. */
const editingId = ref<number | null>(null);
const loadingTemplates = ref(true);
const duplicatingId = ref<number | null>(null);
/** Exercise lists for every gym template, so the list can show what's in them. */
const exercisesByTemplate = ref<Record<number, WorkoutTemplateExercise[]>>({});

interface NewTemplate {
  kind: TemplateKind;
  name: string;
  workout_type: string;
  target_pace: string;
  distance: number | null;
  duration: number | null;
  notes: string;
  exercises: Partial<WorkoutTemplateExercise>[];
}

const blankTemplate = (): NewTemplate => ({
  kind: 'gym', name: '', workout_type: '', target_pace: '',
  distance: null, duration: null, notes: '', exercises: [],
});

const newTemplate = ref<NewTemplate>(blankTemplate());

const resetNewTemplate = () => {
  newTemplate.value = blankTemplate();
  editingId.value = null;
  confirming.value = false;
};
/** Delete asks for a second tap. */
const confirming = ref(false);
// Cleared once it is closed, so the form doesn't empty in front of you.
watch(showAddTemplateModal, open => { if (!open) setTimeout(() => { if (!showAddTemplateModal.value) resetNewTemplate(); }, 300); });

const isDistanceKind = computed(() => newTemplate.value.kind === 'run' || newTemplate.value.kind === 'bike');

const KIND_LABELS: Record<TemplateKind, string> = { gym: 'Gym', run: 'Run', bike: 'Bike', other: 'Other' };
const KINDS: TemplateKind[] = ['run', 'gym', 'bike', 'other'];
const kindColor = (k?: TemplateKind) => `var(--color-${k === 'run' ? 'running' : k || 'gym'}-primary)`;

const typeFieldPlaceholder = computed(() =>
  newTemplate.value.kind === 'gym' ? 'Push, Pull, Legs'
    : newTemplate.value.kind === 'run' ? 'Easy, Threshold, Long, Intervals' : 'Optional');

function templateSummary(t: WorkoutTemplate): string {
  const bits: string[] = [];
  if (t.workout_type) bits.push(t.workout_type);
  if (t.kind === 'run' || t.kind === 'bike') {
    if (t.distance) bits.push(`${t.distance} km`);
    // target_pace is free text — some values already carry a unit ("…6:15/km").
    if (t.target_pace) bits.push(t.target_pace.includes('km') || !/^\d/.test(t.target_pace) ? t.target_pace : `${t.target_pace}/km`);
  }
  if (t.duration) bits.push(`${t.duration} min`);
  const exs = exercisesByTemplate.value[t.id];
  if ((t.kind ?? 'gym') === 'gym' && exs?.length) {
    bits.push(`${exs.length} exercise${exs.length === 1 ? '' : 's'}`);
  }
  if (!isOwn(t)) bits.push('shared with you');
  return bits.join(', ') || 'No details yet';
}

const setsReps = (ex: Partial<WorkoutTemplateExercise>) => [ex.sets ? `${ex.sets}×` : '', ex.reps ?? ''].join('').trim();

/** The session as the schedule will draw it. Paces only set how wide the blocks are, so typical ones will do. */
function draw(t: Pick<WorkoutTemplate, 'name' | 'kind' | 'distance' | 'duration' | 'notes' | 'target_pace'>, exs: Partial<WorkoutTemplateExercise>[]): SessionPart[] {
  const kind = t.kind ?? 'gym';
  if (kind === 'gym') return gymGraph(exs.filter(e => e.exercise_name).map(e => ({ name: e.exercise_name!, sets: Math.min(20, Number(e.sets) || 1), reps: e.reps ?? '' })));
  return sessionGraph({
    id: 0, name: t.name, date: '', type: KIND_TO_TYPE[kind], isCompleted: 0, notes: t.notes ?? undefined,
    distance: t.distance ?? undefined, duration: t.duration ?? undefined, targetPace: t.target_pace ?? undefined,
  } as Workout, { easy: 360, work: 260 }) ?? [];
}
const drawings = computed(() => new Map(templates.value.map(t => [t.id, draw(t, exercisesByTemplate.value[t.id] ?? [])])));
const partsFor = (t: WorkoutTemplate) => drawings.value.get(t.id) ?? [];
const formParts = computed(() => draw(newTemplate.value, newTemplate.value.exercises));

async function loadTemplates() {
  try {
    templates.value = await db.getWorkoutTemplates();
  } catch (e) {
    console.error('Failed to load templates', e);
    message.error("Couldn't load templates. Check your connection and refresh.");
    return;
  } finally {
    loadingTemplates.value = false;
  }
  // One query for every template's exercises rather than one per row. Failing
  // here only costs the exercise preview, so the list still renders.
  try {
    exercisesByTemplate.value = await db.getTemplateExerciseCounts();
  } catch (e) {
    console.warn('Template exercises unavailable', e);
  }
}

/** The shared exercise library: the second tab, and the name suggestions in the editor. */
const exerciseLibrary = ref<Exercise[]>([]);
const loadingExercises = ref(true);
const exercisesFailed = ref(false);
const exerciseNames = computed(() => exerciseLibrary.value.map(e => e.name).sort());
db.getExercises()
  .then(list => { exerciseLibrary.value = withLibraryExercises(list); })
  .catch(e => { console.error('Failed to load exercises', e); exercisesFailed.value = true; })
  .finally(() => { loadingExercises.value = false; });

const scheduleWeeks = ref(1);
const REPEATS = [1, 2, 3, 4, 6, 8, 12];

function addExercise() {
  newTemplate.value.exercises.push({ exercise_name: '', sets: undefined, reps: '', notes: '' });
}

/** The row shape both create and update take, from whatever the form holds. */
function templatePayload(t: NewTemplate) {
  const distanceKind = t.kind === 'run' || t.kind === 'bike';
  return {
    name: t.name.trim(),
    kind: t.kind,
    workout_type: t.workout_type.trim() || null,
    target_pace: distanceKind ? (t.target_pace.trim() || null) : null,
    distance: distanceKind ? t.distance : null,
    duration: t.duration,
    notes: t.notes.trim() || null,
    // A row left blank in the editor is not an exercise; it used to reach the
    // database as an empty name and then show up as a nameless line.
    exercises: t.kind === 'gym' ? t.exercises.filter(ex => ex.exercise_name?.trim()).map(ex => ({ ...ex, sets: Number(ex.sets) || undefined })) : [],
  };
}

/** Program days you have no template with exercises for. */
const missingProgram = computed(() => (Object.keys(GYM_PROGRAM) as (keyof typeof GYM_PROGRAM)[])
  .filter(split => !templates.value.some(t => isOwn(t) && (t.kind ?? 'gym') === 'gym'
    && gymSplit(t.workout_type || t.name) === split && exercisesByTemplate.value[t.id]?.length)));

const addingProgram = ref(false);

/** Turns the built-in program into your own templates, so each exercise can be edited. */
async function addProgram() {
  addingProgram.value = true;
  try {
    for (const split of missingProgram.value) {
      await db.addWorkoutTemplate({
        name: `${split} (program)`, kind: 'gym', workout_type: split, duration: split === 'Upper' ? 45 : 55,
        exercises: GYM_PROGRAM[split].map(e => ({ exercise_name: e.name, sets: e.sets, reps: e.reps })),
      });
      await loadTemplates();
    }
    message.success('Gym program added to your templates.');
  } catch (e) {
    console.error('Adding the gym program failed', e);
    message.error("Couldn't add the whole program. Check your connection and try again.");
  } finally {
    addingProgram.value = false;
  }
}

async function saveTemplate() {
  const t = newTemplate.value;
  if (!t.name.trim()) { message.error('Please enter a template name.'); return; }
  if (t.kind === 'gym' && t.exercises.some(ex => !ex.exercise_name?.trim())) {
    message.error('All exercises must have a name.'); return;
  }

  saving.value = true;
  const id = editingId.value;
  try {
    if (id === null) await db.addWorkoutTemplate(templatePayload(t));
    else await db.updateWorkoutTemplate(id, templatePayload(t));
    showAddTemplateModal.value = false;
    await loadTemplates();
    message.success(id === null ? 'Template created.' : 'Template updated.');
  } catch (e: any) {
    console.error('Template save failed', e);
    message.error(e?.message === NOT_YOUR_TEMPLATE
      ? "That template belongs to someone else. Copy it to your own library first."
      : "Couldn't save the template. Check your connection and try again.");
  } finally {
    saving.value = false;
  }
}

/** Load an existing row back into the form. */
function openEdit(template: WorkoutTemplate) {
  newTemplate.value = {
    kind: template.kind ?? 'gym',
    name: template.name,
    workout_type: template.workout_type ?? '',
    target_pace: template.target_pace ?? '',
    distance: template.distance ?? null,
    duration: template.duration ?? null,
    notes: template.notes ?? '',
    exercises: (exercisesByTemplate.value[template.id] ?? []).map(ex => ({
      exercise_name: ex.exercise_name, sets: ex.sets, reps: ex.reps ?? '', notes: ex.notes ?? '',
    })),
  };
  editingId.value = template.id;
  showAddTemplateModal.value = true;
}

/**
 * Copy someone else's template into your own library, exercises and all.
 * The library is shared but only the owner may change a row, so copying is the
 * only way to start from a session a friend built and then adjust it.
 */
async function duplicate(template: WorkoutTemplate) {
  duplicatingId.value = template.id;
  try {
    await db.addWorkoutTemplate({
      name: `${template.name} (copy)`,
      kind: template.kind ?? 'gym',
      workout_type: template.workout_type ?? null,
      target_pace: template.target_pace ?? null,
      distance: template.distance ?? null,
      duration: template.duration ?? null,
      notes: template.notes ?? null,
      exercises: (exercisesByTemplate.value[template.id] ?? []).map(ex => ({
        exercise_name: ex.exercise_name, sets: ex.sets, reps: ex.reps, notes: ex.notes,
      })),
    });
    await loadTemplates();
    message.success('Copied to your templates.');
  } catch (e) {
    console.error('Template copy failed', e);
    message.error("Couldn't copy that template. Check your connection and try again.");
  } finally {
    duplicatingId.value = null;
  }
}

async function deleteTemplate(templateId: number) {
  try {
    await db.deleteWorkoutTemplate(templateId);
    showAddTemplateModal.value = false;
    await loadTemplates();
    message.success('Template deleted.');
  } catch (e: any) {
    console.error('Template delete failed', e);
    message.error(e?.message === NOT_YOUR_TEMPLATE
      ? 'That template belongs to someone else, so only they can delete it.'
      : "Couldn't delete the template. Check your connection and try again.");
  }
}

// ── schedule a template onto a date → creates a workout ──────────────────────
const showScheduleModal = ref(false);
const scheduleTarget = ref<WorkoutTemplate | null>(null);
const today = () => format(new Date(), 'yyyy-MM-dd');
const scheduleDate = ref(today());
const scheduling = ref(false);

function openSchedule(template: WorkoutTemplate) {
  scheduleTarget.value = template;
  scheduleDate.value = today();
  scheduleWeeks.value = 1;
  showScheduleModal.value = true;
}

async function confirmSchedule() {
  const template = scheduleTarget.value;
  if (!template) return;
  scheduling.value = true;
  try {
    const start = parseISO(scheduleDate.value);
    for (let i = 0; i < scheduleWeeks.value; i++) {
      const date = format(addWeeks(start, i), 'yyyy-MM-dd');
      await db.addWorkout(await buildWorkoutFromTemplate(template, date));
    }
    showScheduleModal.value = false;
    message.success(scheduleWeeks.value === 1
      ? `Added to ${format(start, 'EEE d MMM')}.`
      : `Added every ${format(start, 'EEEE')} for ${scheduleWeeks.value} weeks.`);
  } catch (e: any) {
    console.error('Schedule failed', e);
    message.error("Couldn't add it to the schedule. Check your connection and try again.");
  } finally {
    scheduling.value = false;
  }
}

const route = useRoute();
const router = useRouter();

type Tab = 'templates' | 'exercises';
/** `?tab=exercises` is how the old /exercises page and its links land here. */
const tab = ref<Tab>(route.query.tab === 'exercises' ? 'exercises' : 'templates');
// Follow the URL too, so a link to ?tab=exercises works from this page itself.
watch(() => route.query.tab, q => { tab.value = q === 'exercises' ? 'exercises' : 'templates'; });
function setTab(next: Tab) {
  tab.value = next;
  const { tab: _drop, ...rest } = route.query;
  router.replace({ query: next === 'exercises' ? { ...rest, tab: 'exercises' } : rest });
}

/** From the library: edit a template that uses an exercise. */
function openTemplateById(id: number) {
  const t = templates.value.find(t => t.id === id);
  if (!t) return;
  if (isOwn(t)) openEdit(t);
  else setTab('templates');
}

function startNewGymTemplate() {
  newTemplate.value.kind = 'gym';
  showAddTemplateModal.value = true;
}

/**
 * `?edit=<id>` opens that template's editor — the Exercises page links here from
 * an exercise to the templates that use it. Someone else's template can't be
 * edited, so for those the link just lands on the list.
 */
onMounted(async () => {
  await loadTemplates();
  const id = Number(route.query.edit);
  if (!route.query.edit || !Number.isFinite(id)) return;
  const { edit: _drop, ...rest } = route.query;
  router.replace({ query: rest });
  const t = templates.value.find(t => t.id === id);
  if (t && isOwn(t)) openEdit(t);
});
</script>

<style scoped>
.templates-view-wrapper { width: 100%; min-height: 100%; }
.tpl-top { display: flex; flex-wrap: wrap; gap: 10px; }

.tpl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 320px), 1fr)); gap: 16px; }
.tpl-card { display: flex; flex-direction: column; min-width: 0; padding: 22px; border: 1px solid var(--card-edge); border-radius: 24px; background: var(--surface-color); }
.tpl-draw { display: flex; align-items: flex-end; min-height: 84px; margin-bottom: 18px; }
.tpl-draw > * { --h: 84px; width: 100%; }
.tpl-card h2 { margin: 0; font-size: 1.5rem; font-weight: 800; font-stretch: 112%; letter-spacing: -0.04em; line-height: 1.1; overflow-wrap: anywhere; }
.tpl-facts { margin: 7px 0 0; color: var(--text-secondary); font-size: 0.95rem; }
.tpl-lifts { margin: 16px 0 0; padding: 0; list-style: none; font-size: 0.95rem; }
.tpl-lifts li { display: flex; justify-content: space-between; gap: 14px; padding: 4px 0; }
.tpl-lifts span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tpl-lifts b { flex: none; font-weight: 700; font-variant-numeric: tabular-nums; }
.tpl-lifts .more { color: var(--text-secondary); }
.tpl-card footer { display: flex; gap: 8px; margin-top: auto; padding-top: 20px; }
.tpl-card footer .primary { flex: 1; }
.tpl-card footer .action-button { padding: 0 16px; white-space: nowrap; }
.tpl-empty { display: grid; justify-items: start; gap: 16px; padding: 32px 0; }
.tpl-empty p { margin: 0; font-size: 1.05rem; color: var(--text-secondary); }

.tpl-live { --h: 104px; }
.ex-edit { display: grid; grid-template-columns: minmax(0, 1fr) 76px 92px 48px; gap: 8px; padding-bottom: 12px; }
.ex-edit .ex-note { grid-column: 1 / 4; }
.ex-drop { display: grid; place-items: center; height: 48px; border: 0; border-radius: 14px; background: var(--surface-2); color: var(--text-secondary); font-size: 1.2rem; cursor: pointer; }
.ex-drop:hover { background: var(--danger-soft); color: var(--danger-color); }
@media (max-width: 520px) {
  .ex-edit { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 48px; }
  .ex-edit > :first-child, .ex-edit .ex-note { grid-column: 1 / -1; }
}
</style>
