import { useSyncExternalStore } from 'react';
import { AppState, Platform, TurboModuleRegistry } from 'react-native';
import type { AdDisplayFailedInfo, AdLoadFailedInfo } from 'react-native-applovin-max';
import type { DrawingAdPlacement } from './drawing-ad-mode';
import type { AdUnits } from './ad-settings';
import { beginAdLoader } from './ad-loader';
import { trackEvent } from './rybbit';

type MaxSdk = typeof import('react-native-applovin-max');
type Placement = 'drawing_open' | 'drawing_complete' | 'drawing_complete_back' | 'drawing_save' | DrawingAdPlacement;

const APPLOVIN_SDK_KEY = 'W47oV8VE8nU_o-1oBwWB00-8zeTa7o4nJ6nhx9zSIou8leIb3t0r02NJgHiVZaaVdQ7z1JN2qWG0zTuhPVxU-S';
const OPENS_PER_AD = 3;
const INTERSTITIAL_COOLDOWN_MS = 120_000;
const INTERSTITIAL_LOAD_WAIT_MS = 6_000;
const REWARD_LOAD_WAIT_MS = 10_000;
let ready: { sdk: MaxSdk; units: AdUnits } | null = null;
let initialization: Promise<void> | undefined;
let drawingOpens = 0;
let lastInterstitial = -Infinity;
let fullscreenBusy = false;
const listeners = new Set<() => void>();

export function logMaxAds(event: string, details?: Record<string, unknown>) {
  console.info(`[MAX Ads] ${event}`, details ?? {});
}

export function logMaxAdFailure(
  format: string,
  event: string,
  error: AdLoadFailedInfo | AdDisplayFailedInfo,
  details?: Record<string, unknown>,
) {
  logMaxAds(`${format} ${event}`, {
    ...details,
    adUnitId: error.adUnitId,
    code: error.code,
    message: error.message,
    networkCode: error.mediatedNetworkErrorCode,
    networkMessage: error.mediatedNetworkErrorMessage,
  });
}

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useMaxAds() {
  return useSyncExternalStore(subscribe, () => ready, () => null);
}

function preloadFullscreen(format: 'interstitial' | 'rewarded', max: MaxSdk, adUnitId: string) {
  const ad = format === 'interstitial' ? max.InterstitialAd : max.RewardedAd;
  return (reason: 'on demand') => {
    logMaxAds(`${format} preload requested`, { adUnitId, reason });
    ad.loadAd(adUnitId);
  };
}

/** Not loaded yet? Request it now and poll (bounded) while a loader shows; resolves to whether it can be shown. */
async function ensureMaxAdReady(
  format: 'interstitial' | 'rewarded',
  isReady: () => Promise<boolean>,
  load: () => void,
  waitMs: number,
  loader: boolean,
): Promise<boolean> {
  let ok = await isReady();
  logMaxAds(`${format} readiness checked`, { ready: ok });
  if (ok) return true;
  const endLoader = loader ? beginAdLoader() : undefined;
  try {
    load();
    const deadline = Date.now() + waitMs;
    while (!ok && Date.now() < deadline && AppState.currentState === 'active') {
      await new Promise<void>((resolve) => setTimeout(resolve, 300));
      ok = await isReady();
    }
    logMaxAds(`${format} on-demand load finished`, { ready: ok });
    return ok;
  } finally {
    endLoader?.();
  }
}

export function initializeMaxAds(units: AdUnits) {
  if (initialization) return initialization;
  const key = process.env.EXPO_PUBLIC_APPLOVIN_SDK_KEY?.trim() || APPLOVIN_SDK_KEY;
  if (!TurboModuleRegistry.get('AppLovinMAX')) {
    logMaxAds('Native SDK missing from this build', { platform: Platform.OS });
    return;
  }

  const { interstitial, rewarded } = units;
  initialization = (async () => {
    logMaxAds('Initializing SDK', { platform: Platform.OS });
    const max = await import('react-native-applovin-max');
    const testDevices = process.env.EXPO_PUBLIC_APPLOVIN_TEST_DEVICE_IDS?.split(',').map((id) => id.trim()).filter(Boolean);
    if (testDevices?.length) max.default.setTestDeviceAdvertisingIds(testDevices);
    await max.default.initialize(key);
    logMaxAds('SDK initialized');

    for (const [format, ad, id] of [
      ['interstitial', max.InterstitialAd, interstitial],
      ['rewarded', max.RewardedAd, rewarded],
    ] as const) {
      // No startup preload and no reload after a show: the ad is requested on demand (ensureMaxAdReady).
      ad.addAdLoadedEventListener(({ adUnitId, networkName }) => {
        if (adUnitId === id) logMaxAds(`${format} ready`, { adUnitId, networkName });
      });
      ad.addAdLoadFailedEventListener((error) => {
        if (error.adUnitId !== id) return;
        logMaxAdFailure(format, 'load failed', error);
      });
    }
    ready = { sdk: max, units };
    notifyListeners();
  })().catch((error: unknown) => {
    logMaxAds('SDK initialization failed', { error });
    initialization = undefined;
  });
  return initialization;
}

export async function maybeShowInterstitial(placement: Placement): Promise<boolean> {
  let shown = false;
  if (placement === 'drawing_open') {
    drawingOpens = Math.min(drawingOpens + 1, OPENS_PER_AD);
    if (drawingOpens < OPENS_PER_AD) {
      logMaxAds('interstitial skipped', { placement, reason: 'drawing count', opens: drawingOpens, required: OPENS_PER_AD });
      return false;
    }
  }
  if (!ready || fullscreenBusy || AppState.currentState !== 'active') {
    logMaxAds('interstitial skipped', { placement, sdkReady: Boolean(ready), fullscreenBusy, appState: AppState.currentState });
    return false;
  }
  if (placement === 'drawing_open' && Date.now() - lastInterstitial < INTERSTITIAL_COOLDOWN_MS) {
    logMaxAds('interstitial skipped', { placement, reason: 'cooldown' });
    return false;
  }

  const { sdk, units } = ready;
  const { InterstitialAd } = sdk;
  const id = units.interstitial;
  const reload = preloadFullscreen('interstitial', sdk, id);
  fullscreenBusy = true;
  try {
    const ready = await ensureMaxAdReady('interstitial', () => InterstitialAd.isAdReady(id), () => reload('on demand'), INTERSTITIAL_LOAD_WAIT_MS, placement !== 'drawing_open');
    if (!ready || AppState.currentState !== 'active') return false;
    await new Promise<void>((resolve) => {
      function finish() {
        clearTimeout(startTimer);
        InterstitialAd.removeAdDisplayedEventListener();
        InterstitialAd.removeAdHiddenEventListener();
        InterstitialAd.removeAdFailedToDisplayEventListener();
        resolve();
      }

      const startTimer = setTimeout(() => {
        logMaxAds('interstitial display timed out', { placement });
        finish();
      }, 4_000);
      InterstitialAd.addAdDisplayedEventListener(({ adUnitId }) => {
        if (adUnitId !== id) return;
        logMaxAds('interstitial displayed', { placement });
        trackEvent('ad_impression', { provider: 'applovin', format: 'interstitial', placement });
        clearTimeout(startTimer);
        shown = true;
        drawingOpens = 0;
        lastInterstitial = Date.now();
      });
      InterstitialAd.addAdHiddenEventListener(({ adUnitId }) => { if (adUnitId === id) finish(); });
      InterstitialAd.addAdFailedToDisplayEventListener((error) => {
        if (error.adUnitId !== id) return;
        logMaxAdFailure('interstitial', 'display failed', error);
        finish();
      });
      try {
        InterstitialAd.showAd(id, placement);
      } catch (error) {
        logMaxAds('interstitial show error', { placement, error });
        finish();
      }
    });
  } catch (error) {
    logMaxAds('interstitial error', { placement, error });
  } finally {
    fullscreenBusy = false;
  }
  return shown;
}

export async function showHintReward(placement = 'extra_hint'): Promise<'earned' | 'dismissed' | 'unavailable'> {
  if (!ready || fullscreenBusy || AppState.currentState !== 'active') {
    logMaxAds('rewarded skipped', { sdkReady: Boolean(ready), fullscreenBusy, appState: AppState.currentState });
    return 'unavailable';
  }
  const { sdk, units } = ready;
  const { RewardedAd } = sdk;
  const id = units.rewarded;
  const reload = preloadFullscreen('rewarded', sdk, id);
  fullscreenBusy = true;
  try {
    const ready = await ensureMaxAdReady('rewarded', () => RewardedAd.isAdReady(id), () => reload('on demand'), REWARD_LOAD_WAIT_MS, true);
    if (!ready || AppState.currentState !== 'active') return 'unavailable';
    return await new Promise((resolve) => {
      let earned = false;
      function finish(result: 'earned' | 'dismissed' | 'unavailable') {
        clearTimeout(startTimer);
        RewardedAd.removeAdDisplayedEventListener();
        RewardedAd.removeAdReceivedRewardEventListener();
        RewardedAd.removeAdHiddenEventListener();
        RewardedAd.removeAdFailedToDisplayEventListener();
        logMaxAds('rewarded finished', { result });
        resolve(result);
      }

      const startTimer = setTimeout(() => {
        logMaxAds('rewarded display timed out', { adUnitId: id });
        finish('unavailable');
      }, 4_000);
      RewardedAd.addAdDisplayedEventListener(({ adUnitId }) => {
        if (adUnitId !== id) return;
        logMaxAds('rewarded displayed', { adUnitId });
        trackEvent('ad_impression', { provider: 'applovin', format: 'rewarded', placement });
        clearTimeout(startTimer);
      });
      RewardedAd.addAdReceivedRewardEventListener(({ adUnitId }) => {
        if (adUnitId !== id) return;
        earned = true;
        trackEvent('ad_reward_granted', { provider: 'applovin', format: 'rewarded', placement });
      });
      RewardedAd.addAdHiddenEventListener(({ adUnitId }) => { if (adUnitId === id) finish(earned ? 'earned' : 'dismissed'); });
      RewardedAd.addAdFailedToDisplayEventListener((error) => {
        if (error.adUnitId !== id) return;
        logMaxAdFailure('rewarded', 'display failed', error);
        finish('unavailable');
      });
      try {
        RewardedAd.showAd(id, placement);
      } catch (error) {
        logMaxAds('rewarded show error', { error });
        finish('unavailable');
      }
    });
  } catch (error) {
    logMaxAds('rewarded error', { error });
    return 'unavailable';
  } finally {
    fullscreenBusy = false;
  }
}
