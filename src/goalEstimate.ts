/** The goal the climb is about and how fast you'd race it today, shared by every card that shows it. */
import { computed, ref } from 'vue'
import { format } from 'date-fns'
import { currentVdot, fitnessLine } from './fitness'
import { activities, hrSettings, today } from './stats'
import { targets } from './settings'
import { aerobicPacePoints } from './utils/progress'
import { estimatedFitness, pickMainGoal } from './utils/home'
import { raceTimeOnCourse } from './utils/vdot'

const KEY = 'homeGoal'
const read = () => { try { return localStorage.getItem(KEY) } catch { return null } }
const chosen = ref<string | null>(read())
export function chooseGoal(key: string) {
	chosen.value = key
	try { localStorage.setItem(KEY, key) } catch { /* storage blocked */ }
}

export const goal = computed(() => pickMainGoal(targets.value, format(today.value, 'yyyy-MM-dd'), chosen.value))

/** Steady runs rescaled to one heart rate. */
export const pacePoints = computed(() => aerobicPacePoints(activities.value, hrSettings.value.maxHR, hrSettings.value.restHR))

/** Fitness that moves with every steady run, anchored on your hard efforts. */
export const estimate = computed(() => estimatedFitness(fitnessLine.value, pacePoints.value))
export const nowVdot = computed(() => estimate.value[estimate.value.length - 1]?.y ?? currentVdot.value)

export const timeAt = (vdot: number) => raceTimeOnCourse(vdot, goal.value!.distanceM, goal.value!.terrainFactor)
export const nowSecs = computed(() => (goal.value && nowVdot.value !== null ? timeAt(nowVdot.value) : null))
export const gapSecs = computed(() => (nowSecs.value === null || !goal.value ? null : nowSecs.value - goal.value.goalTimeSecs))
