import { useSyncExternalStore } from 'react';
import { AppState, Platform, TurboModuleRegistry } from 'react-native';
import type { AdDisplayFailedInfo, AdLoadFailedInfo } from 'react-native-applovin-max';

type MaxSdk = typeof import('react-native-applovin-max');
type Placement = 'drawing_open' | 'drawing_complete';

const units = Platform.select({
  ios: { banner: '7f52018f5956848b', interstitial: '891fd5119517c2ff', rewarded: '366f953240c1a0d1' },
  android: { banner: '7f197e7357403506', interstitial: '24a0e175a2a2cbae', rewarded: '17d77e1933c68a2d' },
});

const APPLOVIN_SDK_KEY = 'W47oV8VE8nU_o-1oBwWB00-8zeTa7o4nJ6nhx9zSIou8leIb3t0r02NJgHiVZaaVdQ7z1JN2qWG0zTuhPVxU-S';
const OPENS_PER_AD = 3;
const INTERSTITIAL_COOLDOWN_MS = 120_000;
const LOAD_RETRY_MS = 30_000;
let sdk: MaxSdk | null = null;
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
  return useSyncExternalStore(subscribe, () => sdk, () => null);
}

function preloadFullscreen(format: 'interstitial' | 'rewarded', max: MaxSdk, adUnitId: string) {
  const ad = format === 'interstitial' ? max.InterstitialAd : max.RewardedAd;
  return (reason: 'startup' | 'retry' | 'after show') => {
    logMaxAds(`${format} preload requested`, { adUnitId, reason });
    ad.loadAd(adUnitId);
  };
}

export function initializeMaxAds() {
  if (initialization) return initialization;
  if (!units) {
    logMaxAds('SDK unavailable on this platform', { platform: Platform.OS });
    return;
  }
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
      const load = preloadFullscreen(format, max, id);
      ad.addAdLoadedEventListener(({ adUnitId, networkName }) => {
        if (adUnitId === id) logMaxAds(`${format} ready`, { adUnitId, networkName });
      });
      ad.addAdLoadFailedEventListener((error) => {
        if (error.adUnitId !== id) return;
        logMaxAdFailure(format, 'load failed', error);
        setTimeout(() => load('retry'), LOAD_RETRY_MS);
      });
      load('startup');
    }
    sdk = max;
    notifyListeners();
  })().catch((error: unknown) => {
    logMaxAds('SDK initialization failed', { error });
    initialization = undefined;
  });
  return initialization;
}

export const maxBannerUnit = units?.banner;

export async function maybeShowInterstitial(placement: Placement) {
  if (placement === 'drawing_open') {
    drawingOpens = Math.min(drawingOpens + 1, OPENS_PER_AD);
    if (drawingOpens < OPENS_PER_AD) {
      logMaxAds('interstitial skipped', { placement, reason: 'drawing count', opens: drawingOpens, required: OPENS_PER_AD });
      return;
    }
  }
  if (!sdk || !units || fullscreenBusy || AppState.currentState !== 'active') {
    logMaxAds('interstitial skipped', { placement, sdkReady: Boolean(sdk), fullscreenBusy, appState: AppState.currentState });
    return;
  }
  if (Date.now() - lastInterstitial < INTERSTITIAL_COOLDOWN_MS) {
    logMaxAds('interstitial skipped', { placement, reason: 'cooldown' });
    return;
  }

  const { InterstitialAd } = sdk;
  const id = units.interstitial;
  const reload = preloadFullscreen('interstitial', sdk, id);
  fullscreenBusy = true;
  try {
    const ready = await InterstitialAd.isAdReady(id);
    logMaxAds('interstitial readiness checked', { adUnitId: id, placement, ready });
    if (!ready || AppState.currentState !== 'active') return;
    await new Promise<void>((resolve) => {
      function finish() {
        clearTimeout(startTimer);
        InterstitialAd.removeAdDisplayedEventListener();
        InterstitialAd.removeAdHiddenEventListener();
        InterstitialAd.removeAdFailedToDisplayEventListener();
        resolve();
        reload('after show');
      }

      const startTimer = setTimeout(() => {
        logMaxAds('interstitial display timed out', { placement });
        finish();
      }, 4_000);
      InterstitialAd.addAdDisplayedEventListener(({ adUnitId }) => {
        if (adUnitId !== id) return;
        logMaxAds('interstitial displayed', { placement });
        clearTimeout(startTimer);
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
}

export async function showHintReward(): Promise<'earned' | 'dismissed' | 'unavailable'> {
  if (!sdk || !units || fullscreenBusy || AppState.currentState !== 'active') {
    logMaxAds('rewarded skipped', { sdkReady: Boolean(sdk), fullscreenBusy, appState: AppState.currentState });
    return 'unavailable';
  }
  const { RewardedAd } = sdk;
  const id = units.rewarded;
  const reload = preloadFullscreen('rewarded', sdk, id);
  fullscreenBusy = true;
  try {
    const ready = await RewardedAd.isAdReady(id);
    logMaxAds('rewarded readiness checked', { adUnitId: id, ready });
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
        reload('after show');
      }

      const startTimer = setTimeout(() => {
        logMaxAds('rewarded display timed out', { adUnitId: id });
        finish('unavailable');
      }, 4_000);
      RewardedAd.addAdDisplayedEventListener(({ adUnitId }) => {
        if (adUnitId !== id) return;
        logMaxAds('rewarded displayed', { adUnitId });
        clearTimeout(startTimer);
      });
      RewardedAd.addAdReceivedRewardEventListener(({ adUnitId }) => { if (adUnitId === id) earned = true; });
      RewardedAd.addAdHiddenEventListener(({ adUnitId }) => { if (adUnitId === id) finish(earned ? 'earned' : 'dismissed'); });
      RewardedAd.addAdFailedToDisplayEventListener((error) => {
        if (error.adUnitId !== id) return;
        logMaxAdFailure('rewarded', 'display failed', error);
        finish('unavailable');
      });
      try {
        RewardedAd.showAd(id, 'extra_hint');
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
