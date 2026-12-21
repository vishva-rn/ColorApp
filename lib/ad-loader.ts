import { useSyncExternalStore } from 'react';

/**
 * Tracks "an ad is being loaded right now" so one overlay (components/ad-loading-overlay.tsx) can show a loader.
 * The overlay only appears if loading takes longer than SHOW_DELAY_MS, so fast loads never flash a spinner.
 */
const SHOW_DELAY_MS = 250;
const listeners = new Set<() => void>();
let visibleCount = 0;

function emit() {
  listeners.forEach((listener) => listener());
}

/** Call when an on-demand ad load starts; call the returned function when it ends (safe to call more than once). */
export function beginAdLoader(): () => void {
  let shown = false;
  let ended = false;
  const timer = setTimeout(() => {
    if (ended) return;
    shown = true;
    visibleCount += 1;
    emit();
  }, SHOW_DELAY_MS);
  return () => {
    if (ended) return;
    ended = true;
    clearTimeout(timer);
    if (shown) {
      visibleCount -= 1;
      emit();
    }
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useAdLoading(): boolean {
  return useSyncExternalStore(subscribe, () => visibleCount > 0, () => false);
}
