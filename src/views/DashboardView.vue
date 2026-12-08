<template>
  <div class="dashboard-view-wrapper">
    <div class="dashboard-view page">
      <!-- One compact toolbar. The everyday actions stay one click away; the
           planning tools you reach for once a block live in the Plan menu. -->
      <div class="page-head">
        <h1 class="page-title">Schedule</h1>
        <div class="actions-bar">
          <button @click="showLogWeightModal = true" class="icon-action" title="Log weight" aria-label="Log weight">
            <n-icon :component="BodyOutline" />
          </button>
          <button @click="showActivityImport = true" class="icon-action"
            title="Import watch files (.fit, .gpx, .tcx)" aria-label="Import watch files">
            <n-icon :component="WatchOutline" />
          </button>
          <div ref="planMenuEl" class="menu-wrap">
            <button class="action-button" :class="{ open: showPlanMenu }" @click="showPlanMenu = !showPlanMenu"
              aria-haspopup="menu" :aria-expanded="showPlanMenu">
              <n-icon :component="TrendingUpOutline" /> Plan
              <n-icon :component="ChevronDownOutline" class="caret" />
            </button>
            <div v-if="showPlanMenu" class="menu" role="menu" @click="showPlanMenu = false">
              <button role="menuitem" @click="showBuildPlan = true">
                <n-icon :component="TrendingUpOutline" />
                <span><strong>Build plan</strong><small>Phased plan up to a race</small></span>
              </button>
              <button v-if="hasSessions" role="menuitem" @click="openFuelPlan">
                <n-icon :component="FlameOutline" />
                <span><strong>Fuel plan</strong><small>Calories and macros from the schedule</small></span>
              </button>
              <button v-if="hasSessions" role="menuitem" :disabled="isActionLoading" @click="copyLastWeek">
                <n-icon :component="CopyOutline" />
                <span><strong>Copy last week</strong><small>Duplicate it onto this week</small></span>
              </button>
              <button role="menuitem" @click="handleImportSys">
                <n-icon :component="CloudUploadOutline" />
                <span><strong>Import plan (CSV)</strong><small>Add or update many sessions</small></span>
              </button>
              <template v-if="hasSessions">
                <div class="menu-sep" />
                <button role="menuitem" class="danger" @click="openClearPlanned">
                  <n-icon :component="TrashOutline" />
                  <span><strong>Clear planned</strong><small>Logged sessions are kept</small></span>
                </button>
              </template>
            </div>
          </div>
          <button @click="openAddWorkoutModal(null)" class="action-button primary">
            <n-icon :component="AddOutline" /> <span class="add-label">Add session</span>
          </button>
        </div>
      </div>

      <!-- An empty schedule is the first thing a new account sees here. Three
           ways to fill it, fastest first; the one-by-one route stays a link. -->
      <section v-if="workoutsLoaded && !hasSessions" class="empty-start">
        <h2>Let’s fill your schedule</h2>
        <p class="es-sub">Pick a starting point. You can mix them, and move or edit anything afterwards.</p>
        <div class="es-choices">
          <button class="es-choice" @click="showBuildPlan = true">
            <n-icon :component="TrendingUpOutline" class="es-icon" />
            <span class="es-title">Build a plan</span>
            <span class="es-text">
              A phased plan from now to your race: easy runs, intervals, long runs and gym days, with paces
              that follow your fitness.
              <template v-if="!raceGoals.length"><br><em>Needs a race first. You'll be shown where to add one.</em></template>
            </span>
          </button>
          <router-link to="/templates" class="es-choice">
            <n-icon :component="CopyOutline" class="es-icon" />
            <span class="es-title">Start from a template</span>
            <span class="es-text">Ready-made gym splits and run sessions. Pick one and drop it on a day.</span>
          </router-link>
          <button class="es-choice" @click="showActivityImport = true">
            <n-icon :component="WatchOutline" class="es-icon" />
            <span class="es-title">Import watch files</span>
            <span class="es-text">
              Bring in past .fit, .gpx or .tcx recordings so your fitness and paces start from real data.
            </span>
          </button>
        </div>
        <button class="es-single" @click="openAddWorkoutModal(null)">or add a single session</button>
      </section>

      <div class="calendar-container">
        <div class="calendar-header">
          <span class="month-display">{{ viewMode === 'week' ? weekRangeLabel : formattedCurrentMonth }}</span>
          <!-- One click back to where you are, from anywhere in the calendar. -->
          <div class="nav-group">
            <button @click="goPrev" class="nav-button" :aria-label="viewMode === 'week' ? 'Previous week' : 'Previous month'"><n-icon :component="ChevronBackOutline" /></button>
            <button @click="goToToday" class="today-button">Today</button>
            <button @click="goNext" class="nav-button" :aria-label="viewMode === 'week' ? 'Next week' : 'Next month'"><n-icon :component="ChevronForwardOutline" /></button>
          </div>
          <div class="view-toggle">
            <button :class="{ active: viewMode === 'month' }" @click="viewMode = 'month'">Month</button>
            <button :class="{ active: viewMode === 'week' }" @click="setWeekView">Week</button>
          </div>
        </div>

        <!-- Planned load for the week you are looking at, against the one before.
             Building a schedule is mostly a volume decision, and the numbers that
             answer it lived on another page entirely. -->
        <div v-if="viewMode === 'week' && weekSummary.sessions" class="wv-summary">
          <span class="wvs-item"><strong class="mono">{{ weekSummary.sessions }}</strong> session{{ weekSummary.sessions === 1 ? '' : 's' }}</span>
          <span v-if="weekSummary.km" class="wvs-item"><strong class="mono">{{ weekSummary.doneKm ? fmtKm(weekSummary.doneKm) + ' / ' : '' }}{{ fmtKm(weekSummary.km) }}</strong> km running</span>
          <span v-if="weekSummary.long" class="wvs-item"><strong class="mono">{{ fmtKm(weekSummary.long) }}</strong> km longest</span>
          <span v-if="weekSummary.minutes" class="wvs-item"><strong class="mono">{{ fmtHours(weekSummary.minutes) }}</strong> h training</span>
          <span v-if="weekSummary.gym" class="wvs-item"><strong class="mono">{{ weekSummary.gym }}</strong> gym</span>
          <span v-if="weekSummary.done" class="wvs-item wvs-done"><strong class="mono">{{ weekSummary.done }}</strong> done</span>
          <span v-if="weekFuel" class="wvs-item wvs-fuel"
            :title="`Training costs about ${weekFuel.trainingKcal.toLocaleString()} kcal this week, on top of ${weekFuel.baselineKcal.toLocaleString()} a day`">
            <n-icon :component="FlameOutline" />
            <strong class="mono">{{ Math.round(weekFuel.intakeKcal / 7).toLocaleString() }}</strong> kcal/day
          </span>
          <span v-if="weekSummary.deltaLabel" class="wvs-delta" :class="weekSummary.deltaClass"
            title="Against the week before. A jump of more than about 10% is where injuries come from.">
            {{ weekSummary.deltaLabel }}
          </span>
        </div>

        <div v-if="viewMode === 'week' && weekMuscles.length" class="wv-muscles">
          <span class="wvm-label" title="Working sets this week, against the range that builds muscle alongside endurance training">Sets per muscle</span>
          <span v-for="m in weekMuscles" :key="m.muscle" class="wvm-chip" :class="m.state" :title="m.title">
            {{ m.muscle }} <strong class="mono">{{ m.sets }}</strong>
          </span>
        </div>

        <!-- How the week went. On the current week it is a progress report;
             on a past one it is the verdict, which is when it matters most. -->
        <div v-if="viewMode === 'week' && (weekFuelReview || fuel.blocked.value)" class="wv-review">
          <WeekFuelReview
            :review="weekFuelReview"
            :trend="isCurrentWeek ? null : fuel.trend.value"
            :blocked="fuel.blocked.value"
            :title="isCurrentWeek ? 'This week so far' : 'Week in review'"
          />
        </div>

        <!-- WEEK VIEW: full session details for the week at a glance -->
        <div v-if="viewMode === 'week'" class="week-view">
          <div v-for="day in weekDetailed" :key="day.key" class="wv-day"
            :class="{ 'wv-today': day.isToday, 'wv-dragover': dragOverDate === day.key }"
            @dragover.prevent
            @dragenter.prevent="onDragEnter(day.date)"
            @dragleave="onDragLeave(day.date)"
            @drop="onDrop($event, day.date)">
            <!-- The date gutter carries everything that belongs to the day rather
                 than to a session: its calorie target and the add button. -->
            <div class="wv-date">
              <span class="wv-dow">{{ day.dow }}</span>
              <span class="wv-datenum">{{ day.dayNum }}</span>
              <!-- One slot: the calorie target, swapped for + on hover. Calories
                   lead; the macros are in the tooltip and the planner. -->
              <span class="wv-slot">
                <span v-if="fuelKcal(day.key)" class="wv-fuel mono" :title="fuelTitle(day.key)">
                  {{ fuelKcal(day.key)!.toLocaleString() }}
                </span>
                <button class="wv-add" @click="openAddWorkoutModal(day.date)" aria-label="Add workout"><n-icon :component="AddOutline" /></button>
              </span>
            </div>
            <div class="wv-main">
            <div v-if="!day.workouts.length || day.raceGoals.length" class="wv-dayhead">
              <span v-if="!day.workouts.length && !day.raceGoals.length" class="wv-restday">Nothing planned</span>
              <span v-for="goal in day.raceGoals" :key="goal.id" class="wv-race"><n-icon :component="FlagOutline" /> {{ goal.name }}</span>
            </div>
            <div v-if="day.workouts.length" class="wv-sessions">
              <!-- Draggable here as well as in month view: the page header has
                   always said "drag to move it", and in week view it didn't. -->
              <div v-for="w in day.workouts" :key="w.id" class="wv-card"
                :class="[getWorkoutClass(w), { dragging: draggingWorkoutId === w.id }]"
                :draggable="w.isCompleted !== 1"
                @dragstart="onDragStart($event, w)"
                @dragend="onDragEnd"
                @click="openDetailsModal(w)">
                <span class="wv-badge"><n-icon :component="workoutIcon(w)" /></span>
                <div class="wv-body">
                  <div class="wv-cardtop">
                    <span class="wv-name">{{ w.name }}</span>
                    <n-icon v-if="w.isCompleted === 1" class="wv-done" :component="CheckmarkCircle" />
                  </div>
                  <div v-if="hasStats(w)" class="wv-pills">
                    <span v-if="w.distance" class="wv-pill">{{ w.distance }} km</span>
                    <span v-if="w.duration" class="wv-pill">{{ w.duration }} min</span>
                    <span v-if="sessionPaceFor(w)" class="wv-pill wv-pill-pace"
                      :class="'basis-' + sessionPaceFor(w)!.basis" :title="sessionPaceFor(w)!.explain">
                      {{ sessionPaceFor(w)!.zone }} · {{ sessionPaceFor(w)!.value
                      }}<template v-if="sessionPaceFor(w)!.basis !== 'planned'">/km</template>
                    </span>
                    <span v-if="w.gymType" class="wv-pill">{{ w.gymType }}</span>
                  </div>
                  <div v-if="resultsFor(w).length" class="wv-results">
                    <span v-for="r in resultsFor(w)" :key="r.text" class="wv-result" :class="{ warn: r.warn }">{{ r.text }}</span>
                  </div>
                  <GymExerciseList v-if="getWorkoutType(w) === 'gym'" :workout="w" :history="workouts" />
                  <ul v-if="stepsFor(w).length" class="wv-steps">
                    <li v-for="(step, i) in stepsFor(w)" :key="i" :class="{ key: step.startsWith('Main set') }">{{ step }}</li>
                  </ul>
                </div>
              </div>
            </div>
            </div>
          </div>
        </div>

        <div v-if="viewMode === 'month'" class="calendar-grid days-header" :class="{ 'with-totals': !isNarrow }">
          <div v-for="(day, i) in weekDays" :key="day" class="dh-cell" :class="{ we: i >= 5 }">{{ day }}</div>
          <div v-if="!isNarrow" class="dh-cell dh-week">Week</div>
        </div>
        <div v-if="viewMode === 'month'" class="calendar-grid cal-body" :class="{ 'with-totals': !isNarrow }">
          <template v-for="(day, dayIndex) in days" :key="day.key">
          <div class="day-cell"
               :class="{
                 'not-current-month': !day.isCurrentMonth,
                 'is-today': day.isToday,
                 'we': day.isWeekend,
                 'drag-over': dragOverDate === format(day.date, 'yyyy-MM-dd')
               }"
               @click.stop="openAddWorkoutModal(day.date)"
               @dragover.prevent
               @dragenter.prevent="onDragEnter(day.date)"
               @dragleave="onDragLeave(day.date)"
               @drop="onDrop($event, day.date)">
            <!-- Fixed-height head so every cell's chips start on one baseline.
                 The day's calorie target rides in it rather than costing a chip
                 row — it belongs to the day, not to a session on it. -->
            <div class="day-head">
              <span class="day-number">{{ day.dayOfMonth }}</span>
              <span v-if="fuelKcal(day.key)" class="day-fuel mono" :title="fuelTitle(day.key)">
                {{ fuelKcal(day.key)!.toLocaleString() }}
              </span>
            </div>

            <div class="events">
              <div v-for="goal in day.showRaces" :key="'r' + goal.id" class="chip race" :title="goal.name">
                <n-icon :component="FlagOutline" class="chip-ico" />
                <span class="chip-name">{{ goal.name }}</span>
              </div>

              <div v-for="workout in day.showWorkouts" :key="workout.id"
                   class="chip workout"
                   :class="[getWorkoutClass(workout), {
                     done: workout.isCompleted === 1,
                     dragging: draggingWorkoutId === workout.id,
                   }]"
                   :draggable="workout.isCompleted !== 1"
                   :title="workout.name"
                   @dragstart="onDragStart($event, workout)"
                   @dragend="onDragEnd"
                   @click.stop="openDetailsModal(workout)">
                <n-icon v-if="workout.isCompleted === 1" class="chip-ico done-check" :component="CheckmarkCircle" />
                <n-icon v-else class="chip-ico" :component="workoutIcon(workout)" />
                <span class="chip-name">{{ workout.name }}</span>
                <span v-if="chipMeta(workout)" class="chip-meta">{{ chipMeta(workout) }}</span>
              </div>

              <div v-for="weight in day.showWeights" :key="'w' + weight.id" class="chip weight">
                <n-icon :component="BodyOutline" class="chip-ico" />
                <span class="chip-name">{{ weight.weight }} kg</span>
              </div>

              <button v-if="day.hiddenCount > 0" class="more" @click.stop="openWeekFor(day.date)">
                +{{ day.hiddenCount }} more
              </button>
            </div>
          </div>
          <button v-if="!isNarrow && dayIndex % 7 === 6" class="week-total" title="Open this week"
            @click="openWeekFor(day.date)">
            <template v-for="t in [monthWeekTotals[Math.floor(dayIndex / 7)]]" :key="day.key">
              <span v-if="t.km"><strong class="mono">{{ fmtKm(t.km) }}</strong> km run</span>
              <span v-if="t.long"><strong class="mono">{{ fmtKm(t.long) }}</strong> km long</span>
              <span v-if="t.gym"><strong class="mono">{{ t.gym }}</strong> gym</span>
              <span v-if="t.minutes"><strong class="mono">{{ fmtHours(t.minutes) }}</strong> h</span>
              <span v-if="t.done" class="wt-done">{{ t.done }}/{{ t.sessions }} done</span>
            </template>
          </button>
          </template>
        </div>
      </div>
      
      <!-- Add Workout Modal -->
      <CustomModal v-model:show="showAddWorkoutModal" title="New session">
        <div class="form-container">
          <div v-if="templates.length" class="form-group">
            <label for="workout-template">From template (optional)</label>
            <select id="workout-template" v-model="selectedTemplateId">
              <option :value="null">— None —</option>
              <option v-for="t in templates" :key="t.id" :value="t.id">
                {{ TEMPLATE_KIND_LABELS[t.kind || 'gym'] }} · {{ t.name }}
              </option>
            </select>
            <p v-if="templatePreview" class="template-preview">{{ templatePreview }}</p>
          </div>
          <div class="form-group">
            <label for="workout-name">Name</label>
            <input type="text" id="workout-name" v-model="newWorkout.name" placeholder="e.g. Easy run" />
          </div>
          <div class="form-group">
            <label for="workout-date">Date</label>
            <input type="date" id="workout-date" v-model="newWorkout.date" />
          </div>
          <div class="form-group">
            <label for="workout-type">Type</label>
            <select id="workout-type" v-model="newWorkout.type">
              <option>Running</option>
              <option>Gym</option>
              <option>Bike</option>
              <option>Other</option>
            </select>
          </div>

          <div v-if="newWorkout.type === 'Gym'" class="form-group">
            <label for="workout-split">Split <span class="label-hint">— groups your gym stats, e.g. Push, Pull, Legs</span></label>
            <input id="workout-split" v-model="newWorkout.gymType" list="gym-splits" placeholder="optional" />
          </div>

          <!-- The whole session in one pass — no save-then-edit round trip. -->
          <div class="form-row">
            <div v-if="newWorkoutIsDistance" class="form-group">
              <label for="workout-distance">Distance (km)</label>
              <input type="number" id="workout-distance" v-model="newWorkout.distance" min="0" step="0.5"
                placeholder="optional" />
            </div>
            <div class="form-group">
              <label for="workout-duration">Duration (min)</label>
              <input type="number" id="workout-duration" v-model="newWorkout.duration" min="0"
                placeholder="optional" />
            </div>
          </div>

          <!-- The zone, not a pace. Sessions have always been able to carry one —
               generated plans and CSV imports write it — but nothing in the app
               could set one, so a run you added yourself never showed a pace. -->
          <div v-if="newWorkout.type === 'Running'" class="form-group">
            <label for="workout-zone">Target zone <span class="label-hint">— the pace is worked out from your fitness</span></label>
            <select id="workout-zone" v-model="newWorkout.targetPace">
              <option :value="undefined">— None —</option>
              <option v-for="z in TARGET_ZONES" :key="z.value" :value="z.value">{{ z.label }}</option>
            </select>
            <span v-if="newZoneHint" class="field-hint">{{ newZoneHint }}</span>
          </div>

          <div class="form-group">
            <label for="workout-notes">Notes</label>
            <textarea id="workout-notes" v-model="newWorkout.notes"
              placeholder="Session plan, e.g. 4×1 km at threshold with 90 s jog"></textarea>
          </div>

          <div class="form-group">
            <label for="workout-repeat">Repeat</label>
            <select id="workout-repeat" v-model.number="repeatWeeks">
              <option :value="1">Just this date</option>
              <option v-for="n in [2, 3, 4, 6, 8, 12]" :key="n" :value="n">
                Weekly for {{ n }} weeks
              </option>
            </select>
          </div>

          <button @click="saveNewWorkout" class="action-button primary save-button" :disabled="isActionLoading">
            <span v-if="!isActionLoading">
              {{ repeatWeeks > 1 ? `Save ${repeatWeeks} sessions` : 'Save workout' }}
            </span>
            <span v-else class="ascii-spinner">Saving</span>
          </button>
        </div>
      </CustomModal>

      <datalist id="gym-splits">
        <option v-for="sp in splitSuggestions" :key="sp" :value="sp" />
      </datalist>

      <!-- Clear planned sessions over a range.
           The plan builder has always warned "delete the old plan first if you
           don't want both", and there was no way to do that short of deleting
           sixty sessions one dialog at a time. -->
      <CustomModal v-model:show="showClearPlanned" title="Clear planned sessions">
        <div class="form-container">
          <div class="form-row">
            <div class="form-group">
              <label for="clear-from">From</label>
              <input type="date" id="clear-from" v-model="clearRange.from" />
            </div>
            <div class="form-group">
              <label for="clear-to">To</label>
              <input type="date" id="clear-to" v-model="clearRange.to" />
            </div>
          </div>
          <div class="clear-presets">
            <button v-for="p in clearPresets" :key="p.label" class="preset-chip" @click="applyClearPreset(p)">
              {{ p.label }}
            </button>
          </div>

          <p v-if="clearRangeInvalid" class="clear-summary warn">
            The end date is before the start date.
          </p>
          <p v-else class="clear-summary" :class="{ warn: clearCount > 0 }">
            <template v-if="clearCount">
              This removes <strong>{{ clearCount }}</strong> planned session{{ clearCount === 1 ? '' : 's' }}.
              <template v-if="clearKeptCount">
                {{ clearKeptCount }} logged session{{ clearKeptCount === 1 ? '' : 's' }} in this range
                {{ clearKeptCount === 1 ? 'is' : 'are' }} kept — what you actually did is a record, not a plan.
              </template>
            </template>
            <template v-else>Nothing planned in this range.</template>
          </p>

          <button @click="confirmClearPlanned" class="action-button delete-button save-button"
            :disabled="isActionLoading || !clearCount || clearRangeInvalid">
            <span v-if="!isActionLoading">Remove {{ clearCount }} session{{ clearCount === 1 ? '' : 's' }}</span>
            <span v-else class="ascii-spinner">Removing</span>
          </button>
        </div>
      </CustomModal>

      <!-- Log Weight Modal -->
      <CustomModal v-model:show="showLogWeightModal" title="Log body weight">
        <div class="form-container">
          <div class="form-group">
            <label for="weight-amount">Weight (kg)</label>
            <input type="number" id="weight-amount" v-model="newWeight.weight" step="0.1" min="20" max="300" />
          </div>
          <div class="form-group">
            <label for="weight-date">Date</label>
            <input type="date" id="weight-date" v-model="newWeight.date" />
          </div>
          <!-- Weigh-in and progress photo are the same morning routine, so offer one straight after the other. -->
          <label v-if="photosAvailable" class="photo-option" :class="{ on: addPhotoAfter }">
            <input type="checkbox" v-model="addPhotoAfter" />
            <n-icon :component="CameraOutline" class="photo-option-icon" />
            <span class="photo-option-text">
              <strong>Add a progress photo too</strong>
              <span :class="{ due: photoDueNow }">{{ photoDueText }}</span>
            </span>
          </label>
          <button @click="saveNewWeight" class="action-button primary save-button" :disabled="isActionLoading">
            <span v-if="!isActionLoading">{{ addPhotoAfter && photosAvailable ? 'Save & add photo' : 'Save weight' }}</span>
            <span v-else class="ascii-spinner">Saving</span>
          </button>
        </div>
      </CustomModal>

      <!-- Details/Edit/Complete Workout Modal -->
      <CustomModal v-if="selectedWorkout" v-model:show="showDetailsModal" :title="modalTitle">
        <!-- View Mode -->
        <div v-if="modalMode === 'view'" class="details-view">
          <div class="rn-card" :class="getWorkoutClass(selectedWorkout)">
            <div class="rn-head">
              <span class="rn-badge"><n-icon :component="workoutIcon(selectedWorkout)" /></span>
              <div class="rn-headtext">
                <h2 class="rn-title">{{ selectedWorkout.name }}</h2>
                <span class="rn-sub">{{ workoutTypeLabel(selectedWorkout) }} · {{ formatLongDate(selectedWorkout.date) }}</span>
              </div>
              <span v-if="selectedWorkout.isCompleted" class="rn-done"><n-icon :component="CheckmarkCircle" /></span>
            </div>

            <div v-if="hasStats(selectedWorkout)" class="rn-stats">
              <div v-if="selectedWorkout.distance" class="rn-stat">
                <span class="rn-val"><span class="rn-num">{{ selectedWorkout.distance }}</span><span class="rn-unit">km</span></span>
                <span class="rn-lbl">Distance</span>
              </div>
              <div v-if="selectedWorkout.duration" class="rn-stat">
                <span class="rn-val"><span class="rn-num">{{ selectedWorkout.duration }}</span><span class="rn-unit">min</span></span>
                <span class="rn-lbl">Duration</span>
              </div>
              <div v-if="sessionPaceFor(selectedWorkout)" class="rn-stat rn-stat-pace"
                :class="'basis-' + sessionPaceFor(selectedWorkout)!.basis"
                :title="sessionPaceFor(selectedWorkout)!.explain">
                <span class="rn-val">
                  <span class="rn-num">{{ sessionPaceFor(selectedWorkout)!.value }}</span>
                  <span v-if="sessionPaceFor(selectedWorkout)!.basis !== 'planned'" class="rn-unit">/km</span>
                </span>
                <span class="rn-lbl">{{ sessionPaceFor(selectedWorkout)!.zone }}</span>
              </div>
              <div v-if="selectedWorkout.gymType" class="rn-stat">
                <span class="rn-val"><span class="rn-num rn-num-sm">{{ selectedWorkout.gymType }}</span></span>
                <span class="rn-lbl">Split</span>
              </div>
            </div>

            <GymExerciseList v-if="getWorkoutType(selectedWorkout) === 'gym'" class="rn-gym" :workout="selectedWorkout" :history="workouts" />

            <div v-if="stepsFor(selectedWorkout).length" class="rn-plan">
              <span class="rn-plan-h">Session plan</span>
              <ul class="rn-steps">
                <li v-for="(step, i) in stepsFor(selectedWorkout)" :key="i">{{ step }}</li>
              </ul>
            </div>
          </div>

          <div v-if="selectedWorkout.isCompleted" class="detail-completed">
            <span class="status-pill"><n-icon :component="CheckmarkCircle" /> Completed</span>
            <dl class="detail-list">
              <div v-if="selectedWorkout.actualDuration"><dt>Duration</dt><dd>{{ selectedWorkout.actualDuration }} min</dd></div>
              <div v-if="selectedWorkout.totalWeightLifted"><dt>Total load</dt><dd>{{ selectedWorkout.totalWeightLifted.toLocaleString() }} kg</dd></div>
              <div v-if="selectedWorkout.rpe"><dt>How hard it felt</dt><dd>{{ selectedWorkout.rpe }}/10 · {{ RPE_WORDS[selectedWorkout.rpe] }}</dd></div>
            </dl>
          </div>

          <div class="modal-actions">
            <button @click="handleDeleteWorkout" class="action-button delete-button" :disabled="isActionLoading">
              <span v-if="!isActionLoading"><n-icon :component="TrashOutline" /> Delete</span>
              <span v-else class="ascii-spinner">Deleting</span>
            </button>
            <button @click="modalMode = 'edit'" class="action-button">
              <n-icon :component="CreateOutline" /> Edit
            </button>
            <button v-if="!selectedWorkout.isCompleted" @click="startCompletion" class="action-button primary save-button">
              <n-icon :component="CheckmarkOutline" /> Log as done
            </button>
            <button v-if="selectedWorkout.isCompleted && getWorkoutType(selectedWorkout) === 'gym'" @click="startCompletion" class="action-button">
              <n-icon :component="BarbellOutline" /> Log sets
            </button>
            <button v-if="selectedWorkout.isCompleted" @click="goToDetails" class="action-button primary save-button">
              <n-icon :component="MapOutline" /> View full details
            </button>
          </div>
        </div>

        <!-- Edit Mode -->
        <div v-else-if="modalMode === 'edit'" class="form-container">
          <div class="form-group">
            <label>Name</label>
            <input type="text" v-model="selectedWorkout.name" />
          </div>
          <div class="form-group">
            <label>Date</label>
            <input type="date" v-model="selectedWorkout.date" />
          </div>
          <div class="form-group">
            <label>Type</label>
            <select v-model="selectedWorkout.type">
              <option>Running</option>
              <option>Gym</option>
              <option>Bike</option>
              <!-- Only for old entries: a rest day is now just an empty day. -->
              <option v-if="selectedWorkout.type === 'Rest'">Rest</option>
              <option>Other</option>
            </select>
          </div>
          <div v-if="selectedWorkout.type === 'Gym'" class="form-group">
            <label>Split <span class="label-hint">— groups your gym stats</span></label>
            <input v-model="selectedWorkout.gymType" list="gym-splits" placeholder="e.g. Push" />
          </div>
          <div v-if="selectedWorkout.type === 'Running'" class="form-group">
            <label>Target zone</label>
            <!-- A session carrying a written-out prescription from an old import
                 keeps it: the picker would have to throw the text away to show a
                 zone, so it offers a plain input instead. -->
            <input v-if="editTargetIsFreeform" v-model="selectedWorkout.targetPace" />
            <select v-else v-model="selectedWorkout.targetPace">
              <option :value="undefined">— None —</option>
              <option v-for="z in TARGET_ZONES" :key="z.value" :value="z.value">{{ z.label }}</option>
            </select>
            <span v-if="editZoneHint" class="field-hint">{{ editZoneHint }}</span>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label>{{ selectedWorkout.isCompleted ? 'Planned duration (min)' : 'Duration (min)' }}</label>
              <input type="number" v-model="selectedWorkout.duration" min="0" />
            </div>
            <div v-if="selectedWorkout.type === 'Running' || selectedWorkout.type === 'Bike'" class="form-group">
              <label>{{ selectedWorkout.isCompleted ? 'Distance done (km)' : 'Distance (km)' }}</label>
              <input type="number" v-model="selectedWorkout.distance" min="0" step="0.1" />
            </div>
          </div>
          <template v-if="selectedWorkout.isCompleted">
            <div class="form-row">
              <div class="form-group">
                <label>Actual duration (min)</label>
                <input type="number" v-model="selectedWorkout.actualDuration" min="0" />
              </div>
              <div class="form-group">
                <label>How hard it felt</label>
                <select v-model.number="selectedWorkout.rpe">
                  <option :value="undefined">—</option>
                  <option v-for="n in 10" :key="n" :value="n">{{ n }} · {{ RPE_WORDS[n] }}</option>
                </select>
              </div>
            </div>
            <div v-if="selectedWorkout.type === 'Gym'" class="form-group">
              <label>Total load (kg)</label>
              <input type="number" v-model="selectedWorkout.totalWeightLifted" min="0" />
            </div>
          </template>
          <div class="form-group">
            <label>Notes</label>
            <textarea v-model="selectedWorkout.notes"></textarea>
          </div>

          <div class="modal-actions">
            <button @click="modalMode = 'view'" class="action-button">Cancel</button>
            <button @click="handleUpdateWorkout" class="action-button primary save-button" :disabled="isActionLoading">
              <span v-if="!isActionLoading">Save changes</span>
              <span v-else class="ascii-spinner">Saving</span>
            </button>
          </div>
        </div>

        <!-- Complete Mode -->
        <div v-else-if="modalMode === 'complete'" class="form-container">
          <!-- Running / bike: a recording is the most accurate source -->
          <template v-if="getWorkoutType(selectedWorkout) === 'running' || getWorkoutType(selectedWorkout) === 'bike'">
            <div class="form-group">
              <label for="strava-activity">Recording <span class="label-hint">— from your watch, if you imported one</span></label>
              <select id="strava-activity" v-model="completionData.stravaActivityId" :disabled="isStravaLoading">
                <option :value="undefined">{{ isStravaLoading ? 'Loading recordings…' : 'No recording — enter it by hand' }}</option>
                <option v-for="activity in stravaActivityOptions" :key="activity.value" :value="activity.value">
                  {{ activity.label }}
                </option>
              </select>
              <span v-if="!isStravaLoading && stravaActivityOptions.length === 0" class="field-hint">
                No recordings imported yet. Import a file below, or fill in the distance by hand.
              </span>
            </div>

            <div class="fit-import-row">
              <button class="action-button" :disabled="isFitImporting" @click="fitInput?.click()">
                <span v-if="!isFitImporting">Import a watch file…</span>
                <span v-else class="ascii-spinner">Importing</span>
              </button>
              <span class="fit-import-hint">.fit, .gpx or .tcx — it's linked to this session automatically</span>
              <input ref="fitInput" type="file" accept=".fit,.gpx,.tcx,.gz,application/gzip" style="display: none"
                @change="onCompletionFitPicked" />
            </div>

            <div v-if="stravaPreview" class="strava-preview">
              <span class="sp-item"><span class="sp-num">{{ stravaPreview.distance }}</span> km</span>
              <span class="sp-item"><span class="sp-num">{{ stravaPreview.duration }}</span> min</span>
              <span class="sp-note">taken from the recording</span>
            </div>

            <div v-if="!completionData.stravaActivityId" class="form-row">
              <div class="form-group">
                <label>Distance (km)</label>
                <input type="number" v-model="completionData.distance" min="0" step="0.1" />
              </div>
              <div class="form-group">
                <label>Duration (min)</label>
                <input type="number" v-model="completionData.actualDuration" min="0" />
              </div>
            </div>
          </template>

          <!-- Gym: each exercise, set by set -->
          <template v-else-if="getWorkoutType(selectedWorkout) === 'gym'">
            <GymLogger v-model="gymLog" :workout="selectedWorkout" :history="workouts" />
            <div class="form-row">
              <div class="form-group">
                <label>Total load (kg)</label>
                <input v-if="loggedLoad" type="number" :value="loggedLoad" readonly />
                <input v-else type="number" v-model="completionData.totalWeightLifted" min="0" step="any" inputmode="decimal" />
              </div>
              <div class="form-group">
                <label>Duration (min)</label>
                <input type="number" v-model="completionData.actualDuration" min="0" />
              </div>
            </div>
            <p class="field-hint block">
              Fill in the sets above and the total adds itself up. Or leave them empty and type the total.
            </p>
          </template>

          <template v-else-if="getWorkoutType(selectedWorkout) !== 'rest'">
            <div class="form-group">
              <label>Duration (min)</label>
              <input type="number" v-model="completionData.actualDuration" min="0" />
            </div>
          </template>

          <div v-if="getWorkoutType(selectedWorkout) !== 'rest'" class="form-group">
            <label>How hard did it feel?</label>
            <div class="rpe-scale" role="radiogroup" aria-label="How hard did it feel, 1 to 10">
              <button
                v-for="n in 10" :key="n" type="button" class="rpe-dot"
                :class="{ on: completionData.rpe === n }"
                :aria-checked="completionData.rpe === n" role="radio"
                :title="RPE_WORDS[n]"
                @click="completionData.rpe = completionData.rpe === n ? undefined : n"
              >{{ n }}</button>
            </div>
            <span class="field-hint">{{ completionData.rpe ? RPE_WORDS[completionData.rpe] : 'Optional · 1 is very easy, 10 is all-out' }}</span>
          </div>

          <div class="form-group">
            <label>Notes</label>
            <textarea v-model="completionData.notes" placeholder="How did it go?"></textarea>
          </div>

          <div class="modal-actions">
            <button @click="modalMode = 'view'" class="action-button">Cancel</button>
            <button @click="handleSaveCompletion" class="action-button primary save-button" :disabled="isActionLoading">
              <span v-if="!isActionLoading">Save as done</span>
              <span v-else class="ascii-spinner">Saving</span>
            </button>
          </div>
        </div>
      </CustomModal>

      <!-- Activity file import (FIT/GPX/TCX) -->
      <BuildPlanModal
        v-model:show="showBuildPlan"
        :races="raceGoals"
        :existing="workouts"
        :recent-weekly-km="recentWeeklyKm"
        :gym-days="usualGymDays"
        :templates="templates"
        @created="loadWorkouts"
        @fuel="fuelPlanFor"
      />

      <FuelPlanModal
        v-model:show="showFuelPlan"
        :sessions="fuelSessions"
        :source-label="fuelSource"
        :current-weight-kg="fuel.currentWeightKg.value"
        :end-date="fuel.goalDate.value"
      />

      <PhotoEditor
        v-model:show="showPhotoAfterWeight"
        :photo="null"
        :photos="photos"
        :weights="dailyWeights"
        :default-pose="usualPose"
        :initial-date="photoAfterWeight.date"
        :initial-weight="photoAfterWeight.weight"
      />

      <ImportActivitiesModal v-model:show="showActivityImport" @imported="onActivitiesImported" />

      <!-- Import Editor Modal -->
      <ImportEditor
        v-model:show="showImportEditor"
        :initial-data="[]"
        initial-delimiter=","
        :raw-file-content="importRawContent"
        import-type="workout"
        csv-model-description="name, date (YYYY-MM-DD), type, gymType (split, e.g. Push), duration (min), distance (km), isCompleted (0/1), actualDuration (min), rpe (1–10), totalWeightLifted (kg), caloriesBurned, targetPace, notes"
        @confirm="onImportConfirm"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onActivated, onUnmounted, nextTick, defineAsyncComponent } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useMessage, NIcon } from 'naive-ui';
import {
  AddOutline, BodyOutline, CloudUploadOutline, CopyOutline, ChevronBackOutline, ChevronForwardOutline,
  FlagOutline, CheckmarkCircle, TrashOutline, CreateOutline, CheckmarkOutline, MapOutline,
  WatchOutline, WalkOutline, BarbellOutline, BicycleOutline, BedOutline, FitnessOutline,
  TrendingUpOutline, CameraOutline, FlameOutline, ChevronDownOutline,
} from '@vicons/ionicons5';
import { db, LOG_SAVED_AS_NOTES } from '@/db';
import GymExerciseList from '@/components/gym/GymExerciseList.vue';
import GymLogger from '@/components/gym/GymLogger.vue';
import { useGymTemplates } from '@/gymTemplates';
import { cleanLog, parseExercises, totalLoad, weeklySets, WEEKLY_SET_TARGETS, type Muscle } from '@/utils/gym';
import { runCheck } from '@/utils/runHabits';
import { isOwner } from '@/owner';

const router = useRouter();
const route = useRoute();
import { 
  format, 
  startOfMonth, 
  endOfMonth, 
  eachDayOfInterval, 
  startOfWeek,
  endOfWeek,
  getDate,
  addMonths,
  subMonths,
  addWeeks,
  subWeeks,
  getDay,
  parseISO
} from 'date-fns';
import { enUS } from 'date-fns/locale';
import type { Workout, AddWorkoutPayload, DailyWeight, CompleteWorkoutFormValues, RaceGoal, Activity, WorkoutTemplate, SessionExercise } from '../types';
import { buildWorkoutFromTemplate } from '@/utils/templateSession';
import { templatesFromWorkoutRows } from '@/utils/templateDerive';
import CustomModal from '../components/CustomModal.vue';
import ImportEditor from '../components/ImportEditor.vue';
const ImportActivitiesModal = defineAsyncComponent(() => import('../components/ImportActivitiesModal.vue'));
import BuildPlanModal from '../components/BuildPlanModal.vue';
import FuelPlanModal from '../components/FuelPlanModal.vue';
import WeekFuelReview from '../components/WeekFuelReview.vue';
import type { EnergySession } from '@/utils/energy';
import { useFuelPlan } from '@/fuel';
import PhotoEditor from '../components/PhotoEditor.vue';
import { loadPhotos, photos, photosError } from '@/photos';
import { dueLabel, framesFor, nextPhotoDue, POSES, type Pose } from '@/utils/progressPhotos';
import { activityApi } from '../activities';
import { targetForDate, hydrateSettings, easyHrCap } from '@/settings';
import { currentVdot, hydrateFitness, refreshFitness, setActivities, setWorkouts } from '@/fitness';
import { sessionPace, type SessionPace } from '@/utils/paceAdvice';
import { TARGET_ZONES, isFreeformTarget, zoneOptionFor } from '@/utils/targetZones';
import { canonicalWorkoutType, noteSteps, type SportType } from '@/utils/workouts';
import { buildActivityIndex, effectiveDistanceKm, effectiveWorkoutType, recordedEnergy, recordedHills, toActivityId } from '@/utils/workoutSport';
import { gradeAdjustedPace } from '@/utils/analysis';
import { fmtPace } from '@/utils/vdot';

const isActionLoading = ref(false);
const message = useMessage();

// == DRAG AND DROP LOGIC START ==
const draggingWorkoutId = ref<number | null>(null);
const dragOverDate = ref<string | null>(null);

function onDragStart(event: DragEvent, workout: Workout) {
  if (workout.isCompleted === 1) {
    event.preventDefault();
    return;
  }
  if (event.dataTransfer) {
    event.dataTransfer.setData('workoutId', String(workout.id));
    event.dataTransfer.effectAllowed = 'move';
    draggingWorkoutId.value = workout.id;
  }
}

function onDragEnd() {
  draggingWorkoutId.value = null;
  dragOverDate.value = null;
}

function onDragEnter(date: Date) {
  dragOverDate.value = format(date, 'yyyy-MM-dd');
}

function onDragLeave(date: Date) {
  const dateStr = format(date, 'yyyy-MM-dd');
  if (dragOverDate.value === dateStr) {
    dragOverDate.value = null;
  }
}

async function onDrop(event: DragEvent, date: Date) {
  const workoutId = event.dataTransfer?.getData('workoutId');
  dragOverDate.value = null;
  draggingWorkoutId.value = null;

  if (!workoutId) return;

  const workout = workouts.value.find(w => String(w.id) === workoutId);
  if (workout && workout.isCompleted !== 1) {
    const originalDate = workout.date;
    const newDate = format(date, 'yyyy-MM-dd');
    
    if (originalDate === newDate) return;

    isActionLoading.value = true;
    try {
      await db.updateWorkout({ ...workout, date: newDate });
      await loadWorkouts();
      message.success(`Moved to ${format(date, 'EEE d MMM')}`);
    } catch (e) {
      console.error(e);
      message.error("Couldn't move that session. Check your connection and try again.");
    } finally {
      isActionLoading.value = false;
    }
  }
}
// == DRAG AND DROP LOGIC END ==

// == IMPORT LOGIC START ==
const showImportEditor = ref(false);
const showBuildPlan = ref(false);

/**
 * Average weekly running distance over the last eight weeks, ignoring weeks
 * with nothing in them — a fortnight off shouldn't tell the plan builder the
 * athlete only runs 10 km a week.
 */
const recentWeeklyKm = computed(() => {
  const since = format(subWeeks(new Date(), 8), 'yyyy-MM-dd');
  const byWeek = new Map<string, number>();
  for (const w of workouts.value) {
    if (w.isCompleted !== 1 || w.date < since || !w.distance) continue;
    if (getWorkoutType(w) !== 'running') continue;
    const key = format(startOfWeek(parseISO(w.date), { weekStartsOn: 1 }), 'yyyy-MM-dd');
    byWeek.set(key, (byWeek.get(key) || 0) + w.distance);
  }
  const weeks = [...byWeek.values()].filter(km => km > 0);
  return weeks.length ? weeks.reduce((a, b) => a + b, 0) / weeks.length : 0;
});

/** Weekdays with a gym session on them more often than not, over the last eight weeks. */
const usualGymDays = computed(() => {
  const since = format(subWeeks(new Date(), 8), 'yyyy-MM-dd');
  const counts = new Array(7).fill(0);
  for (const w of workouts.value) {
    if (w.date < since || getWorkoutType(w) !== 'gym') continue;
    counts[getDay(parseISO(w.date))]++;
  }
  const busiest = Math.max(...counts);
  if (busiest < 2) return [];
  return counts.flatMap((n, day) => (n >= busiest * 0.6 ? [day] : []));
});
// == FUEL PLAN ==
/**
 * The energy planner reads whatever is on the calendar, so it normally needs no
 * input at all. The exception is a plan you have just generated and not yet
 * saved: those sessions exist only inside the builder, and being told "there's
 * nothing scheduled" right after previewing sixteen weeks of training would be
 * absurd — so the builder can hand them straight over.
 */
const showFuelPlan = ref(false);
const previewedFuelSessions = ref<EnergySession[] | null>(null);

/**
 * Everything from this week's Monday on, in the shape the planner prices. Taken
 * from the calendar's own fuel plan, so a recorded run is priced the same way
 * in the dialog as on the calendar cell. (`fuel` is declared further down; that's
 * fine, since a computed doesn't run until the template first reads it.)
 */
const scheduledEnergySessions = computed<EnergySession[]>(() => {
  const from = format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd');
  return fuel.sessions.value.filter(s => s.date >= from);
});

const fuelSessions = computed(() => previewedFuelSessions.value ?? scheduledEnergySessions.value);
const fuelSource = computed(() =>
  previewedFuelSessions.value ? 'the plan you just built' : 'your schedule');

function openFuelPlan() {
  previewedFuelSessions.value = null;
  showFuelPlan.value = true;
}

function fuelPlanFor(sessions: EnergySession[]) {
  previewedFuelSessions.value = sessions;
  showBuildPlan.value = false;
  showFuelPlan.value = true;
}

const showActivityImport = ref(false);
const importRawContent = ref('');

function handleImportSys() {
  importRawContent.value = '';
  showImportEditor.value = true;
}

// Coercion helpers keep the imported rows aligned with the DB workout model.
const toNum = (v: any): number | undefined => {
  if (v === undefined || v === null || String(v).trim() === '') return undefined;
  const n = Number(v);
  return isNaN(n) ? undefined : n;
};
const toStr = (v: any): string | undefined =>
  v === undefined || v === null || String(v).trim() === '' ? undefined : String(v).trim();

/** Match key for update mode: same day + same name (case-insensitive). */
const workoutKey = (date: string, name: string) =>
  `${String(date).trim()}\u0000${String(name).trim().toLowerCase()}`;

async function onImportConfirm(data: any[], opts: { asTemplates?: boolean; mode?: 'add' | 'update' } = {}) {
  isActionLoading.value = true;
  try {
    const mode = opts.mode ?? 'add';

    // Update mode matches rows to existing workouts so a re-import edits the
    // schedule in place instead of duplicating it.
    const existingByKey = new Map<string, Workout>();
    if (mode === 'update') {
      for (const w of await db.getWorkouts()) existingByKey.set(workoutKey(w.date, w.name), w);
    }

    let added = 0, updated = 0, skipped = 0;
    for (const row of data) {
      if (!row.name || !row.date) { skipped++; continue; }
      // A rest day is an empty day; an entry for it would read as a session.
      if (/^rest( day)?$/i.test(String(row.type ?? '').trim())) { skipped++; continue; }
      const name = String(row.name).trim();
      const date = String(row.date).trim();

      const match = mode === 'update' ? existingByKey.get(workoutKey(date, name)) : undefined;
      if (match) {
        // Overwrite the plan only; keep completion + logged results untouched.
        // For a workout you've already done, `distance` holds what you actually
        // ran, so don't let the CSV's planned distance clobber it.
        const done = match.isCompleted === 1;
        await db.updateWorkout({
          ...match,
          name,
          date,
          type: toStr(row.type) || match.type || 'Other',
          duration: done ? match.duration : toNum(row.duration),
          distance: done ? match.distance : toNum(row.distance),
          targetPace: toStr(row.targetPace),
          gymType: toStr(row.gymType),
          notes: toStr(row.notes) || '',
          caloriesBurned: toNum(row.caloriesBurned) ?? match.caloriesBurned,
        });
        updated++;
        continue;
      }

      await db.addWorkout({
        name,
        date,
        type: toStr(row.type) || 'Other',
        duration: toNum(row.duration),
        distance: toNum(row.distance),
        actualDuration: toNum(row.actualDuration),
        rpe: toNum(row.rpe),
        totalWeightLifted: toNum(row.totalWeightLifted),
        caloriesBurned: toNum(row.caloriesBurned),
        targetPace: toStr(row.targetPace),
        gymType: toStr(row.gymType),
        notes: toStr(row.notes) || '',
        isCompleted: toNum(row.isCompleted) === 1 ? 1 : 0,
        isDeleted: 0,
      } as any);
      added++;
    }

    // Optionally distil the distinct sessions into reusable templates.
    let templateCount = 0;
    if (opts.asTemplates) {
      const toCreate = templatesFromWorkoutRows(data, templates.value);
      for (const t of toCreate) {
        try { await db.addWorkoutTemplate(t); templateCount++; }
        catch (e) { console.error('Template create failed for', t.name, e); }
      }
      if (templateCount) templates.value = await db.getWorkoutTemplates();
    }

    const parts = [
      added ? `${added} added` : '',
      updated ? `${updated} updated` : '',
      skipped ? `${skipped} skipped` : '',
      templateCount ? `${templateCount} new template${templateCount === 1 ? '' : 's'}` : '',
    ].filter(Boolean);
    message.success(`Import done — ${parts.join(', ') || 'nothing to do'}`);
    await loadWorkouts();
  } catch (error) {
    console.error('Import confirmation error:', error);
    message.error('Some rows failed to import — check the data and try again.');
  } finally {
    isActionLoading.value = false;
    showImportEditor.value = false;
  }
}
// == IMPORT LOGIC END ==

// == DETAILS/EDIT/COMPLETE MODAL LOGIC START ==
const showDetailsModal = ref(false);
const selectedWorkout = ref<Workout | null>(null);
const modalMode = ref<'view' | 'edit' | 'complete'>('view');
const completionData = ref<Partial<CompleteWorkoutFormValues>>({});
const gymLog = ref<SessionExercise[]>([]);
const loggedLoad = computed(() => totalLoad(cleanLog(gymLog.value)));
const stravaActivityOptions = ref<{ label: string; value: number; }[]>([]);
const stravaActivities = ref<Activity[]>([]);

const selectedStravaActivity = computed(() => {
  const id = toActivityId(completionData.value.stravaActivityId);
  return id === null ? null : stravaActivities.value.find(a => toActivityId(a.id) === id) || null;
});
const stravaPreview = computed(() => {
  const a = selectedStravaActivity.value;
  if (!a) return null;
  return {
    distance: a.distance ? (a.distance / 1000).toFixed(2) : '0.00',
    duration: a.moving_time ? Math.round(a.moving_time / 60) : 0,
  };
});

const modalTitle = computed(() => {
  if (modalMode.value === 'edit') return 'Edit session';
  if (modalMode.value === 'complete') return 'Log session';
  return 'Session';
});

const isStravaLoading = ref(false);

async function loadStravaActivities() {
    if (isStravaLoading.value) return;
    isStravaLoading.value = true;
    try {
        // Imported FIT/GPX activities merged with Strava (when still connected)
        const activities = await activityApi.getAllActivities();

        if (activities && Array.isArray(activities)) {
            stravaActivities.value = activities;
            setActivities(activities); // a newly imported file can change VDOT
            const workoutType = selectedWorkout.value ? getWorkoutType(selectedWorkout.value) : null;
            const filtered = activities.filter((act: any) => {
                const st = (act.sport_type || act.type || '').toLowerCase();
                if (workoutType === 'running') return st === 'run';
                if (workoutType === 'bike') return st === 'ride' || st === 'virtualride' || st === 'ebikeride';
                return true;
            });
            // Closest to the session's date first, so the right recording is at the top.
            const target = selectedWorkout.value ? parseISO(selectedWorkout.value.date).getTime() : Date.now();
            const when = (act: any) => new Date(act.start_date_local || act.start_date || 0).getTime();
            filtered.sort((a: any, b: any) => Math.abs(when(a) - target) - Math.abs(when(b) - target));
            stravaActivityOptions.value = filtered.map((act: any) => {
                let dateStr = 'unknown date';
                try {
                    if (act.start_date_local) {
                        dateStr = format(parseISO(act.start_date_local), 'EEE d MMM yyyy');
                    }
                } catch (e) {
                    console.error('Date parsing error:', e);
                }
                const distKm = act.distance ? (act.distance / 1000).toFixed(2) : '0.00';
                return {
                    label: `${act.name || 'Unnamed activity'} · ${dateStr} · ${distKm} km`,
                    value: toActivityId(act.id) as number,
                };
            });
        } else {
            stravaActivityOptions.value = [];
        }
    } catch (error) {
        console.error('Dashboard: Failed to load Strava activities:', error);
        stravaActivityOptions.value = [];
    } finally {
        isStravaLoading.value = false;
    }
}

// Import a FIT/GPX/TCX file from inside the completion dialog and link it
// straight to the workout being completed.
const fitInput = ref<HTMLInputElement | null>(null);
const isFitImporting = ref(false);

async function onCompletionFitPicked(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (fitInput.value) fitInput.value.value = '';
  if (!file) return;
  isFitImporting.value = true;
  try {
    const { parseActivityFile } = await import('@/import/parseActivityFile');
    const activity = await parseActivityFile(file);
    const res = await db.addImportedActivity(activity);
    await loadStravaActivities();

    let linkId = res.duplicate ? null : toActivityId(res.id);
    if (res.duplicate) {
      // Already imported earlier: find the existing copy and link that one.
      const t = new Date(activity.start_date).getTime();
      const match = stravaActivities.value.find((a: any) => {
        const ta = new Date(a.start_date || a.start_date_local).getTime();
        return Math.abs(ta - t) < 120000 && Math.abs((a.distance || 0) - activity.distance) < 200;
      });
      linkId = toActivityId(match?.id);
    }

    if (linkId !== null) {
      completionData.value.stravaActivityId = linkId;
      message.success(res.duplicate
        ? 'Activity was already imported — linked the existing one.'
        : 'Activity imported and linked to this workout.');
    } else {
      message.warning('File imported, but it could not be matched automatically — pick it from the list.');
    }
  } catch (err: any) {
    const msg = String(err?.message || err);
    if (msg.startsWith('MISSING_TABLE')) {
      message.error(isOwner.value
        ? 'Database table missing — run supabase_imported_activities.sql in the Supabase SQL editor once.'
        : "Activity storage isn't set up on this account yet — let the app owner know.",
        { duration: 10000 });
    } else {
      message.error('Import failed: ' + msg);
    }
  } finally {
    isFitImporting.value = false;
  }
}

/**
 * Open the completion form with a same-day recording already picked, so logging
 * a run you've imported is one click rather than a hunt through a long list.
 */
function startCompletion() {
  const w = selectedWorkout.value;
  if (w && !completionData.value.stravaActivityId) {
    const sameDay = stravaActivities.value.find((a: any) =>
      String(a.start_date_local || '').slice(0, 10) === w.date &&
      stravaActivityOptions.value.some(o => o.value === toActivityId(a.id)));
    const id = toActivityId(sameDay?.id);
    if (id !== null) completionData.value.stravaActivityId = id;
  }
  modalMode.value = 'complete';
}

const RPE_WORDS: Record<number, string> = {
  1: 'Very easy', 2: 'Easy', 3: 'Comfortable', 4: 'Steady', 5: 'Moderate',
  6: 'Somewhat hard', 7: 'Hard', 8: 'Very hard', 9: 'Near max', 10: 'All-out',
};

function goToDetails() {
  if (!selectedWorkout.value?.id) return;
  const id = selectedWorkout.value.id;
  showDetailsModal.value = false;
  router.push(`/workout/${id}`);
}

function openDetailsModal(workout: Workout) {
  // Canonical casing, so the edit form's Type select can actually match it.
  // Rows written before this — by a template, or a CSV with its own spelling —
  // otherwise opened on the wrong option and were changed by saving.
  selectedWorkout.value = { ...workout, type: canonicalWorkoutType(workout) };
  modalMode.value = 'view';
  gymLog.value = JSON.parse(JSON.stringify(workout.exercises ?? []));
  editTargetIsFreeform.value = isFreeformTarget(workout.targetPace);
  completionData.value = {
    notes: workout.notes || '',
    totalWeightLifted: workout.totalWeightLifted || undefined,
    distance: workout.distance || undefined,
    actualDuration: workout.actualDuration || workout.duration || undefined,
    rpe: workout.rpe || undefined,
    stravaActivityId: undefined,
  };

  const type = getWorkoutType(workout);
  if (type === 'running' || type === 'bike') {
    loadStravaActivities();
  }

  showDetailsModal.value = true;
}

async function handleUpdateWorkout() {
  if (!selectedWorkout.value) return;
  isActionLoading.value = true;
  try {
    const w = selectedWorkout.value;
    await db.updateWorkout({
      ...w,
      duration: cleanNum(w.duration),
      distance: cleanNum(w.distance),
      actualDuration: cleanNum(w.actualDuration),
      rpe: cleanNum(w.rpe),
      totalWeightLifted: cleanNum(w.totalWeightLifted),
      gymType: w.type === 'Gym' ? (w.gymType?.trim() || undefined) : w.gymType,
    });
    showDetailsModal.value = false;
    await loadWorkouts();
    message.success('Changes saved.');
  } catch (e) {
    console.error('Update failed', e);
    message.error("Couldn't save your changes. Check your connection and try again.");
  } finally {
    isActionLoading.value = false;
  }
}

async function handleDeleteWorkout() {
  if (!selectedWorkout.value || selectedWorkout.value.id === undefined) return;
  if (confirm(`Delete "${selectedWorkout.value.name}"? This can't be undone.`)) {
    isActionLoading.value = true;
    try {
      await db.deleteWorkout(selectedWorkout.value.id);
      showDetailsModal.value = false;
      await loadWorkouts();
      message.success('Session deleted.');
    } catch (e) {
      console.error('Delete failed', e);
      message.error("Couldn't delete that session. Check your connection and try again.");
    } finally {
      isActionLoading.value = false;
    }
  }
}

async function handleSaveCompletion() {
  if (!selectedWorkout.value || selectedWorkout.value.id === undefined) return;
  isActionLoading.value = true;
  try {
    const c = completionData.value;
    const payload: any = {
      id: selectedWorkout.value.id,
      isCompleted: 1,
      notes: c.notes ?? '',
      stravaActivityId: c.stravaActivityId,
      distance: cleanNum(c.distance),
      actualDuration: cleanNum(c.actualDuration),
      rpe: cleanNum(c.rpe),
      totalWeightLifted: cleanNum(c.totalWeightLifted),
    };
    if (getWorkoutType(selectedWorkout.value) === 'gym') {
      const done = cleanLog(gymLog.value);
      // An empty list is only written to clear sets saved earlier.
      if (done.length || selectedWorkout.value.exercises?.length) {
        payload.exercises = done;
        if (totalLoad(done)) payload.totalWeightLifted = totalLoad(done);
      }
    }
    // Never overwrite a field the form didn't show with an empty value.
    for (const k of Object.keys(payload)) if (payload[k] === undefined) delete payload[k];

    // For a linked run or ride the recording is the source of truth: pull the
    // actual distance (km) and moving time (min) straight off it.
    //
    // The id is written as a number. It used to be stringified here, into a
    // column the rest of the app types as a number — harmless only because
    // every reader coerced on the way back out, which is exactly the kind of
    // agreement that stops holding the moment one of them forgets.
    const linkedId = toActivityId(payload.stravaActivityId);
    if (linkedId !== null) {
      payload.stravaActivityId = linkedId;
      const act = selectedStravaActivity.value;
      if (act) {
        if (act.distance) payload.distance = Math.round((act.distance / 1000) * 100) / 100;
        if (act.moving_time) payload.actualDuration = Math.round(act.moving_time / 60);
      }
    } else {
      // Nothing picked: don't write a half-set link.
      delete payload.stravaActivityId;
    }

    if (await db.completeWorkout(payload) === LOG_SAVED_AS_NOTES) {
      message.warning(isOwner.value
        ? 'Saved your sets as notes. Run supabase_gym_log.sql in the Supabase SQL editor to track them per exercise.'
        : "Saved your sets as notes. Per-exercise tracking isn't set up on this account yet.", { duration: 10000 });
    }
    showDetailsModal.value = false;
    await loadWorkouts();
    message.success('Logged. Nice work.');
  } catch (e) {
    console.error('Completion failed', e);
    message.error("Couldn't save that. Check your connection and try again.");
  } finally {
    isActionLoading.value = false;
  }
}
// == DETAILS/EDIT/COMPLETE MODAL LOGIC END ==


// == ADD/LOG MODAL LOGIC START ==
const showAddWorkoutModal = ref(false);
const showLogWeightModal = ref(false);

/**
 * The whole session, captured in one pass.
 *
 * This form used to take only name/date/type, so planning a 12 km easy run meant
 * saving, reopening the session and editing it to add the distance. Everything
 * the edit dialog offers is here now.
 */
const newWorkout = ref<AddWorkoutPayload>({
  name: '',
  date: format(new Date(), 'yyyy-MM-dd'),
  type: 'Running',
  duration: undefined,
  distance: undefined,
  notes: '',
});

/** Repeat the session on the same weekday for this many consecutive weeks. */
const repeatWeeks = ref(1);

const newWorkoutIsDistance = computed(() =>
  newWorkout.value.type === 'Running' || newWorkout.value.type === 'Bike');

const newZoneHint = computed(() => zoneOptionFor(newWorkout.value.targetPace)?.hint ?? null);
const editZoneHint = computed(() => zoneOptionFor(selectedWorkout.value?.targetPace)?.hint ?? null);
/** Frozen at open, so typing into the free-text box can't swap the field under you. */
const editTargetIsFreeform = ref(false);

// Shared template library — pick one to pre-fill the new workout from.
const templates = ref<WorkoutTemplate[]>([]);
const selectedTemplateId = ref<number | null>(null);

const TEMPLATE_KIND_LABELS: Record<string, string> = { gym: 'Gym', run: 'Run', bike: 'Bike', other: 'Other' };
const TEMPLATE_KIND_TYPES: Record<string, string> = { gym: 'Gym', run: 'Running', bike: 'Bike', other: 'Other' };

/**
 * Picking a template fills the form, so you can see — and change — what it brings.
 *
 * Notes are deliberately *not* prefilled. A gym template's session plan is built
 * from its exercise list when it's scheduled, and copying the bare `notes` field
 * into the form here made the form non-empty — which then won the "typed value
 * overrides the template" rule in saveNewWorkout and threw the exercise list
 * away. The plan is shown under the picker instead, and the notes box stays
 * yours for anything you want to add on top.
 */
watch(selectedTemplateId, (id) => {
  if (!id) return;
  const t = templates.value.find(t => t.id === id);
  if (t) {
    newWorkout.value.name = t.name;
    newWorkout.value.type = TEMPLATE_KIND_TYPES[t.kind || 'gym'];
    if (t.kind === 'gym' && t.workout_type) newWorkout.value.gymType = t.workout_type;
    if (t.duration) newWorkout.value.duration = t.duration;
    if (t.distance) newWorkout.value.distance = t.distance;
    // Show the template's zone in the field rather than letting it arrive
    // invisibly with the payload — it is the thing most worth changing.
    newWorkout.value.targetPace = t.target_pace ?? undefined;
  }
});

/** What the chosen template will actually write, so the picker isn't a black box. */
const templatePreview = ref<string | null>(null);
watch(selectedTemplateId, async (id) => {
  templatePreview.value = null;
  const t = id ? templates.value.find(x => x.id === id) : null;
  if (!t) return;
  try {
    const built = await buildWorkoutFromTemplate(t, newWorkout.value.date);
    templatePreview.value = built.notes || null;
  } catch {
    // Only a preview — the real build happens again on save.
  }
});

/** Splits already in use first, then the common ones — so spelling stays consistent. */
const splitSuggestions = computed(() => {
  const used = workouts.value.map(w => w.gymType?.trim()).filter((x): x is string => !!x);
  return [...new Set([...used, 'Push', 'Pull', 'Legs', 'Upper', 'Lower', 'Full body'])];
});

const newWeight = ref({
  weight: 70,
  date: format(new Date(), 'yyyy-MM-dd'),
});

function openAddWorkoutModal(date: Date | null) {
  newWorkout.value = {
    name: '',
    date: date ? format(date, 'yyyy-MM-dd') : format(new Date(), 'yyyy-MM-dd'),
    type: 'Running',
    duration: undefined,
    distance: undefined,
    gymType: undefined,
    targetPace: undefined,
    notes: '',
  };
  repeatWeeks.value = 1;
  selectedTemplateId.value = null;
  showAddWorkoutModal.value = true;
}

/** Blank strings and NaN out of number inputs must not reach the database. */
const cleanNum = (v: unknown): number | undefined => {
  if (v === undefined || v === null || String(v).trim() === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

async function saveNewWorkout() {
  if (!newWorkout.value.name.trim()) {
    message.warning('Give the session a name first.');
    return;
  }
  isActionLoading.value = true;
  try {
    const template = selectedTemplateId.value
      ? templates.value.find(t => t.id === selectedTemplateId.value)
      : null;

    const weeks = Math.max(1, Math.min(52, Math.round(Number(repeatWeeks.value) || 1)));
    const baseDate = parseISO(newWorkout.value.date);

    // Collected first and written in one request: a repeat of twelve used to be
    // twelve round trips, and a failure partway left some of them behind.
    const rows: AddWorkoutPayload[] = [];
    for (let i = 0; i < weeks; i++) {
      const date = format(addWeeks(baseDate, i), 'yyyy-MM-dd');

      // A chosen template carries pace/distance/gymType/notes; anything the user
      // typed into the form then overrides it.
      let payload: AddWorkoutPayload = template
        ? await buildWorkoutFromTemplate(template, date)
        : { ...newWorkout.value, date };

      payload = {
        ...payload,
        date,
        name: newWorkout.value.name || template?.name || 'Session',
        type: newWorkout.value.type,
        duration: cleanNum(newWorkout.value.duration) ?? payload.duration,
        distance: newWorkoutIsDistance.value
          ? (cleanNum(newWorkout.value.distance) ?? payload.distance)
          : undefined,
        notes: [payload.notes, newWorkout.value.notes].filter(Boolean).join(' — '),
        gymType: newWorkout.value.type === 'Gym'
          ? (newWorkout.value.gymType?.trim() || payload.gymType || undefined)
          : undefined,
        targetPace: newWorkout.value.type === 'Running'
          ? (newWorkout.value.targetPace || payload.targetPace || undefined)
          : payload.targetPace,
      };

      rows.push(payload);
    }
    await db.addWorkouts(rows);

    showAddWorkoutModal.value = false;
    await loadWorkouts();
    message.success(weeks === 1 ? 'Session added.' : `Added to ${weeks} weeks.`);
    selectedTemplateId.value = null;
  } catch (e) {
    console.error('Failed to add workout', e);
    message.error("Couldn't save that session. Check your connection and try again.");
  } finally {
    isActionLoading.value = false;
  }
}

/**
 * Copy the previous week's plan onto this one.
 *
 * Building a training week one dialog at a time is the single most tedious
 * thing in the app, and most weeks are a variation on the last.
 */
async function copyLastWeek() {
  // In week view, "this week" is the week you're looking at; in month view it's
  // the real current week.
  const anchor = viewMode.value === 'week' ? currentWeek.value : new Date();
  const targetStart = startOfWeek(anchor, { weekStartsOn: 1 });
  const sourceStart = subWeeks(targetStart, 1);
  const sourceEnd = endOfWeek(sourceStart, { weekStartsOn: 1 });

  const source = workouts.value.filter(w => {
    const d = parseISO(w.date);
    return d >= sourceStart && d <= sourceEnd;
  });

  if (!source.length) {
    message.warning('Nothing scheduled last week to copy.');
    return;
  }

  const targetEnd = endOfWeek(targetStart, { weekStartsOn: 1 });
  const already = workouts.value.some(w => {
    const d = parseISO(w.date);
    return d >= targetStart && d <= targetEnd;
  });
  if (already && !window.confirm(
    `This week already has sessions. Add ${source.length} more from last week?`)) return;

  isActionLoading.value = true;
  try {
    // Copy the plan, never the results: a copied session starts uncompleted.
    await db.addWorkouts(source.map(w => ({
      name: w.name,
      date: format(addWeeks(parseISO(w.date), 1), 'yyyy-MM-dd'),
      type: w.type,
      duration: w.duration,
      distance: w.isCompleted === 1 ? undefined : w.distance,
      targetPace: w.targetPace,
      gymType: w.gymType,
      notes: w.notes || '',
      isCompleted: 0,
    } as AddWorkoutPayload)));
    await loadWorkouts();
    message.success(`Copied ${source.length} session${source.length === 1 ? '' : 's'} from last week.`);
  } catch (e) {
    console.error('Copy week failed', e);
    message.error("Couldn't copy last week. Check your connection and try again.");
  } finally {
    isActionLoading.value = false;
  }
}

// ── clearing planned sessions over a range ──────────────────────────────────
const showClearPlanned = ref(false);
const clearRange = ref({ from: '', to: '' });

interface ClearPreset { label: string; from: () => Date; to: () => Date }
const clearPresets: ClearPreset[] = [
  {
    label: 'This week',
    from: () => startOfWeek(currentWeek.value, { weekStartsOn: 1 }),
    to: () => endOfWeek(currentWeek.value, { weekStartsOn: 1 }),
  },
  {
    label: 'From next week on',
    from: () => startOfWeek(addWeeks(new Date(), 1), { weekStartsOn: 1 }),
    to: () => addWeeks(new Date(), 104),
  },
  {
    label: 'Everything ahead',
    from: () => new Date(),
    to: () => addWeeks(new Date(), 104),
  },
];

function applyClearPreset(p: ClearPreset) {
  clearRange.value = { from: format(p.from(), 'yyyy-MM-dd'), to: format(p.to(), 'yyyy-MM-dd') };
}

function openClearPlanned() {
  // Default to "from next week on", which is what you want when you are about
  // to replace a plan and keep the week you are already partway through.
  applyClearPreset(clearPresets[1]);
  showClearPlanned.value = true;
}

const clearRangeInvalid = computed(() =>
  !clearRange.value.from || !clearRange.value.to || clearRange.value.to < clearRange.value.from);

const clearMatches = computed(() => {
  if (clearRangeInvalid.value) return [];
  const { from, to } = clearRange.value;
  return workouts.value.filter(w => w.date >= from && w.date <= to);
});
const clearCount = computed(() => clearMatches.value.filter(w => w.isCompleted !== 1).length);
const clearKeptCount = computed(() => clearMatches.value.filter(w => w.isCompleted === 1).length);

async function confirmClearPlanned() {
  if (clearRangeInvalid.value || !clearCount.value) return;
  const { from, to } = clearRange.value;
  if (!window.confirm(
    `Remove ${clearCount.value} planned session${clearCount.value === 1 ? '' : 's'} `
    + `between ${from} and ${to}? Sessions you've logged are kept.`)) return;

  isActionLoading.value = true;
  try {
    const removed = await db.deletePlannedWorkoutsBetween(from, to);
    showClearPlanned.value = false;
    await loadWorkouts();
    message.success(`Removed ${removed} planned session${removed === 1 ? '' : 's'}.`);
  } catch (e) {
    console.error('Clear planned failed', e);
    message.error("Couldn't clear those sessions. Check your connection and try again.");
  } finally {
    isActionLoading.value = false;
  }
}

// ── progress photo after a weigh-in ──
const addPhotoAfter = ref(false);
const showPhotoAfterWeight = ref(false);
const photoAfterWeight = ref<{ date: string | null; weight: number | null }>({ date: null, weight: null });

/** Hidden until the photos migration has been run — there'd be nowhere to save it. */
const photosAvailable = computed(() => !photosError.value);

/** Poses are usually taken together, so "due" counts from the latest photo of any pose. */
const photoDue = computed(() => nextPhotoDue(photos.value));
const photoDueNow = computed(() => !photoDue.value || photoDue.value.inDays <= 0);
const photoDueText = computed(() =>
  photoDue.value ? dueLabel(photoDue.value) : 'Start your progress timelapse — same time as your weigh-in is ideal');

/** Open the photo dialog on whichever pose you take most. */
const usualPose = computed<Pose>(() => {
  let best: Pose = 'front';
  let most = 0;
  for (const p of POSES) {
    const n = framesFor(photos.value, p.key).length;
    if (n > most) { most = n; best = p.key; }
  }
  return best;
});

/** Start from the last weigh-in rather than an arbitrary 70 kg. */
watch(showLogWeightModal, async open => {
  if (!open) return;
  const last = [...dailyWeights.value].sort((a, b) => b.date.localeCompare(a.date))[0];
  newWeight.value = { weight: last?.weight ?? newWeight.value.weight, date: format(new Date(), 'yyyy-MM-dd') };
  addPhotoAfter.value = false;
  await loadPhotos();
  // Ticked by default only when a photo is actually due, so a daily weigher
  // isn't nagged every morning.
  addPhotoAfter.value = photosAvailable.value && photoDueNow.value;
});

async function saveNewWeight() {
  if (!newWeight.value.weight) {
    message.warning('Enter a weight first.');
    return;
  }
  isActionLoading.value = true;
  try {
    await db.addDailyWeight({
      date: newWeight.value.date,
      weight: Number(newWeight.value.weight)
    });
    message.success('Weight logged.');
    showLogWeightModal.value = false;
    await loadDailyWeights();
    if (addPhotoAfter.value && photosAvailable.value) {
      photoAfterWeight.value = { date: newWeight.value.date, weight: Number(newWeight.value.weight) };
      showPhotoAfterWeight.value = true;
    }
    // Reset date after successful save
    newWeight.value.date = format(new Date(), 'yyyy-MM-dd');
  } catch (error) {
    console.error('Failed to save weight:', error);
    message.error("Couldn't save that weight. Check your connection and try again.");
  } finally {
    isActionLoading.value = false;
  }
}
// == ADD/LOG MODAL LOGIC END ==

// ... rest of file (loadWorkouts, loadDailyWeights)

// == CALENDAR LOGIC START ==
const currentMonth = ref(new Date());
const formattedCurrentMonth = computed(() => format(currentMonth.value, 'MMMM yyyy', { locale: enUS }));
const weekDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * How many chips fit in a month cell before we collapse the rest.
 *
 * Every row is a fixed height so the grid stays aligned; capping the chips is
 * what makes that possible. Overflow isn't hidden — it becomes a "+N more"
 * button that opens that week in the detailed week view.
 */
const MAX_MONTH_CHIPS = 3;

/**
 * On a phone the month grid becomes one day per row, so cells grow to fit and
 * there's no reason to collapse anything — capping there would hide sessions
 * behind a "+N more" for no gain.
 */
const isNarrow = ref(window.innerWidth <= 768);
const onCalendarResize = () => { isNarrow.value = window.innerWidth <= 768; };
onMounted(() => window.addEventListener('resize', onCalendarResize));
onUnmounted(() => window.removeEventListener('resize', onCalendarResize));

// == PLAN MENU ==
const showPlanMenu = ref(false);
const planMenuEl = ref<HTMLElement | null>(null);

function onDocPointerDown(e: PointerEvent) {
  if (showPlanMenu.value && !planMenuEl.value?.contains(e.target as Node)) showPlanMenu.value = false;
}
function onDocKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') showPlanMenu.value = false;
}
onMounted(() => {
  document.addEventListener('pointerdown', onDocPointerDown);
  document.addEventListener('keydown', onDocKeydown);
});
onUnmounted(() => {
  document.removeEventListener('pointerdown', onDocPointerDown);
  document.removeEventListener('keydown', onDocKeydown);
});

const chipBudget = computed(() => (isNarrow.value ? Number.POSITIVE_INFINITY : MAX_MONTH_CHIPS));

const days = computed(() => {
  const monthStart = startOfMonth(currentMonth.value);
  const monthEnd = endOfMonth(currentMonth.value);
  const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
  const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });
  const dateRange = eachDayOfInterval({ start: startDate, end: endDate });
  const todayStr = format(new Date(), 'yyyy-MM-dd');

  return dateRange.map(date => {
    const formattedDate = format(date, 'yyyy-MM-dd');
    const workouts = workoutsByDate.value[formattedDate] || [];
    const dailyWeights = dailyWeightsByDate.value[formattedDate] || [];
    const raceGoals = raceGoalsByDate.value[formattedDate] || [];

    // Races first (they anchor the day), then sessions, then the weigh-in.
    const total = raceGoals.length + workouts.length + dailyWeights.length;
    let budget = chipBudget.value;
    const showRaces = raceGoals.slice(0, budget);
    budget -= showRaces.length;
    const showWorkouts = workouts.slice(0, Math.max(0, budget));
    budget -= showWorkouts.length;
    const showWeights = dailyWeights.slice(0, Math.max(0, budget));

    const dow = date.getDay();
    return {
      date,
      key: formattedDate,
      dayOfMonth: getDate(date),
      isCurrentMonth: date.getMonth() === currentMonth.value.getMonth(),
      isToday: formattedDate === todayStr,
      isWeekend: dow === 0 || dow === 6,
      workouts,
      dailyWeights,
      raceGoals,
      showRaces,
      showWorkouts,
      showWeights,
      hiddenCount: total - showRaces.length - showWorkouts.length - showWeights.length,
    };
  });
});

function previousMonth() { currentMonth.value = subMonths(currentMonth.value, 1); }
function nextMonth() { currentMonth.value = addMonths(currentMonth.value, 1); }

/** Jump back to the current month or week — the fastest way to re-orient. */
function goToToday() {
  const now = new Date();
  currentMonth.value = now;
  currentWeek.value = now;
}

/** Open one day's full detail by switching to the week view around it. */
function openWeekFor(date: Date) {
  currentWeek.value = date;
  viewMode.value = 'week';
}

/**
 * The trailing figure on a month chip. One token only — the cell is 19px tall
 * and the name needs the room; the week view carries pace, split and notes.
 */
function chipMeta(workout: Workout): string {
  const type = getWorkoutType(workout);
  if (type === 'rest') return '';
  if (type !== 'gym' && workout.distance) return `${workout.distance} km`;
  if (workout.duration) return `${workout.duration}m`;
  return '';
}

// -- Week view: full session detail for a single week --
const VIEW_KEY = 'scheduleView';
const storedView = () => { try { return localStorage.getItem(VIEW_KEY) === 'week' ? 'week' : 'month'; } catch { return 'month'; } };
const viewMode = ref<'month' | 'week'>(storedView());
watch(viewMode, v => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* storage blocked */ } });
const currentWeek = ref(new Date());

function setWeekView() {
  // Jump to the week around whatever month is being viewed (or today if it's that month).
  const today = new Date();
  const inViewedMonth = today.getMonth() === currentMonth.value.getMonth()
    && today.getFullYear() === currentMonth.value.getFullYear();
  currentWeek.value = inViewedMonth ? today : startOfMonth(currentMonth.value);
  viewMode.value = 'week';
}

function goPrev() {
  if (viewMode.value === 'week') currentWeek.value = subWeeks(currentWeek.value, 1);
  else previousMonth();
}
function goNext() {
  if (viewMode.value === 'week') currentWeek.value = addWeeks(currentWeek.value, 1);
  else nextMonth();
}

const weekRangeLabel = computed(() => {
  const start = startOfWeek(currentWeek.value, { weekStartsOn: 1 });
  const end = endOfWeek(currentWeek.value, { weekStartsOn: 1 });
  const sameMonth = start.getMonth() === end.getMonth();
  return sameMonth
    ? `${format(start, 'd')}–${format(end, 'd MMM yyyy')}`
    : `${format(start, 'd MMM')} – ${format(end, 'd MMM yyyy')}`;
});

const fmtKm = (km: number) => (Number.isInteger(km) ? String(km) : km.toFixed(1));
const fmtHours = (minutes: number) => (minutes / 60).toFixed(1);

/** Planned running kilometres in the week containing `anchor`. */
function weekTotals(anchor: Date) {
  const start = format(startOfWeek(anchor, { weekStartsOn: 1 }), 'yyyy-MM-dd');
  const end = format(endOfWeek(anchor, { weekStartsOn: 1 }), 'yyyy-MM-dd');
  let km = 0, doneKm = 0, long = 0, minutes = 0, sessions = 0, gym = 0, done = 0;
  for (const w of workouts.value) {
    if (w.date < start || w.date > end) continue;
    const sport = getWorkoutType(w);
    if (sport === 'rest') continue;
    sessions++;
    if (w.isCompleted === 1) done++;
    if (sport === 'gym') gym++;
    // What happened where it has happened, the plan otherwise.
    minutes += Number((w.isCompleted === 1 && w.actualDuration) || w.duration) || 0;
    if (sport === 'running' && w.distance) {
      const d = Number(w.distance) || 0;
      km += d;
      long = Math.max(long, d);
      if (w.isCompleted === 1) doneKm += d;
    }
  }
  const round = (n: number) => Math.round(n * 10) / 10;
  return { km: round(km), doneKm: round(doneKm), long: round(long), minutes, sessions, gym, done };
}

/**
 * This week's load next to last week's.
 *
 * The ramp guardrail lives on the stats page, which is the wrong place to find
 * out you have just written yourself a 40% jump — by then the week is planned.
 */
const weekSummary = computed(() => {
  const now = weekTotals(currentWeek.value);
  const prev = weekTotals(subWeeks(currentWeek.value, 1));
  let deltaLabel: string | null = null;
  let deltaClass = '';
  if (now.km > 0 && prev.km > 0) {
    const pct = Math.round(((now.km - prev.km) / prev.km) * 100);
    if (Math.abs(pct) >= 3) {
      deltaLabel = `${pct > 0 ? '+' : ''}${pct}% vs last week`;
      // Ten per cent a week is the usual rule of thumb; well past it is worth
      // flagging, and a big drop is a deload rather than a mistake.
      deltaClass = pct > 15 ? 'up-hard' : pct > 0 ? 'up' : 'down';
    }
  }
  return { ...now, deltaLabel, deltaClass };
});

/** One total per row of the month grid. */
const monthWeekTotals = computed(() =>
  days.value.filter((_, i) => i % 7 === 0).map(d => weekTotals(d.date)));

const { templates: gymTemplates, rows: gymRows } = useGymTemplates();

/** Working sets per muscle in the week on screen, against what grows muscle. */
const weekMuscles = computed(() => {
  const start = format(startOfWeek(currentWeek.value, { weekStartsOn: 1 }), 'yyyy-MM-dd');
  const end = format(endOfWeek(currentWeek.value, { weekStartsOn: 1 }), 'yyyy-MM-dd');
  const week = workouts.value.filter(w => w.date >= start && w.date <= end && getWorkoutType(w) === 'gym');
  return Object.entries(weeklySets(week, gymTemplates.value, gymRows.value)).map(([muscle, sets]) => {
    const target = WEEKLY_SET_TARGETS[muscle as Muscle];
    return {
      muscle, sets,
      state: !target ? '' : sets < target[0] ? 'low' : 'ok',
      title: target ? `Aim for ${target[0]}–${target[1]} sets a week` : 'No weekly target',
    };
  }).sort((a, b) => b.sets - a.sets);
});

/** A gym list is drawn as exercises, so only the prose around it stays as bullets. */
const stepsFor = (w: Workout) => {
  if (getWorkoutType(w) !== 'gym') return noteSteps(w);
  const parsed = parseExercises(w.notes);
  return noteSteps(parsed.exercises.length >= 3 ? { ...w, notes: parsed.notes } : w);
};

/** What a finished session came to, with the habits worth flagging. */
const resultsFor = (w: Workout) => {
  if (w.isCompleted !== 1) return [];
  const out: { text: string; warn?: boolean }[] = [];
  const id = toActivityId(w.stravaActivityId);
  const recording = stravaActivities.value.find(a => toActivityId(a.id) === id && id !== null);
  const hr = recording?.average_heartrate ? Math.round(recording.average_heartrate) : null;
  if (w.actualDuration) out.push({ text: `${w.actualDuration} min done` });
  if (w.totalWeightLifted) out.push({ text: `${w.totalWeightLifted.toLocaleString()} kg lifted` });
  if (w.rpe) out.push({ text: `effort ${w.rpe}/10` });
  if (getWorkoutType(w) === 'running') {
    const check = runCheck(w, hr, easyHrCap.value);
    if (check.overHr) out.push({ text: `HR ${check.overHr.hr}, over your easy ceiling of ${check.overHr.cap}`, warn: true });
    else if (hr) out.push({ text: `HR ${hr}` });
    if (check.short) out.push({ text: `${check.short.done} of ${check.short.planned} km`, warn: true });
    const gap = recording ? gradeAdjustedPace(recording) : null;
    if (gap && Math.abs(gap.factor - 1) >= 0.02) out.push({ text: `Hills: same effort as ${fmtPace(Math.round(1000 / gap.speed))}/km on the flat` });
  }
  return out;
};

const weekDetailed = computed(() => {
  const start = startOfWeek(currentWeek.value, { weekStartsOn: 1 });
  const end = endOfWeek(currentWeek.value, { weekStartsOn: 1 });
  const today = format(new Date(), 'yyyy-MM-dd');
  return eachDayOfInterval({ start, end }).map(date => {
    const key = format(date, 'yyyy-MM-dd');
    return {
      key,
      date,
      dow: format(date, 'EEE'),
      dayNum: format(date, 'd'),
      isToday: key === today,
      workouts: workoutsByDate.value[key] || [],
      raceGoals: raceGoalsByDate.value[key] || [],
    };
  });
});
// == CALENDAR LOGIC END ==


// == EXISTING DATA LOGIC ==
const workouts = ref<Workout[]>([]);
/** False until the first fetch lands, so the empty-schedule card never flashes. */
const workoutsLoaded = ref(false);
const hasSessions = computed(() => workouts.value.length > 0);
const dailyWeights = ref<DailyWeight[]>([]);
const raceGoals = ref<RaceGoal[]>([]);

/**
 * The next race, which is the date the fuel plan aims its goal weight at.
 * Arriving at race weight two months after the race is not arriving at all.
 */
const nextRaceDate = computed<string | null>(() => {
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  return raceGoals.value
    .filter(r => r.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date))[0]?.date ?? null;
});

/**
 * Where a workout has a recording behind it, the FIT file's sport wins over the
 * hand-entered `type` column. Replaces a local copy of getWorkoutType that had
 * drifted from the shared one in utils/workouts.ts.
 */
const activityIndex = computed(() => buildActivityIndex(stravaActivities.value));
const getWorkoutType = (workout: Workout): SportType =>
	effectiveWorkoutType(workout, activityIndex.value);

const getWorkoutClass = (workout: Workout) => {
  const type = getWorkoutType(workout).toLowerCase();
  const completed = workout.isCompleted === 1 ? 'completed' : 'pending';
  return `workout-${type} status-${completed}`;
};

/**
 * Daily calorie targets for the calendar.
 *
 * Built once into a date-keyed map, so painting a month of cells is a month of
 * lookups rather than a month of plans. It has to be constructed here, after
 * `workouts` and `getWorkoutType` exist, because the composable reads them
 * eagerly — the computeds inside it are lazy, the arguments are not.
 */
const fuel = useFuelPlan({
  workouts,
  dailyWeights,
  sportOf: getWorkoutType,
  kmOf: w => effectiveDistanceKm(w, activityIndex.value),
  recordedOf: w => recordedEnergy(w, activityIndex.value),
  hillOf: w => recordedHills(w, activityIndex.value),
  goalDate: nextRaceDate,
});

/** The kcal figure for one calendar day, or null outside the plan's window. */
const fuelKcal = (date: string): number | null => fuel.dayFuel(date)?.intakeKcal ?? null;

const fuelTitle = (date: string): string => {
  const d = fuel.dayFuel(date);
  if (!d) return '';
  return `Eat ~${d.intakeKcal.toLocaleString()} kcal · burn ~${d.burnKcal.toLocaleString()} kcal`
    + ` · ${d.macros.proteinG}P / ${d.macros.carbsG}C / ${d.macros.fatG}F`;
};

/** The review of whichever week the week view is showing. */
const weekFuelReview = computed(() =>
  fuel.reviewWeek(format(startOfWeek(currentWeek.value, { weekStartsOn: 1 }), 'yyyy-MM-dd')));

/** The week view's own week, as the plan laid it out. */
const weekFuel = computed(() =>
  fuel.weekTargets.value.get(format(startOfWeek(currentWeek.value, { weekStartsOn: 1 }), 'yyyy-MM-dd')) ?? null);

const isCurrentWeek = computed(() =>
  format(startOfWeek(currentWeek.value, { weekStartsOn: 1 }), 'yyyy-MM-dd')
  === format(startOfWeek(new Date(), { weekStartsOn: 1 }), 'yyyy-MM-dd'));

// -- Runna-style card helpers --
const TYPE_ICONS: Record<string, any> = {
  running: WalkOutline, gym: BarbellOutline, bike: BicycleOutline, rest: BedOutline, other: FitnessOutline,
};
const TYPE_LABELS: Record<string, string> = {
  running: 'Run', gym: 'Gym', bike: 'Bike', rest: 'Rest day', other: 'Other',
};
const workoutIcon = (w: Workout) => TYPE_ICONS[getWorkoutType(w)] || FitnessOutline;
const workoutTypeLabel = (w: Workout) => TYPE_LABELS[getWorkoutType(w)] || 'Workout';

const formatLongDate = (date: string) => {
  try { return format(parseISO(date), 'EEE d MMM'); } catch { return date; }
};

const hasStats = (w: Workout) => !!(w.distance || w.duration || w.targetPace || w.gymType);

/**
 * Memoised so the template can call derivedPace() per session without
 * recomputing a pace table for every chip on every render.
 */
/**
 * Paces are derived, not stored: change a goal or get fitter and the schedule
 * re-renders. Memoised so the template can call sessionPaceFor() per pill.
 */
const paceSources = computed(() => ({
  currentVdot: currentVdot.value,
  easyHrCap: easyHrCap.value,
  goalFor: (date: string) => {
    const t = targetForDate(date);
    return t ? { vdot: t.neededVdot, distanceM: t.distanceM, name: t.name, terrain: t.terrainFactor } : null;
  },
}));

const sessionPaces = computed(() => {
  const out = new Map<number, SessionPace>();
  for (const w of workouts.value) {
    const p = sessionPace(w, paceSources.value);
    if (p) out.set(w.id, p);
  }
  return out;
});

const sessionPaceFor = (w: Workout) => sessionPaces.value.get(w.id) ?? null;

const workoutsByDate = computed(() => {
	const grouped = {} as { [key: string]: Workout[] }
	for (const workout of workouts.value) {
		if (!grouped[workout.date]) grouped[workout.date] = []
		grouped[workout.date].push(workout)
	}
	return grouped
})

const dailyWeightsByDate = computed(() => {
	const grouped = {} as { [key: string]: DailyWeight[] }
	for (const dailyWeight of dailyWeights.value) {
		if (!grouped[dailyWeight.date]) grouped[dailyWeight.date] = []
		grouped[dailyWeight.date].push(dailyWeight)
	}
	return grouped
})

const raceGoalsByDate = computed(() => {
	const grouped = {} as { [key: string]: RaceGoal[] }
	for (const goal of raceGoals.value) {
		if (!grouped[goal.date]) grouped[goal.date] = []
		grouped[goal.date].push(goal)
	}
	return grouped
})

async function loadRaceGoals() {
  try {
    raceGoals.value = await db.getRaceGoals();
  } catch (error) {
    console.error('Failed to fetch race goals:', error);
  }
}

async function loadWorkouts() {
  workouts.value = await db.getWorkouts();
  const first = !workoutsLoaded.value;
  workoutsLoaded.value = true;
  // One day per row on a phone means today can be a screen or two down; start there.
  if (first && isNarrow.value) nextTick(() => document.querySelector('.day-cell.is-today')?.scrollIntoView({ block: 'center' }));
  // A completed run is a VDOT sample. Keep the fitness store in step so paces,
  // projections and goal verdicts re-derive the moment a session is logged.
  setWorkouts(workouts.value);
  openPendingLog();
}

/** `?open=log&id=` asks for one session's logging form as soon as it has loaded. */
const pendingLogId = ref<number | null>(null);
function openPendingLog() {
  const w = workouts.value.find(x => x.id === pendingLogId.value);
  if (!w) return;
  pendingLogId.value = null;
  openDetailsModal(w);
  startCompletion();
}
async function loadDailyWeights() { dailyWeights.value = await db.getDailyWeights(); }

/** Bulk import adds activities (and optionally workouts): re-read both. */
async function onActivitiesImported() {
  await Promise.all([
    loadWorkouts(),
    refreshFitness(),
    activityApi.getAllActivities().then(a => { stravaActivities.value = a; }),
  ]);
}

// Pace advice needs the active goal (settings) and current fitness. The activity
// list is needed up front too: it's what corrects each workout's sport.
const loadAll = () => {
  loadWorkouts(); loadDailyWeights(); loadRaceGoals();
  useGymTemplates();
  db.getWorkoutTemplates().then(t => { templates.value = t; }).catch(() => { /* library empty or table missing */ });
  hydrateSettings(); hydrateFitness();
  activityApi.getAllActivities()
    .then(a => { stravaActivities.value = a; })
    .catch(() => { /* no recordings — workouts keep their declared type */ });
};
onMounted(loadAll);
onActivated(loadAll);

/**
 * `?open=import|plan|add` opens that dialog on arrival — the Home checklist
 * links straight to the action instead of to the top of this page. The query
 * is dropped once used, so a reload or Back doesn't reopen it.
 */
watch(() => route.query.open, open => {
  if (!open) return;
  if (open === 'import') showActivityImport.value = true;
  else if (open === 'plan') showBuildPlan.value = true;
  else if (open === 'add') openAddWorkoutModal(null);
  else if (open === 'weight') showLogWeightModal.value = true;
  else if (open === 'log') { pendingLogId.value = Number(route.query.id); openPendingLog(); }
  const { open: _drop, id: _id, ...rest } = route.query;
  router.replace({ query: rest });
}, { immediate: true });

</script>


<style scoped>
.label-hint { font-weight: 400; color: var(--text-muted); font-size: 0.78rem; }

.wv-muscles { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 10px 18px; border-top: 1px solid var(--border-color); }
.wvm-label { font-size: 0.74rem; color: var(--text-muted); margin-right: 4px; cursor: help; }
.wvm-chip { font-size: 0.74rem; padding: 2px 9px; border-radius: 999px; background: var(--surface-2); color: var(--text-secondary); }
.wvm-chip strong { color: var(--text-color); margin-left: 2px; }
.wvm-chip.ok strong { color: var(--success-color); }
.wvm-chip.low { background: var(--warning-soft); }
.wvm-chip.low strong { color: var(--warning-color); }
.wv-results { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.wv-result { font-size: 0.74rem; color: var(--text-secondary); padding: 2px 9px; border-radius: 999px; box-shadow: inset 0 0 0 1px var(--border-color); }
.wv-result.warn { color: var(--warning-color); background: var(--warning-soft); box-shadow: none; font-weight: 600; }
.wv-steps li.key { color: var(--text-color); font-weight: 600; }
.rn-gym { margin: 0; padding: 0 16px 14px; }

/* Week summary strip */
.wv-summary {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 18px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--border-color);
  font-size: 0.78rem;
  color: var(--text-secondary);
}
.wvs-item strong { color: var(--text-color); font-size: 0.92rem; margin-right: 3px; }
.wvs-done strong { color: var(--success-color, #56d364); }
.wvs-delta {
  margin-left: auto;
  font-size: 0.74rem;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--text-muted);
}
.wvs-delta.up { color: var(--text-secondary); }
.wvs-delta.up-hard { background: var(--warning-soft); color: var(--warning-color); }
.wvs-delta.down { color: var(--text-muted); }
.wvs-fuel { display: inline-flex; align-items: center; gap: 5px; color: var(--primary-color); }
.wvs-fuel strong { color: var(--primary-color); }

.wv-review {
  padding: 14px 18px;
  border-bottom: 1px solid var(--border-color);
  background: color-mix(in srgb, var(--surface-2) 40%, var(--surface-color));
}

/* Clear-planned dialog */
.clear-presets { display: flex; flex-wrap: wrap; gap: 6px; }
.preset-chip {
  background: var(--surface-2);
  border: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-family: var(--font-family);
  font-size: 0.75rem;
  padding: 4px 10px;
  border-radius: 999px;
  cursor: pointer;
}
.preset-chip:hover { border-color: var(--border-strong); color: var(--text-color); }
.clear-summary {
  margin: 0;
  font-size: 0.82rem;
  line-height: 1.55;
  color: var(--text-secondary);
}
.clear-summary.warn { color: var(--text-color); }
.clear-summary strong { color: var(--warning-color); }
/* The session plan a chosen template will write, so picking one is not a guess. */
.template-preview {
  margin: 6px 0 0;
  font-size: 0.78rem;
  color: var(--text-secondary);
  line-height: 1.5;
}
.field-hint { display: block; margin-top: 5px; font-size: 0.76rem; color: var(--text-muted); line-height: 1.45; }
.field-hint.block { margin: -4px 0 12px; }
.rpe-scale { display: grid; grid-template-columns: repeat(10, 1fr); gap: 4px; }
.rpe-dot {
  height: 34px; border-radius: var(--radius-sm); cursor: pointer;
  border: 1px solid var(--border-color); background: var(--surface-2);
  color: var(--text-secondary); font-family: var(--font-mono); font-size: 0.8rem;
}
.rpe-dot:hover { border-color: var(--border-strong); color: var(--text-color); }
.rpe-dot.on { background: var(--primary-fill); border-color: var(--primary-fill); color: var(--on-primary); }
/* min-height, not height: a fixed 100% clamps to the scroll container's padded
   content box, so the calendar overflowed past the padding that clears the nav. */
.dashboard-view-wrapper { min-height: 100%; }
.dashboard-view { color: var(--text-color); }


.actions-bar { display: flex; align-items: center; gap: 6px; }
@media (max-width: 480px) {
  /* Icon-only Add on a phone keeps the whole toolbar on the title's row. */
  .add-label { display: none; }
  .actions-bar .action-button.primary { padding: 0 11px; }
}

.icon-action {
  width: 36px; height: 36px; flex-shrink: 0;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; border: 1px solid transparent; border-radius: var(--radius-sm);
  color: var(--text-secondary); font-size: 1.15rem; cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.icon-action:hover { background: var(--surface-2); color: var(--text-color); }

/* Plan menu */
.menu-wrap { position: relative; }
.caret { font-size: 0.8rem !important; opacity: 0.7; transition: transform 0.15s; }
.action-button.open .caret { transform: rotate(180deg); }
.menu {
  position: absolute; right: 0; top: calc(100% + 6px); z-index: 50;
  min-width: 260px; padding: 6px;
  background: var(--surface-elevated); border: 1px solid var(--border-color);
  border-radius: var(--radius-sm); box-shadow: var(--shadow-pop);
  display: flex; flex-direction: column;
  animation: menu-in 0.12s ease-out;
}
@keyframes menu-in { from { opacity: 0; transform: translateY(-4px); } }
.menu button {
  display: flex; align-items: flex-start; gap: 11px; width: 100%;
  padding: 8px 10px; border: none; border-radius: 8px; background: none;
  color: var(--text-color); font-family: var(--font-family); text-align: left; cursor: pointer;
}
.menu button:hover:not(:disabled) { background: var(--surface-hover); }
.menu button .n-icon { font-size: 1.05rem; margin-top: 1px; color: var(--text-secondary); flex-shrink: 0; }
.menu button span { display: flex; flex-direction: column; gap: 1px; }
.menu button strong { font-size: 0.85rem; font-weight: 600; }
.menu button small { font-size: 0.74rem; color: var(--text-muted); }
.menu button.danger strong, .menu button.danger .n-icon { color: var(--danger-color); }
.menu-sep { height: 1px; margin: 5px 4px; background: var(--border-color); }

.action-button {
  background: var(--surface-2);
  border: 1px solid var(--border-color);
  color: var(--text-color);
  height: 36px;
  padding: 0 14px;
  white-space: nowrap;
  border-radius: var(--radius-sm);
  cursor: pointer;
  font-family: var(--font-family);
  font-size: 0.85rem;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  transition: background 0.15s, border-color 0.15s;
}
.action-button:hover:not(:disabled) { background: var(--surface-hover); border-color: var(--border-strong); }
.action-button .n-icon { font-size: 1.1rem; }
/* The soft primary every Naive button in the app uses (theme.ts). */
.action-button.primary { background: var(--primary-soft); border-color: transparent; color: var(--primary-color); font-weight: 600; }
.action-button.primary:hover:not(:disabled) { background: var(--primary-soft); border-color: var(--primary-color); }

/* Empty schedule: three ways in */
.empty-start {
  background: var(--surface-color);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  padding: 20px 22px;
  margin-bottom: 16px;
}
.empty-start h2 { margin: 0; font-size: 1.05rem; font-weight: 600; font-family: var(--font-family); }
.es-sub { margin: 4px 0 16px; font-size: 0.83rem; color: var(--text-secondary); }
.es-choices { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
@media (max-width: 760px) { .es-choices { grid-template-columns: 1fr; } }
.es-choice {
  display: flex; flex-direction: column; align-items: flex-start; gap: 6px;
  text-align: left; padding: 16px; cursor: pointer;
  background: var(--surface-2); border: 1px solid var(--border-color);
  border-radius: var(--radius-sm); color: var(--text-color);
  font-family: var(--font-family);
  transition: border-color 0.15s, background 0.15s;
}
.es-choice:hover { border-color: var(--primary-color); background: var(--primary-soft); }
.es-icon { font-size: 1.4rem; color: var(--primary-color); }
.es-title { font-size: 0.92rem; font-weight: 600; }
.es-text { font-size: 0.8rem; line-height: 1.5; color: var(--text-muted); }
.es-text em { color: var(--text-secondary); font-style: normal; }
.es-single {
  margin-top: 12px; background: none; border: none; padding: 2px 0; cursor: pointer;
  font-family: inherit; font-size: 0.82rem; color: var(--text-secondary);
  text-decoration: underline; text-underline-offset: 2px;
}
.es-single:hover { color: var(--text-color); }

.calendar-container { border: 1px solid var(--border-color); background: var(--surface-color); border-radius: var(--radius); overflow: hidden; }
.calendar-header { display: flex; align-items: center; gap: 10px; padding: 12px 14px 12px 18px; border-bottom: 1px solid var(--border-color); flex-wrap: wrap; }
.month-display { font-family: var(--font-display); font-weight: 600; font-size: 1.08rem; letter-spacing: -0.01em; color: var(--text-color); margin-right: auto; }
@media (max-width: 480px) {
  .calendar-header { padding: 10px 12px; }
  .month-display { width: 100%; font-size: 1rem; }
  .nav-group { flex: 1; }
  .nav-group .today-button { flex: 1; }
}

/* Prev · Today · Next as one segmented control. */
.nav-group { display: inline-flex; align-items: center; background: var(--surface-2); border-radius: var(--radius-sm); padding: 2px; gap: 2px; }
.nav-button, .today-button {
  background: transparent; border: none; color: var(--text-secondary); height: 30px;
  border-radius: calc(var(--radius-sm) - 2px); cursor: pointer; font-family: var(--font-family);
  display: flex; align-items: center; justify-content: center; transition: background 0.15s, color 0.15s;
}
.nav-button { width: 30px; font-size: 1rem; flex-shrink: 0; }
.today-button { padding: 0 12px; font-size: 0.8rem; font-weight: 600; }
.nav-button:hover, .today-button:hover { background: var(--surface-hover); color: var(--text-color); }

.view-toggle { display: inline-flex; background: var(--surface-2); border-radius: var(--radius-sm); padding: 2px; gap: 2px; }
.view-toggle button { background: none; border: none; color: var(--text-secondary); font-family: var(--font-family); font-size: 0.8rem; font-weight: 600; height: 30px; padding: 0 14px; border-radius: calc(var(--radius-sm) - 2px); cursor: pointer; transition: background 0.15s, color 0.15s, box-shadow 0.15s; }
.view-toggle button:hover { color: var(--text-color); }
.view-toggle button.active { background: var(--surface-elevated); color: var(--text-color); box-shadow: 0 1px 2px rgba(0,0,0,0.25), 0 0 0 1px var(--border-color); }

/* Week view — a date gutter on the left, the day's sessions on the right. */
.week-view { display: flex; flex-direction: column; }
.wv-day { display: flex; gap: 18px; padding: 14px 18px; border-top: 1px solid var(--border-color); transition: background 0.15s; }
.wv-day:first-child { border-top: none; }
.wv-date { width: 48px; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; gap: 1px; }
.wv-dow { font-size: 0.74rem; font-weight: 700;  color: var(--text-muted); }
.wv-datenum {
  font-family: var(--font-display); font-size: 1.25rem; font-weight: 600; color: var(--text-color);
  width: 38px; height: 38px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
  font-variant-numeric: tabular-nums;
}
.wv-today .wv-dow { color: var(--primary-color); }
.wv-today .wv-datenum { background: var(--primary-fill); color: var(--on-primary); }
.wv-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
.wv-dayhead { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.wv-race { display: inline-flex; align-items: center; gap: 4px; font-size: 0.74rem; font-weight: 600; color: var(--danger-color); background: var(--danger-soft); padding: 3px 9px; border-radius: 999px; }
.wv-fuel { font-size: 0.72rem; font-weight: 600; color: var(--text-muted); cursor: default; white-space: nowrap; }
.wv-today .wv-fuel, .wv-day:hover .wv-fuel { color: var(--primary-color); }
.wv-slot { display: grid; place-items: center; height: 22px; margin-top: 2px; }
.wv-slot > * { grid-area: 1 / 1; }
.wv-day:hover .wv-slot .wv-fuel { visibility: hidden; }
.wv-add { width: 32px; height: 22px; border-radius: 7px; border: none; background: transparent; color: var(--text-muted); cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 1rem; opacity: 0; transition: opacity 0.15s, color 0.15s, background 0.15s; }
.wv-day:hover .wv-add, .wv-add:focus-visible { opacity: 1; }
.wv-add { color: var(--primary-color); background: var(--primary-soft); }
.wv-add:hover { background: var(--primary-fill); color: var(--on-primary); }
/* No hover on touch: show the calorie target and the add button one above the other. */
@media (hover: none) {
  .wv-slot { display: flex; flex-direction: column; gap: 4px; height: auto; }
  .wv-add { opacity: 1; }
}
.wv-restday { font-size: 0.82rem; color: var(--text-muted); }
/* An empty day's label lines up with the date number beside it. */
.wv-dayhead { min-height: 38px; margin-top: 16px; }
.wv-dayhead + .wv-sessions { margin-top: 0; }
.wv-sessions { display: flex; flex-direction: column; gap: 8px; }
.wv-card {
  position: relative; display: flex; gap: 12px; padding: 12px 14px 12px 16px;
  border: 1px solid var(--border-color); border-radius: var(--radius-sm);
  background: var(--surface-2); cursor: pointer; overflow: hidden;
  transition: border-color 0.15s, transform 0.15s, box-shadow 0.15s;
}
.wv-card::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--tag-color); }
.wv-card:hover { border-color: color-mix(in srgb, var(--tag-color) 45%, var(--border-color)); box-shadow: 0 4px 14px rgba(0,0,0,0.12); }
.wv-card.status-completed { background: color-mix(in srgb, var(--tag-color) 7%, var(--surface-2)); }
.wv-badge { width: 32px; height: 32px; border-radius: 9px; background: color-mix(in srgb, var(--tag-color) 18%, transparent); color: var(--tag-color); display: flex; align-items: center; justify-content: center; font-size: 1.05rem; flex-shrink: 0; }
.wv-body { flex: 1; min-width: 0; }
.wv-cardtop { display: flex; align-items: center; gap: 6px; min-height: 32px; }
.wv-name { font-weight: 600; font-size: 0.93rem; color: var(--text-color); }
.wv-done { color: var(--tag-color); font-size: 1.05rem; display: flex; margin-left: auto; }
.wv-pills { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.wv-pill { font-size: 0.74rem; font-weight: 500; color: var(--text-secondary); background: var(--surface-color); padding: 2px 9px; border-radius: 999px; }
.wv-pill-pace { color: var(--tag-color); background: color-mix(in srgb, var(--tag-color) 12%, transparent); font-family: var(--font-mono); }
/* Race-pace sessions track the goal (blue); everything else tracks current
   fitness (sport colour). Legacy rows with no recognisable zone stay muted. */
.wv-pill-pace.basis-goal { color: var(--primary-color); background: var(--primary-soft); }
.wv-pill-pace.basis-planned { color: var(--text-muted); background: transparent; box-shadow: inset 0 0 0 1px var(--border-color); font-family: inherit; }
.wv-pill-pace { cursor: help; }
.wv-steps { margin: 9px 0 0; padding-left: 0; list-style: none; display: flex; flex-direction: column; gap: 5px; }
.wv-steps li { position: relative; padding-left: 14px; font-size: 0.81rem; color: var(--text-secondary); line-height: 1.4; }
.wv-steps li::before { content: ''; position: absolute; left: 2px; top: 7px; width: 5px; height: 5px; border-radius: 50%; background: var(--tag-color); }
@media (max-width: 480px) {
  .wv-day { gap: 12px; padding: 14px 12px; }
  .wv-date { width: 36px; }
  .wv-datenum { width: 34px; height: 34px; font-size: 1.1rem; }
}

/*
 * One hairline system: a 1px grid gap over a border-coloured backdrop, instead
 * of a border on every cell. Per-cell borders left the last column's edge
 * doubled against the container and needed first/last-child exceptions to stay
 * even; the gap approach can't drift out of alignment.
 */
.calendar-grid {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 1px;
  background: var(--border-color);
}
/* Keeps the body grid's 1px gap so the weekday labels sit exactly over their
   columns — dropping the gap here re-divides the width and the header drifts
   almost a pixel off by Sunday. The gap is invisible: no cell background. */
.days-header {
  background: transparent;
  border-bottom: 1px solid var(--border-color);
}
.dh-cell {
  text-align: center;
  font-weight: 700;
  padding: 10px 4px;
  color: var(--text-muted);
  font-size: 0.72rem;
  
}
/* Weekends read slightly brighter so the week's shape is obvious at a glance. */
.dh-cell.we { color: var(--text-secondary); }

.calendar-grid.with-totals { grid-template-columns: repeat(7, minmax(0, 1fr)) 92px; }
.week-total {
  background: var(--surface-2); border: none; cursor: pointer; font: inherit;
  display: flex; flex-direction: column; justify-content: center; gap: 3px; padding: 6px 10px;
  font-size: 0.72rem; color: var(--text-muted); text-align: left; overflow: hidden;
}
.week-total strong { color: var(--text-color); font-size: 0.82rem; }
.week-total:hover { background: var(--surface-hover); }
.wt-done { color: var(--success-color); }
/* The totals column needs room; without it the day cells keep their width. */
.calendar-container { container: cal / inline-size; }
@container cal (max-width: 760px) {
  .calendar-grid.with-totals { grid-template-columns: repeat(7, minmax(0, 1fr)); }
  .week-total, .dh-week { display: none; }
}

/* Every row is exactly this tall. Rows used to grow with their busiest day, so
   the grid came out lumpy and you couldn't scan across a week. */
.cal-body { grid-auto-rows: 140px; }

.day-cell {
  background: var(--surface-color);
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  cursor: pointer;
  overflow: hidden;
  position: relative;
  transition: background 0.13s;
}
.day-cell:hover { background: var(--surface-2); }
.day-cell.we { background: color-mix(in srgb, var(--surface-2) 30%, var(--surface-color)); }
.day-cell.we:hover { background: var(--surface-2); }

/* Recessed rather than faded: blanket opacity muddied the chips too. */
.day-cell.not-current-month { background: color-mix(in srgb, var(--background-color) 60%, var(--surface-color)); }
.day-cell.not-current-month .day-number { color: var(--text-muted); opacity: 0.6; }

/* A fixed-height head row keeps every cell's chips on the same baseline. */
.day-head { height: 24px; display: flex; align-items: center; flex-shrink: 0; }

/* The day's calorie target. Quiet by default — it is reference, not an event —
   and it must never wrap, or the head row's fixed height breaks the grid. */
.day-fuel {
  margin-left: auto;
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  cursor: default;
}
.day-cell:hover .day-fuel { color: var(--primary-color); }
.is-today .day-fuel { color: var(--primary-color); }
.not-current-month .day-fuel { opacity: 0.45; }
.day-number {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
}

/* Today gets a filled disc and a ring — findable without hunting for a tint. */
.is-today .day-number { background: var(--primary-fill); color: var(--on-primary); font-weight: 700; }
.day-cell.is-today { background: color-mix(in srgb, var(--primary-color) 6%, var(--surface-color)); }

.day-cell.drag-over { background: var(--primary-soft); box-shadow: inset 0 0 0 2px var(--primary-color); }

.events { display: flex; flex-direction: column; gap: 2px; min-height: 0; overflow: hidden; }

/* One-line chips. The month grid is for scanning; the week view carries the
   detail. Two-line chips are what pushed rows past their height. */
.chip {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 21px;
  padding: 0 6px;
  border-radius: 6px;
  font-size: 0.7rem;
  line-height: 1;
  background: color-mix(in srgb, var(--tag-color, var(--text-muted)) 15%, transparent);
  color: var(--text-color);
  flex-shrink: 0;
  overflow: hidden;
  transition: transform 0.1s, opacity 0.1s, background 0.15s;
}
.chip.workout:hover { background: color-mix(in srgb, var(--tag-color) 26%, transparent); }
.chip.workout { cursor: grab; }
.chip-ico { font-size: 0.76rem; flex-shrink: 0; color: var(--tag-color); }
.chip-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.chip-meta { flex-shrink: 0; font-size: 0.72rem; color: var(--text-muted); font-variant-numeric: tabular-nums; }
/* In a narrow cell the name matters more than the distance. */
.day-cell { container-type: inline-size; }
@container (max-width: 120px) { .chip-meta { display: none; } }
/* Done reads as settled: quieter fill, muted name, the tick carries the colour. */
.chip.done { background: color-mix(in srgb, var(--tag-color) 7%, transparent); }
.chip.done .chip-name { color: var(--text-muted); }
.chip.dragging { opacity: 0.4; transform: scale(0.96); cursor: grabbing; }

/* Week view gets the same drag affordances as the month grid. */
.wv-day.wv-dragover { background: var(--primary-soft); box-shadow: inset 0 0 0 2px var(--primary-color); }
.wv-card[draggable='true'] { cursor: grab; }
.wv-card.dragging { opacity: 0.4; transform: scale(0.98); cursor: grabbing; }
.chip.race { background: var(--danger-soft); color: var(--danger-color); font-weight: 600; }
.chip.race .chip-ico { color: var(--danger-color); }
.chip.weight { background: transparent; color: var(--text-muted); }
.chip.weight .chip-ico { color: var(--text-muted); }

.more {
  height: 15px;
  font-size: 0.72rem;
  color: var(--text-muted);
  padding-left: 8px;
  background: none;
  border: none;
  text-align: left;
  cursor: pointer;
  font-family: inherit;
  flex-shrink: 0;
}
.more:hover { color: var(--primary-color); }

.workout-gym { --tag-color: var(--color-gym-primary); }
.workout-running { --tag-color: var(--color-running-primary); }
.workout-bike { --tag-color: var(--color-bike-primary); }
.workout-rest { --tag-color: var(--color-rest-primary); }
.workout-other { --tag-color: var(--color-other-primary); }

@media (max-width: 768px) {
  /* One day per row on a phone: seven 40px columns is unreadable. Weeks stay
     grouped by the 1px gap, and empty out-of-month days are dropped. */
  .calendar-grid { grid-template-columns: 1fr; }
  .days-header { display: none; }
  .cal-body { grid-auto-rows: auto; }
  .day-cell { flex-direction: row; align-items: flex-start; gap: 12px; padding: 10px; overflow: visible; }
  .day-cell.not-current-month { display: none; }
  /* The head becomes a left gutter rather than a top row, so the day's calorie
     target stacks under the date instead of colliding with it. */
  .day-head { height: auto; padding-top: 1px; flex-direction: column; align-items: center; gap: 2px; width: 40px; flex-shrink: 0; }
  .day-fuel { margin-left: 0; font-size: 0.6rem; }
  .events { flex: 1; overflow: visible; gap: 4px; }
  .chip { height: 22px; font-size: 0.72rem; }
}

/* Forms */
.form-container { display: flex; flex-direction: column; gap: 21px; padding: 6px 0; }
.form-group { display: flex; flex-direction: column; gap: 6px; }

.photo-option {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  cursor: pointer;
}
.photo-option.on { border-color: var(--primary-color); background: var(--primary-soft); }
.photo-option input { width: auto; margin: 0; accent-color: var(--primary-color); }
.photo-option-icon { font-size: 1.2rem; color: var(--primary-color); flex-shrink: 0; }
.photo-option-text { display: flex; flex-direction: column; gap: 2px; font-size: 0.8rem; color: var(--text-muted); }
.photo-option-text strong { font-size: 0.86rem; color: var(--text-color); font-weight: 600; }
.photo-option-text .due { color: var(--primary-color); }

/* Two short fields side by side; stacks on a phone. */
.form-row { display: flex; gap: 12px; }
.form-row .form-group { flex: 1; min-width: 0; }
@media (max-width: 520px) { .form-row { flex-direction: column; } }
label { font-weight: 500; color: var(--text-secondary); font-size: 0.8rem; }
input, select, textarea {
  background: var(--surface-2);
  border: 1px solid var(--border-color);
  color: var(--text-color);
  font-family: var(--font-family);
  padding: 10px 12px;
  font-size: 16px;
  border-radius: var(--radius-sm);
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s;
}
@media (min-width: 769px) { input, select, textarea { font-size: 0.88rem; } }
input:focus, select:focus, textarea:focus { border-color: var(--primary-color); box-shadow: 0 0 0 3px var(--primary-soft); }
textarea { min-height: 70px; resize: vertical; }

.strava-preview {
  display: flex; align-items: center; gap: 16px;
  background: var(--surface-2); border: 1px solid var(--border-color);
  border-radius: var(--radius-sm); padding: 10px 14px; margin-top: -4px;
}
.sp-item { font-size: 0.9rem; color: var(--text-color); }
.sp-num { font-family: var(--font-mono); font-weight: 700; font-size: 1.05rem; }
.sp-note { margin-left: auto; font-size: 0.72rem; color: var(--text-muted); font-weight: 600; }

.fit-import-row { display: flex; align-items: center; gap: 10px; margin-top: -4px; }
.fit-import-hint { font-size: 0.74rem; color: var(--text-muted); }

.save-button { margin-top: 6px; align-self: flex-end; }
@media (max-width: 600px) { .save-button { width: 100%; justify-content: center; } }

/* Details view */
.detail-title { font-size: 1.2rem; font-weight: 700; margin-bottom: 14px; }
.detail-list { margin: 0; display: flex; flex-direction: column; gap: 8px; }
.detail-list > div { display: flex; justify-content: space-between; gap: 12px; font-size: 0.88rem; }
.detail-list dt { color: var(--text-secondary); margin: 0; }
.detail-list dd { margin: 0; color: var(--text-color); font-weight: 500; }
.detail-completed { margin-top: 16px; padding-top: 16px; border-top: 1px solid var(--border-color); display: flex; flex-direction: column; gap: 12px; }
.status-pill { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; background: var(--success-soft); color: var(--success-color); padding: 5px 12px; border-radius: 999px; font-size: 0.8rem; font-weight: 600; }
.detail-notes { margin-top: 14px; color: var(--text-secondary); font-size: 0.88rem; background: var(--surface-2); padding: 10px 12px; border-radius: var(--radius-sm); }

/* Runna-style calendar chip subtitle */
.workout-tag { align-items: stretch; padding-top: 5px; padding-bottom: 5px; }
.wt-body { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1; }
.wt-title { display: flex; align-items: center; gap: 4px; min-width: 0; }
.wt-title .event-name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
.wt-ico { color: var(--tag-color); font-size: 0.82rem; flex-shrink: 0; }
.wt-meta { font-size: 0.72rem; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; letter-spacing: 0.01em; }

/* Runna-style workout card (details view) */
.rn-card { border: 1px solid var(--border-color); border-radius: var(--radius); overflow: hidden; background: var(--surface-color); }
.rn-head { display: flex; align-items: center; gap: 12px; padding: 15px 16px; background: color-mix(in srgb, var(--tag-color) 12%, transparent); border-bottom: 1px solid var(--border-color); }
.rn-badge { width: 42px; height: 42px; border-radius: 12px; display: flex; align-items: center; justify-content: center; background: var(--tag-color); color: #fff; font-size: 1.3rem; flex-shrink: 0; }
.rn-headtext { flex: 1; min-width: 0; }
.rn-title { font-size: 1.15rem; font-weight: 700; margin: 0; line-height: 1.25; }
.rn-sub { font-size: 0.78rem; color: var(--text-secondary); }
.rn-done { color: var(--tag-color); font-size: 1.45rem; display: flex; flex-shrink: 0; }
.rn-stats { display: flex; flex-wrap: wrap; gap: 10px; padding: 14px 16px; }
.rn-stat { flex: 1; min-width: 86px; background: var(--surface-2); border: 1px solid var(--border-color); border-radius: var(--radius-sm); padding: 10px 12px; display: flex; flex-direction: column; gap: 3px; }
.rn-val { display: flex; align-items: baseline; gap: 2px; }
.rn-num { font-family: var(--font-mono); font-size: 1.3rem; font-weight: 700; line-height: 1.05; color: var(--text-color); }
.rn-num-sm { font-size: 1.02rem; }
.rn-unit { font-size: 0.72rem; color: var(--text-muted); font-weight: 500; }
.rn-lbl { font-size: 0.72rem; color: var(--text-muted);  }
.rn-stat-pace { cursor: help; }
.rn-stat-pace.basis-goal .rn-num { color: var(--primary-color); }
.rn-stat-pace.basis-planned .rn-num { color: var(--text-secondary); font-size: 0.9rem; }
.rn-plan { padding: 2px 16px 16px; }
.rn-plan-h { font-size: 0.74rem;  color: var(--text-muted); font-weight: 600; }
.rn-steps { margin: 9px 0 0; padding-left: 0; list-style: none; display: flex; flex-direction: column; gap: 8px; }
.rn-steps li { position: relative; padding-left: 18px; font-size: 0.85rem; color: var(--text-secondary); line-height: 1.45; }
.rn-steps li::before { content: ''; position: absolute; left: 4px; top: 8px; width: 6px; height: 6px; border-radius: 50%; background: var(--tag-color); }

.modal-actions { margin-top: 22px; display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
@media (max-width: 600px) { .modal-actions { flex-direction: column-reverse; } .modal-actions .action-button { width: 100%; justify-content: center; } }
.delete-button { border-color: var(--danger-soft); color: var(--danger-color); margin-right: auto; }
.delete-button:hover:not(:disabled) { background: var(--danger-color); border-color: var(--danger-color); color: #fff; }

button:disabled { opacity: 0.5; cursor: not-allowed; }
</style>
