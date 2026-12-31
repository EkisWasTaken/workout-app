import type { TrainingLoad } from './progress'

/** Training status in words, and what to do about it this week. */
export const FORM_STATUS: Record<TrainingLoad['formLabel'], { word: string; advice: string; short: string }> = {
	fresh: { word: 'Fresh', advice: 'You are rested. A good week to test yourself or race.', short: 'Good time to race or test' },
	neutral: { word: 'Balanced', advice: 'Training enough to build, recovered enough to absorb it. Keep going.', short: 'Building and recovering' },
	building: { word: 'Building', advice: 'You are carrying fatigue on purpose. That builds fitness, but plan an easier week soon.', short: 'Plan an easier week soon' },
	strained: { word: 'Overreaching', advice: 'Fatigue is well ahead of fitness. Take a few easy days before the next hard session.', short: 'Take a few easy days' },
}
