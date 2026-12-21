import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';

import { getRybbitAnonymousId, initRybbit, rybbit } from './rybbit';

/**
 * Linkrunner SDK + Google Ads -> Rybbit install attribution (iOS and Android).
 * - startLinkrunner(): consent -> init -> customer id. Safe no-op without a token, in Expo Go, or on web.
 * - checkGoogleAdsAttribution(): sends ONE Rybbit `install_attribution_google` event per install, only when
 *   Linkrunner says the install came from Google Ads. iOS attribution can arrive late, so it is re-checked
 *   on every foreground for 3 days. The Apple Ads `install_attribution` event (lib/install-attribution.ts)
 *   is a separate event and is not touched.
 * Every function swallows its errors: attribution must never break the app.
 */
const TOKEN = process.env.EXPO_PUBLIC_LINKRUNNER_TOKEN?.trim();
const SENT_KEY = '@pixelcolor:gads_attr_sent';
const FIRST_KEY = '@pixelcolor:gads_attr_first_check';
const WINDOW_MS = 3 * 24 * 3600 * 1000;
const CONSENT_REFRESH_DELAY_MS = 20_000; // Google's consent form may finish after Linkrunner starts

type Linkrunner = typeof import('rn-linkrunner').default;
type Consent = Parameters<Linkrunner['setConsent']>[0];

let started: Promise<Linkrunner | null> | null = null;
let checking = false;

async function loadSdk(): Promise<Linkrunner | null> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  try {
    // Importing throws when the native module isn't linked (Expo Go, or not rebuilt yet).
    return (await import('rn-linkrunner')).default;
  } catch (error) {
    console.log('[Linkrunner] native module unavailable:', error instanceof Error ? error.message : error);
    return null;
  }
}

/**
 * Real consent state from Google's consent form (UMP). Anything we can't prove stays 'unknown':
 * never assumed granted. The app has no separate data-usage / personalisation choice, so those stay unknown.
 */
async function currentConsent(): Promise<Consent> {
  const consent: Consent = { isEEA: 'unknown', hasConsentForDataUsage: 'unknown', hasConsentForAdsPersonalization: 'unknown' };
  try {
    const { AdsConsent, AdsConsentStatus } = await import('react-native-google-mobile-ads');
    const { status } = await AdsConsent.getConsentInfo();
    // "granted" here means: EEA / UK / Switzerland rules apply to this user (Linkrunner's `isEEA`).
    if (status === AdsConsentStatus.NOT_REQUIRED) consent.isEEA = 'denied';
    else if (status === AdsConsentStatus.REQUIRED || status === AdsConsentStatus.OBTAINED) consent.isEEA = 'granted';
  } catch { /* consent info not ready: stay unknown */ }
  return consent;
}

/** Re-send the consent state; call whenever it may have changed. */
export async function refreshLinkrunnerConsent() {
  try {
    const sdk = started ? await started : null;
    if (sdk) sdk.setConsent(await currentConsent());
  } catch { /* ignore */ }
}

export function startLinkrunner(): Promise<Linkrunner | null> {
  started ??= (async () => {
    if (!TOKEN) {
      console.log('[Linkrunner] EXPO_PUBLIC_LINKRUNNER_TOKEN is not set: attribution disabled');
      return null;
    }
    const sdk = await loadSdk();
    if (!sdk) return null;
    try {
      sdk.setConsent(await currentConsent()); // must run BEFORE init
      // disableIdfa = true: Linkrunner never asks for tracking permission (ATT) and never reads the IDFA, so the
      // app needs no NSUserTrackingUsageDescription. Google still credits iOS installs through on-device conversion / SKAdNetwork.
      await sdk.init(TOKEN, undefined, undefined, true, __DEV__);
      // Same anonymous id Rybbit uses, so both tools line up. No email or other PII.
      const userId = await getRybbitAnonymousId();
      if (userId) await sdk.setCustomerUserId(userId);
      console.log('[Linkrunner] initialised');
      return sdk;
    } catch (error) {
      console.warn('[Linkrunner] init failed', error);
      started = null; // retry on the next call
      return null;
    }
  })();
  return started;
}

/** Fire-and-forget custom event (names must match the Linkrunner dashboard exactly). */
export function trackLinkrunnerEvent(name: string, data?: Record<string, string>) {
  void startLinkrunner()
    .then((sdk) => sdk?.trackEvent(name, data))
    .catch((error) => console.warn(`[Linkrunner] event failed: ${name}`, error));
}

export async function checkGoogleAdsAttribution(): Promise<void> {
  if (checking || !TOKEN) return;
  checking = true;
  try {
    if (await AsyncStorage.getItem(SENT_KEY)) return; // already sent for this install

    const saved = await AsyncStorage.getItem(FIRST_KEY);
    const first = Number(saved) || Date.now();
    if (!saved) await AsyncStorage.setItem(FIRST_KEY, String(first));
    if (Date.now() - first > WINDOW_MS) return; // stop after 3 days: treat as organic

    const sdk = await startLinkrunner(); // getAttributionData only works AFTER init finished
    if (!sdk) return;
    const data = await sdk.getAttributionData();
    const c = data?.campaignData;
    if (!c || c.type !== 'INORGANIC' || c.adNetwork !== 'GOOGLE') {
      console.log('[Linkrunner] attribution: not (yet) Google Ads');
      return;
    }
    if (!await initRybbit()) return; // leave the flag unset so we retry on the next foreground

    // Advertising ids (gaid / idfa) are never sent to Rybbit.
    const props = {
      source: 'google_ads',
      platform: Platform.OS,
      campaign_id: String(c.adNetworkCampaignId ?? ''),
      campaign_name: String(c.name ?? ''),
      ad_group: String(c.adSetName ?? c.groupName ?? ''),
      creative: String(c.adCreativeName ?? c.assetName ?? ''),
      lr_campaign_id: String(c.id ?? ''),
      install_ts: String(c.installedAt ?? ''),
      click_ts: String(c.storeClickAt ?? ''),
    };
    await rybbit.event('install_attribution_google', props);
    await AsyncStorage.setItem(SENT_KEY, '1');
    console.log('[Linkrunner] install_attribution_google sent', props);
  } catch (error) {
    console.log('[Linkrunner] attribution check failed, will retry:', error instanceof Error ? error.message : error);
  } finally {
    checking = false;
  }
}

/** Root-layout helper: init + first check now, then re-check on every foreground. Returns a cleanup. */
export function watchGoogleAdsAttribution(): () => void {
  void startLinkrunner().then(() => checkGoogleAdsAttribution());
  const consentTimer = setTimeout(() => { void refreshLinkrunnerConsent(); }, CONSENT_REFRESH_DELAY_MS);
  const subscription = AppState.addEventListener('change', (state) => {
    if (state !== 'active') return;
    void refreshLinkrunnerConsent();
    void checkGoogleAdsAttribution();
  });
  return () => {
    clearTimeout(consentTimer);
    subscription.remove();
  };
}
