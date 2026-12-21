import { useSyncExternalStore } from 'react';
import { AppState, TurboModuleRegistry } from 'react-native';
import type { AdEventType, AppOpenAd, InterstitialAd, RewardedAd } from 'react-native-google-mobile-ads';
import type { AdUnits } from './ad-settings';
import { beginAdLoader } from './ad-loader';
import { trackEvent } from './rybbit';

type GoogleSdk = typeof import('react-native-google-mobile-ads');
type FullscreenAd = Pick<InterstitialAd, 'loaded' | 'load' | 'show'> & {
  addAdEventListener(
    event: AdEventType.ERROR | AdEventType.OPENED | AdEventType.CLOSED | AdEventType.IMPRESSION,
    listener: (error?: Error) => void,
  ): () => void;
};
export const googleRequestOptions = { requestNonPersonalizedAdsOnly: true };

let ready: {
  sdk: GoogleSdk;
  bannerId: string;
  interstitial: InterstitialAd;
  rewarded: RewardedAd;
  appOpen?: AppOpenAd;
} | null = null;
const listeners = new Set<() => void>();
let busy = false;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useGoogleAds() {
  return useSyncExternalStore(subscribe, () => ready, () => null);
}

export async function initializeGoogleAds(units?: AdUnits) {
  if (ready) return;
  if (!TurboModuleRegistry.get('RNGoogleMobileAdsModule')) {
    throw new Error('Google Ads native module is missing. Rebuild the native app; Expo Go does not include it.');
  }
  const sdk = await import('react-native-google-mobile-ads');
  const { AdsConsent, InterstitialAd, RewardedAd, AppOpenAd, TestIds } = sdk;
  const adUnits = __DEV__ ? {
    banner: TestIds.BANNER, interstitial: TestIds.INTERSTITIAL,
    rewarded: TestIds.REWARDED, appOpen: TestIds.APP_OPEN,
  } : units;
  if (!adUnits) throw new Error('Google Ads unit IDs are required in release builds.');
  // Dedicated Google demo units do not require the production consent setup.
  if (!__DEV__) {
    const consent = await AdsConsent.gatherConsent().catch((error) => {
      console.warn('[Google Ads] Consent request failed', error);
      return AdsConsent.getConsentInfo();
    });
    if (!consent.canRequestAds) throw new Error('Google Ads is waiting for consent before requesting ads.');
  }
  await sdk.default().initialize();

  const interstitial = InterstitialAd.createForAdRequest(adUnits.interstitial, googleRequestOptions);
  const rewarded = RewardedAd.createForAdRequest(adUnits.rewarded, googleRequestOptions);
  const appOpen = adUnits.appOpen
    ? AppOpenAd.createForAdRequest(adUnits.appOpen, googleRequestOptions)
    : undefined;

  // No startup preload: each fullscreen ad is requested on demand, right before it is shown (showOnDemand).
  ready = { sdk, bannerId: adUnits.banner, interstitial, rewarded, appOpen };
  if (__DEV__) console.info('[Google Ads] Initialized with Google test ad units');
  listeners.forEach((listener) => listener());
}

type AdKind = 'interstitial' | 'rewarded' | 'appOpen';
type Loadable = {
  loaded: boolean;
  load(): void;
  addAdEventListener(type: string, listener: () => void): () => void;
};

/** Requests the ad now and waits (bounded) until it has loaded or failed. Resolves to whether it can be shown. */
async function loadOnDemand(ad: FullscreenAd, kind: AdKind, waitMs: number): Promise<boolean> {
  if (!ready) return false;
  if (ad.loaded) return true;
  const { sdk } = ready;
  const target = ad as unknown as Loadable;
  const loadedEvent = kind === 'rewarded' ? sdk.RewardedAdEventType.LOADED : sdk.AdEventType.LOADED;
  const started = Date.now();
  console.info(`[Google Ads] ${kind} loading on demand`);
  await new Promise<void>((resolve) => {
    const unsubscribe: (() => void)[] = [];
    const timer = setTimeout(done, waitMs);
    function done() {
      clearTimeout(timer);
      unsubscribe.forEach((remove) => remove());
      resolve();
    }
    unsubscribe.push(
      target.addAdEventListener(loadedEvent, done),
      target.addAdEventListener(sdk.AdEventType.ERROR, done),
    );
    target.load(); // no-op when a load is already in flight
  });
  console.info(`[Google Ads] ${kind} on-demand load finished after ${Date.now() - started}ms, loaded=${ad.loaded}`);
  return ad.loaded;
}

/** Shows an already-loaded ad and resolves when it closes (or fails to open). */
async function presentGoogleAd(ad: FullscreenAd, onOpened?: () => void, placement?: string): Promise<'earned' | 'dismissed' | 'unavailable'> {
  if (!ready || !ad.loaded || AppState.currentState !== 'active') return 'unavailable';
  const { sdk, rewarded } = ready;
  return new Promise((resolve) => {
    let earned = false;
    const unsubscribe = [
      ad.addAdEventListener(sdk.AdEventType.IMPRESSION, () => {
        trackEvent('ad_impression', {
          provider: 'google',
          format: ad === rewarded ? 'rewarded' : ad === ready?.appOpen ? 'app_open' : 'interstitial',
          placement: placement ?? 'unknown',
          test_ad: __DEV__,
        });
      }),
      ad.addAdEventListener(sdk.AdEventType.OPENED, () => {
        clearTimeout(timer);
        onOpened?.();
      }),
      ad.addAdEventListener(sdk.AdEventType.CLOSED, () => finish(earned ? 'earned' : 'dismissed')),
      ad.addAdEventListener(sdk.AdEventType.ERROR, () => finish('unavailable')),
    ];
    if (ad === rewarded) {
      unsubscribe.push(rewarded.addAdEventListener(sdk.RewardedAdEventType.EARNED_REWARD, () => {
        earned = true;
        trackEvent('ad_reward_granted', { provider: 'google', format: 'rewarded', placement: placement ?? 'unknown' });
      }));
    }
    const timer = setTimeout(() => finish('unavailable'), 4_000);
    function finish(result: 'earned' | 'dismissed' | 'unavailable') {
      clearTimeout(timer);
      unsubscribe.forEach((remove) => remove());
      resolve(result);
    }
    try {
      void ad.show().catch(() => finish('unavailable'));
    } catch {
      finish('unavailable');
    }
  });
}

/**
 * Load-when-needed: request the ad now, show a loader while it loads, then show it.
 * Nothing is loaded at startup or after an ad closes, so no ad is requested unless it is about to be shown.
 */
async function showOnDemand(kind: AdKind, { placement, waitMs, loader, onOpened }: {
  placement: string; waitMs: number; loader: boolean; onOpened?: () => void;
}): Promise<'earned' | 'dismissed' | 'unavailable'> {
  if (!ready || busy || AppState.currentState !== 'active') return 'unavailable';
  const ad: FullscreenAd | undefined = kind === 'rewarded' ? ready.rewarded : kind === 'appOpen' ? ready.appOpen : ready.interstitial;
  if (!ad) return 'unavailable';
  busy = true;
  const endLoader = loader ? beginAdLoader() : undefined;
  try {
    const loaded = await loadOnDemand(ad, kind, waitMs);
    endLoader?.(); // hide our loader before the ad itself appears
    if (!loaded || AppState.currentState !== 'active') return 'unavailable';
    return await presentGoogleAd(ad, onOpened, placement);
  } finally {
    endLoader?.();
    busy = false;
  }
}

const INTERSTITIAL_WAIT_MS = 6_000;
const REWARD_WAIT_MS = 10_000;
const APP_OPEN_WAIT_MS = 4_000;

export const showGoogleInterstitial = (onOpened: () => void, placement: string, loader = true) =>
  showOnDemand('interstitial', { placement, waitMs: INTERSTITIAL_WAIT_MS, loader, onOpened });
export const showGoogleReward = (placement = 'extra_hint') =>
  showOnDemand('rewarded', { placement, waitMs: REWARD_WAIT_MS, loader: true });
export const showGoogleAppOpen = () =>
  showOnDemand('appOpen', { placement: 'startup', waitMs: APP_OPEN_WAIT_MS, loader: true });
