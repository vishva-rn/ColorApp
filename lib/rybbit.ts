import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import rybbit from '@rybbit/react-native';

/**
 * Rybbit analytics (same structure as StyleMeUp app/lib/rybbit.ts).
 * iOS and Android report to two different Rybbit sites, chosen by platform.
 * One shared init promise; every call is wrapped so analytics can never throw into a UI handler.
 */
const RYBBIT_CONFIG = Platform.select({
  ios: {
    analyticsHost: 'https://rybbit.178.105.162.64.sslip.io/api',
    siteId: 'dd8489e08885',
    appIdentifier: 'com.PixelcolorPaint.app',
    initialScreenName: 'Home',
  },
  default: {
    analyticsHost: 'https://rybbit.178.105.162.64.sslip.io/api',
    siteId: 'a8234502d885',
    appIdentifier: 'com.PixelcolorrPaint.app',
    initialScreenName: 'Home',
  },
});

let initPromise: Promise<boolean> | null = null;

export function initRybbit(): Promise<boolean> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return Promise.resolve(false); // web: no site configured
  if (!initPromise) {
    initPromise = rybbit
      .init({
        ...RYBBIT_CONFIG,
        appVersion: Constants.expoConfig?.version ?? '1.0.0',
        storage: AsyncStorage,
        debug: __DEV__,
      })
      .then(() => true)
      .catch((error) => {
        console.warn('Failed to initialize Rybbit:', error);
        initPromise = null;
        return false;
      });
  }
  return initPromise;
}

/** Screen view for an expo-router pathname, e.g. "/drawing". */
export async function trackScreen(pathname: string) {
  const ready = await initRybbit();
  if (!ready || !pathname) return;
  try {
    await rybbit.screen(pathname);
  } catch (error) {
    console.warn('Failed to track Rybbit screen:', error);
  }
}

export type RybbitEventProperties = Record<string, string | number | boolean | null>;

/** Fire-and-forget custom event with a platform dimension for iOS/Android reporting. */
export function trackEvent(name: string, properties?: RybbitEventProperties) {
  if (!name.trim()) return;
  const payload = { ...properties, platform: Platform.OS };
  void initRybbit()
    .then(async (ready) => {
      if (!ready) {
        console.warn(`[Rybbit] event NOT sent (analytics not initialized): ${name}`, payload);
        return;
      }
      await rybbit.event(name, payload);
      console.log(`[Rybbit] event sent: ${name}`, payload);
    })
    .catch((error) => {
      console.warn(`[Rybbit] event failed: ${name}`, payload, error);
    });
}

function toClickEventName(name: string) {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 64);
  if (!slug) return 'click';
  return slug.startsWith('click_') ? slug : `click_${slug}`;
}

/** Fire-and-forget click event, named `click_<name>`. Never throws into UI handlers. */
export function trackClick(name: string, properties?: RybbitEventProperties) {
  trackEvent(toClickEventName(name), properties);
}

/** The id Rybbit tags every event with, so other tools (Linkrunner) can use the same one. */
export async function getRybbitAnonymousId(): Promise<string | null> {
  if (!await initRybbit()) return null;
  const userId = rybbit.getUserId();
  if (userId) return userId;
  const siteId = RYBBIT_CONFIG?.siteId;
  return siteId ? AsyncStorage.getItem(`@rybbit:${siteId}:anonymous-id`) : null;
}

export { rybbit };
