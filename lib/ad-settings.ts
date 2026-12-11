import AsyncStorage from '@react-native-async-storage/async-storage';
import { catalogKey, catalogUrl } from './catalog-config';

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

const fields = [
  'google_ads_enabled', 'google_banner_id', 'google_interstitial_id',
  'google_rewarded_id', 'google_app_open_id', 'applovin_banner_id',
  'applovin_interstitial_id', 'applovin_rewarded_id',
  'google_rewarded_interstitial_id', 'google_native_id',
];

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
  const query = new URLSearchParams({ platform: `eq.${platform}`, select: fields.join(',') });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4_000);
  try {
    const response = await fetch(`${catalogUrl}/rest/v1/ad_settings?${query}`, {
      headers: { apikey: catalogKey },
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Ad settings request failed (${response.status})`);
    const [row] = await response.json();
    const settings = parseSettings(row);
    if (!settings) throw new Error('Invalid ad settings');
    void AsyncStorage.setItem(storageKey, JSON.stringify(row)).catch(() => {});
    console.log(`[Data] ad settings ${platform}: SUPABASE`);
    return settings;
  } catch (error) {
    console.warn('[Ads] Could not fetch ad settings', error);
    try {
      const cached = await AsyncStorage.getItem(storageKey);
      console.log(`[Data] ad settings ${platform}: ${cached ? 'LOCAL (saved copy, Supabase unreachable)' : 'none available'}`);
      return cached ? parseSettings(JSON.parse(cached)) : null;
    } catch {
      return null;
    }
  } finally {
    clearTimeout(timer);
  }
}
