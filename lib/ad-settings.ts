import AsyncStorage from '@react-native-async-storage/async-storage';
import { catalogPath } from './catalog-config';
import { fetchCached, readCached } from './data-cache';

export type AdUnits = {
  banner: string;
  interstitial: string;
  rewarded: string;
  appOpen?: string;
  rewardedInterstitial?: string;
  native?: string;
};

type AdSettings = { provider: 'google' | 'applovin'; units: AdUnits };
type Platform = 'ios' | 'android';

function parseSettings(row: unknown): AdSettings | null {
  if (!row || typeof row !== 'object') return null;
  const values = row as Record<string, unknown>;
  if (typeof values.google_ads_enabled !== 'boolean') return null;
  const provider = values.google_ads_enabled ? 'google' : 'applovin';
  const pattern = provider === 'google' ? /^ca-app-pub-\d+\/\d+$/ : /^[0-9a-f]{16}$/;
  const banner = values[`${provider}_banner_id`];
  const interstitial = values[`${provider}_interstitial_id`];
  const rewarded = values[`${provider}_rewarded_id`];
  if (typeof banner !== 'string' || typeof interstitial !== 'string' || typeof rewarded !== 'string'
    || ![banner, interstitial, rewarded].every((id) => pattern.test(id))) return null;
  const appOpen = values.google_app_open_id;
  return {
    provider,
    units: {
      banner, interstitial, rewarded,
      appOpen: provider === 'google' && typeof appOpen === 'string' && pattern.test(appOpen) ? appOpen : undefined,
      rewardedInterstitial: provider === 'google' && typeof values.google_rewarded_interstitial_id === 'string' && pattern.test(values.google_rewarded_interstitial_id) ? values.google_rewarded_interstitial_id : undefined,
      native: provider === 'google' && typeof values.google_native_id === 'string' && pattern.test(values.google_native_id) ? values.google_native_id : undefined,
    },
  };
}

export async function fetchAdSettings(platform: Platform): Promise<AdSettings | null> {
  const storageKey = `ads:settings:v1:${platform}`;
  const path = catalogPath('/ads/settings', { platform });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const rows = await Promise.race([
      fetchCached<unknown>('ads', path),
      new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), 4_000); }),
    ]) ?? readCached<unknown>('ads', path);
    const row = Array.isArray(rows) ? rows[0] : undefined;
    const settings = parseSettings(row);
    if (!settings) throw new Error('Invalid ad settings');
    void AsyncStorage.setItem(storageKey, JSON.stringify(row)).catch(() => {});
    return settings;
  } catch (error) {
    console.warn('[Ads] Could not fetch ad settings', error);
    try {
      const cached = await AsyncStorage.getItem(storageKey);
      return cached ? parseSettings(JSON.parse(cached)) : null;
    } catch {
      return null;
    }
  } finally {
    clearTimeout(timer);
  }
}
