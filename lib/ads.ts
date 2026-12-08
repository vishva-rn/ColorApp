import { Platform } from 'react-native';
import { fetchAdSettings } from './ad-settings';
import { initializeGoogleAds, showGoogleAppOpen, showGoogleInterstitial, showGoogleReward, waitForGoogleAppOpen } from './google-ads';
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
    console.info('[Ads] Settings fetched; starting ad preloads', { provider });
    if (provider === 'google') await initializeGoogleAds(settings.units);
    else await max.initializeMaxAds(settings.units);
  })().catch((error: unknown) => {
    console.warn('[Ads] Initialization failed', error);
    initialization = undefined;
  });
  return initialization;
}

export async function maybeShowInterstitial(placement: 'drawing_open' | 'drawing_complete') {
  if (provider === 'applovin') return max.maybeShowInterstitial(placement);
  if (provider !== 'google') return;
  if (placement === 'drawing_open' && ++drawingOpens < 3) return;
  if (Date.now() - lastInterstitial < 120_000) return;
  await showGoogleInterstitial(() => {
    drawingOpens = 0;
    lastInterstitial = Date.now();
  }, placement);
}

export function showHintReward(placement = 'extra_hint') {
  if (provider === 'applovin') return max.showHintReward(placement);
  if (provider === 'google') return showGoogleReward(placement);
  return Promise.resolve('unavailable' as const);
}

export async function maybeShowStartupAd() {
  if (startupAdAttempted) return;
  startupAdAttempted = true;
  // Startup navigation can finish before settings/SDK initialization does.
  // Keep the splash bounded while giving the preloaded app-open ad a chance.
  await Promise.race([
    (async () => {
      await initializeAds();
      if (provider === 'google') await waitForGoogleAppOpen();
    })(),
    new Promise<void>((resolve) => setTimeout(resolve, 4_000)),
  ]);
  if (provider === 'google') await showGoogleAppOpen();
}
