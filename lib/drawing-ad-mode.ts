export type DrawingAdMode = 'rewarded' | 'interstitial' | 'none';
export type DrawingAdPlacement = 'event_drawing_reward' | 'mystery_drawing_reward' | 'new_drawing_reward';

export function resolveDrawingAdMode(rows: unknown): DrawingAdMode {
  const row: unknown = Array.isArray(rows) ? rows[0] : undefined;
  if (!row || typeof row !== 'object') return 'none';
  const flags = row as { enabled?: unknown; rewarded?: unknown; interstitial?: unknown };
  if (flags.enabled !== true) return 'none';
  if (!('rewarded' in flags) && !('interstitial' in flags)) return 'rewarded';
  if (flags.rewarded === true) return 'rewarded';
  return flags.interstitial === true ? 'interstitial' : 'none';
}
