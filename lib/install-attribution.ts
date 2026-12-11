import AsyncStorage from '@react-native-async-storage/async-storage';
import { NativeModules, Platform } from 'react-native';

import { trackEvent } from './rybbit';

/**
 * Apple Ads -> Rybbit install attribution (iOS only).
 * Sends ONE `install_attribution` event per install, on first launch, with the Apple Ads campaign / ad group /
 * keyword the install came from. Uses Apple's AdServices token (iOS 14.3+): no ATT prompt, no IDFA, no MMP.
 * The Rybbit dashboard "Apple Ads -> keyword retention" (site ColorAppIOS) reads these exact property names.
 */
const SENT_KEY = '@pixelcolor:install_attribution_sent';
const ADSERVICES_URL = 'https://api-adservices.apple.com/api/v1/';
const RETRIES = 3; // Apple: retry 404 (and 500) every 5 s, at most 3 times
const RETRY_DELAY_MS = 5_000;

type AttributionModule = { getAdServicesAttributionToken: () => Promise<string> };

type AdServicesResponse = {
  attribution?: boolean;
  campaignId?: number | string;
  adGroupId?: number | string;
  keywordId?: number | string;
  adId?: number | string;
  countryOrRegion?: string;
  claimType?: string;
  clickDate?: string;
  impressionDate?: string;
};

type AttributionProps = Record<string, string>;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const text = (value: unknown) => (value === undefined || value === null ? '' : String(value));

let running = false;

async function requestAttribution(token: string): Promise<AttributionProps | null> {
  for (let attempt = 0; attempt < RETRIES; attempt += 1) {
    const response = await fetch(ADSERVICES_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: token,
    });
    if (response.status === 200) {
      const data = await response.json() as AdServicesResponse;
      if (!data.attribution) return { platform: 'ios', source: 'organic' };
      return {
        platform: 'ios',
        source: 'apple_ads',
        campaign_id: text(data.campaignId),
        ad_group_id: text(data.adGroupId),
        keyword_id: text(data.keywordId), // empty for Search Match
        ad_id: text(data.adId),
        country: text(data.countryOrRegion),
        claim_type: text(data.claimType),
        click_date: text(data.clickDate ?? data.impressionDate),
      };
    }
    if (response.status !== 404 && response.status !== 500) return null;
    if (attempt < RETRIES - 1) await sleep(RETRY_DELAY_MS);
  }
  return null;
}

/** Call once at app start (after Rybbit init is kicked off). Never throws, never blocks the UI. */
export async function trackInstallAttribution(): Promise<void> {
  if (Platform.OS !== 'ios' || running) return;
  running = true;
  try {
    if (await AsyncStorage.getItem(SENT_KEY)) return; // already sent for this install

    let props: AttributionProps = { platform: 'ios', source: 'error' };
    try {
      const native = NativeModules.AppleAdsAttribution as AttributionModule | undefined;
      if (!native?.getAdServicesAttributionToken) throw new Error('AppleAdsAttribution native module not linked');
      const token = await native.getAdServicesAttributionToken();
      props = (await requestAttribution(token)) ?? props;
    } catch (error) {
      // Simulator, iOS < 14.3, no token or network error: source stays "error" and we retry next launch.
      console.log('[Attribution] Apple Ads attribution not available:', error instanceof Error ? error.message : error);
    }

    trackEvent('install_attribution', props);
    console.log('[Attribution] install_attribution', props);
    if (props.source !== 'error') await AsyncStorage.setItem(SENT_KEY, '1');
  } catch (error) {
    console.warn('[Attribution] failed', error);
  } finally {
    running = false;
  }
}
