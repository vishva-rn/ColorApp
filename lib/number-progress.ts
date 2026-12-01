import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

export type ArtProgress = Record<string, string[]>;
export const FREE_HINTS = 3;
const PROGRESS_KEY = 'color-by-number-v1';
const LEGACY_HINTS_KEY = 'color-by-number-hints-v1';
const HINTS_KEY = 'color-by-number-hints-v2';

function readEntries(key: string): [string, unknown][] {
  try {
    const file = Platform.OS === 'web' ? null : new File(Paths.document, `${key}.json`);
    const raw = file ? (file.exists ? file.textSync() : '{}') : globalThis.localStorage?.getItem(key) ?? '{}';
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return [];
    return Object.entries(data);
  } catch {
    return [];
  }
}

function writeRecord(key: string, data: Record<string, string[] | number>) {
  if (Platform.OS === 'web') {
    globalThis.localStorage.setItem(key, JSON.stringify(data));
    return;
  }
  const file = new File(Paths.document, `${key}.json`);
  if (!file.exists) file.create({ intermediates: true });
  file.write(JSON.stringify(data));
}

export function loadProgress(): ArtProgress {
  return Object.fromEntries(readEntries(PROGRESS_KEY).filter((entry): entry is [string, string[]] => (
    Array.isArray(entry[1]) && entry[1].every((id) => typeof id === 'string')
  )));
}

export function saveProgress(id: string, regions: string[]) {
  writeRecord(PROGRESS_KEY, { ...loadProgress(), [id]: regions });
}

function isHintUseCount(count: unknown): count is number {
  return typeof count === 'number' && Number.isInteger(count) && count >= 0 && count <= FREE_HINTS;
}

export function loadHintsRemaining() {
  const used = readEntries(HINTS_KEY).find(([key]) => key === 'used')?.[1];
  if (isHintUseCount(used)) return FREE_HINTS - used;

  // Carry forward free hints spent before the balance was shared across drawings.
  let remaining = FREE_HINTS;
  for (const [, count] of readEntries(LEGACY_HINTS_KEY)) {
    if (isHintUseCount(count)) remaining -= count;
    if (remaining <= 0) return 0;
  }
  return remaining;
}

export function spendDrawingHint() {
  const remaining = loadHintsRemaining();
  if (remaining === 0) return { applied: false, remaining };

  writeRecord(HINTS_KEY, { used: FREE_HINTS - remaining + 1 });
  return { applied: true, remaining: remaining - 1 };
}
