import { useSyncExternalStore } from 'react';
import { AppState, TurboModuleRegistry } from 'react-native';
import type { AdEventType, AppOpenAd, InterstitialAd, RewardedAd } from 'react-native-google-mobile-ads';
import type { AdUnits } from './ad-settings';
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
  const { AdsConsent, InterstitialAd, RewardedAd, AppOpenAd, TestIds, AdEventType } = sdk;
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

  const fullscreenAds = [
    ['interstitial', interstitial], ['rewarded', rewarded], ['app-open', appOpen],
  ] as const;
  for (const [format, fullscreenAd] of fullscreenAds) {
    if (!fullscreenAd) continue;
    const ad: FullscreenAd = fullscreenAd;
    if (format === 'rewarded') {
      rewarded.addAdEventListener(sdk.RewardedAdEventType.LOADED, () => console.info('[Google Ads] Rewarded preloaded'));
    } else {
      (fullscreenAd as InterstitialAd | AppOpenAd).addAdEventListener(AdEventType.LOADED, () => console.info(`[Google Ads] ${format} preloaded`));
    }
    ad.addAdEventListener(AdEventType.ERROR, (error) => {
      console.warn(`[Google Ads] ${format} preload failed`, error);
      setTimeout(() => ad.load(), 30_000);
    });
    ad.addAdEventListener(AdEventType.CLOSED, () => ad.load());
    ad.load();
    console.info(`[Google Ads] ${format} startup preload requested`);
  }
  ready = { sdk, bannerId: adUnits.banner, interstitial, rewarded, appOpen };
  if (__DEV__) console.info('[Google Ads] Initialized with Google test ad units');
  listeners.forEach((listener) => listener());
}

export async function waitForGoogleAppOpen() {
  const deadline = Date.now() + 4_000;
  while (ready?.appOpen && !ready.appOpen.loaded && Date.now() < deadline) {
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
  }
}

async function showGoogleAd(ad?: FullscreenAd, onOpened?: () => void, placement?: string): Promise<'earned' | 'dismissed' | 'unavailable'> {
  if (!ready || !ad?.loaded || busy || AppState.currentState !== 'active') return 'unavailable';
  const { sdk, rewarded } = ready;
  busy = true;
  try {
    return await new Promise((resolve) => {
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
  } finally {
    busy = false;
  }
}

export const showGoogleInterstitial = (onOpened: () => void, placement: string) => showGoogleAd(ready?.interstitial, onOpened, placement);
export const showGoogleReward = (placement = 'extra_hint') => showGoogleAd(ready?.rewarded, undefined, placement);
export const showGoogleAppOpen = () => showGoogleAd(ready?.appOpen, undefined, 'startup');
