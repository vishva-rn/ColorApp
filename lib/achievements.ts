import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import { loadDailyCompletionDays, localDateKey } from './daily-streak';
import type { NumberArt } from './number-art';
import { loadProgress } from './number-progress';

const STORAGE_KEY = 'coloring-achievements-v1.json';
const DAY_MS = 24 * 60 * 60 * 1000;

type ColoringActivity = {
  days: string[];
  completedIds: string[];
  focused: boolean;
  fast: boolean;
};

function readActivity(): ColoringActivity {
  try {
    const file = Platform.OS === 'web' ? null : new File(Paths.document, STORAGE_KEY);
    const raw = file ? (file.exists ? file.textSync() : null) : globalThis.localStorage?.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as ColoringActivity;
  } catch {
    // Treat unavailable local history as a fresh install.
  }
  return { days: [], completedIds: [], focused: false, fast: false };
}

export function recordColoringActivity(drawingId: string, date: Date, completion?: {
  focused: boolean;
  fast: boolean;
}) {
  const activity = readActivity();
  const day = localDateKey(date);
  const newDay = !activity.days.includes(day);
  const newCompletion = completion && !activity.completedIds.includes(drawingId);
  const focused = activity.focused || completion?.focused === true;
  const fast = activity.fast || completion?.fast === true;
  if (!newDay && !newCompletion && focused === activity.focused && fast === activity.fast) return;

  if (newDay) activity.days.push(day);
  if (newCompletion) activity.completedIds.push(drawingId);
  const raw = JSON.stringify({ ...activity, focused, fast });
  if (Platform.OS === 'web') {
    globalThis.localStorage.setItem(STORAGE_KEY, raw);
  } else {
    const file = new File(Paths.document, STORAGE_KEY);
    if (!file.exists) file.create();
    file.write(raw);
  }
}

export function loadAchievementStats(savedDrawings: NumberArt[]) {
  const activity = readActivity();
  const days = new Set([...activity.days, ...loadDailyCompletionDays()]);
  const completed = new Set(activity.completedIds);
  const progress = loadProgress();

  // Include completed drawings that were saved before achievements were added.
  for (const drawing of savedDrawings) {
    if (completed.has(drawing.id) || !progress[drawing.id]?.length || !drawing.regions.length) continue;
    const filled = new Set(progress[drawing.id]);
    if (drawing.regions.every(({ id }) => filled.has(id))) completed.add(drawing.id);
  }

  let longestStreak = 0;
  let streak = 0;
  let previous = -Infinity;
  // Date-only keys avoid losing a day to daylight saving time changes.
  for (const day of [...days].sort()) {
    const current = Date.parse(day);
    if (!Number.isFinite(current)) continue;
    streak = current - previous === DAY_MS ? streak + 1 : 1;
    longestStreak = Math.max(longestStreak, streak);
    previous = current;
  }

  return {
    coloredDays: days.size,
    longestStreak,
    completed: completed.size,
    focused: activity.focused,
    fast: activity.fast,
  };
}
