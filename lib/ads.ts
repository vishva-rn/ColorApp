import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { DrawingAdPlacement } from './drawing-ad-mode';
import { fetchAdPlacement } from './ad-placements';
import { fetchAdSettings } from './ad-settings';
import { initializeGoogleAds, showGoogleAppOpen, showGoogleInterstitial, showGoogleReward } from './google-ads';
import * as max from './max-ads';

let provider: 'google' | 'applovin' | undefined;
let initialization: Promise<void> | undefined;
let startupAdAttempted = false;
let drawingOpens = 0;
let lastInterstitial = -Infinity;

export function initializeAds() {
  const platform = Platform.OS;
  if (platform !== 'ios' && platform !== 'android') return;
  initialization ??= (async () => {
    // Both native platforms use Google demo units in debug, without remote config.
    if (__DEV__) {
      provider = 'google';
      await initializeGoogleAds();
      return;
    }
    const settings = await fetchAdSettings(platform);
    if (!settings) {
      initialization = undefined;
      return;
    }
    provider = settings.provider;
    console.info('[Ads] Settings fetched; ads will load on demand (no preload)', { provider });
    if (provider === 'google') await initializeGoogleAds(settings.units);
    else await max.initializeMaxAds(settings.units);
  })().catch((error: unknown) => {
    console.warn('[Ads] Initialization failed', error);
    initialization = undefined;
  });
  return initialization;
}

type InterstitialPlacement = 'drawing_open' | 'drawing_complete' | 'drawing_complete_back' | 'drawing_save' | DrawingAdPlacement;

async function showInterstitialNow(placement: InterstitialPlacement): Promise<boolean> {
  if (provider === 'applovin') return max.maybeShowInterstitial(placement);
  if (provider !== 'google') return false;
  if (placement === 'drawing_open' && ++drawingOpens < 3) return false;
  if (placement === 'drawing_open' && Date.now() - lastInterstitial < 120_000) return false;
  const result = await showGoogleInterstitial(() => {
    drawingOpens = 0;
    lastInterstitial = Date.now();
  }, placement, placement !== 'drawing_open'); // the drawing screen already shows its own loading view
  return result !== 'unavailable';
}

/**
 * Drawing-complete rule: ad on the 1st completion ever, then after every 2 more
 * (completions 1, 3, 5, 7 ...). The count is saved on the phone so it survives restarts.
 * If the ad could not load, the count is kept so the next completion tries again.
 */
const COMPLETION_KEY = 'ads.drawingCompletionCount';

/**
 * Fixed drawing-complete pattern, by completion number only:
 * ad on completion 1, 3, 5, 7 ... (first one, then every 2 completions).
 * No cooldown, no carry-over: the count always advances, whether or not the ad loaded.
 */
export async function maybeShowInterstitial(placement: InterstitialPlacement) {
  await showInterstitialNow(placement);
}

/** Counts ONE completion and returns whether it gets ads (completion 1, 3, 5 ... and Supabase flag on). */
export async function decideCompletionAds(): Promise<boolean> {
  const count = (Number(await AsyncStorage.getItem(COMPLETION_KEY).catch(() => null)) || 0) + 1;
  await AsyncStorage.setItem(COMPLETION_KEY, String(count)).catch(() => {});
  const due = count % 2 === 1;
  // Supabase ad_placements: placement 'drawing_complete_interstitial' (true/false per platform).
  const enabled = due && await fetchAdPlacement('drawing_complete_interstitial');
  console.info('[Ads] drawing_complete', { completion: count, due, enabled });
  return enabled;
}

export async function showDrawingCardInterstitial(placement: DrawingAdPlacement) {
  await initializeAds();
  await showInterstitialNow(placement);
}

export function showHintReward(placement = 'extra_hint') {
  if (provider === 'applovin') return max.showHintReward(placement);
  if (provider === 'google') return showGoogleReward(placement);
  return Promise.resolve('unavailable' as const);
}

export async function maybeShowStartupAd() {
  if (startupAdAttempted) return;
  startupAdAttempted = true;
  // No ad is preloaded: wait (bounded) for the SDK to initialise, then the app-open ad loads on demand
  // (its own 4 s limit) behind the "Loading ad..." loader.
  await Promise.race([
    Promise.resolve(initializeAds()),
    new Promise<void>((resolve) => setTimeout(resolve, 4_000)),
  ]);
  if (provider === 'google') await showGoogleAppOpen();
}
