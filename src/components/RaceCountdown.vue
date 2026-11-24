<template>
  <!-- A pill in the top bar: the next race and how far off it is. The races
       after it ride along in the tooltip. -->
  <router-link v-if="nextRace" to="/goals" class="race-pill" :class="{ urgent: isUrgent }" :title="tooltip">
    <n-icon :component="FlagOutline" class="race-flag" />
    <span class="race-name">{{ nextRace.name }}</span>
    <span class="race-count">
      {{ daysRemaining === 0 ? 'Today' : daysRemaining === 1 ? 'Tomorrow' : `${daysRemaining} days` }}
    </span>
  </router-link>
</template>

<script setup lang="ts">
import { ref, onMounted, computed, onUnmounted } from 'vue';
import { NIcon } from 'naive-ui';
import { FlagOutline } from '@vicons/ionicons5';
import { db } from '@/db';
import type { RaceGoal } from '@/types';
import { differenceInCalendarDays, differenceInSeconds, parseISO, startOfDay, addHours, format } from 'date-fns';

const raceGoals = ref<RaceGoal[]>([]);
const currentTime = ref(new Date());
let timer: any = null;

const fetchRaceGoals = async () => {
  try {
    const goals = await db.getRaceGoals();
    raceGoals.value = goals;
  } catch (error) {
    console.error('Failed to fetch race goals:', error);
  }
};

const upcomingRaces = computed(() => {
  return raceGoals.value
    .filter(goal => {
      const raceDate = addHours(startOfDay(parseISO(goal.date)), 12);
      return raceDate > currentTime.value;
    })
    .sort((a, b) => parseISO(a.date).getTime() - parseISO(b.date).getTime());
});

const nextRace = computed(() => upcomingRaces.value[0]);
const followingRaces = computed(() => upcomingRaces.value.slice(1, 4));
const tooltip = computed(() => {
  if (!nextRace.value) return '';
  const head = `Next race: ${nextRace.value.name} · ${formatDateShort(nextRace.value.date)}`;
  return followingRaces.value.length
    ? `${head}
Then: ${followingRaces.value.map(r => `${r.name} · ${formatDateShort(r.date)}`).join(', ')}`
    : head;
});

const daysRemaining = computed(() => {
  if (!nextRace.value) return 0;
  // Calendar days, not 24-hour blocks: a race tomorrow morning is "tomorrow",
  // not "in 0 days".
  return Math.max(0, differenceInCalendarDays(parseISO(nextRace.value.date), startOfDay(currentTime.value)));
});

const isUrgent = computed(() => {
  if (!nextRace.value) return false;
  const targetDate = addHours(startOfDay(parseISO(nextRace.value.date)), 12);
  const totalSeconds = differenceInSeconds(targetDate, currentTime.value);
  return totalSeconds > 0 && totalSeconds < (7 * 24 * 3600); // Less than 7 days
});

const formatDateShort = (dateStr: string) => {
  return format(parseISO(dateStr), 'd MMM');
};

onMounted(() => {
  fetchRaceGoals();
  window.addEventListener('race-goals-updated', fetchRaceGoals);
  // The bar only renders whole days; a minute is fine to catch midnight rollover.
  timer = setInterval(() => {
    currentTime.value = new Date();
  }, 60_000);
});

onUnmounted(() => {
  window.removeEventListener('race-goals-updated', fetchRaceGoals);
  if (timer) clearInterval(timer);
});
</script>

<style scoped>
.race-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 4px 0 10px;
  min-width: 0;
  border: 1px solid var(--border-color);
  border-radius: 999px;
  background: var(--surface-color);
  color: var(--text-secondary);
  font-size: 0.8rem;
  text-decoration: none;
  transition: border-color 0.15s;
}
.race-pill:hover { border-color: var(--border-strong); }
.race-flag { color: var(--primary-color); font-size: 0.95rem; flex-shrink: 0; }
.race-name { font-weight: 600; color: var(--text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 180px; }
.race-count {
  font-weight: 600; color: var(--primary-color); background: var(--primary-soft);
  padding: 3px 9px; border-radius: 999px; white-space: nowrap;
}
.race-pill.urgent .race-flag,
.race-pill.urgent .race-count { color: var(--danger-color); }
.race-pill.urgent .race-count { background: var(--danger-soft); }

@media (max-width: 768px) {
  .race-name { display: none; }
  .race-pill { padding: 0 4px 0 9px; }
}
</style>
