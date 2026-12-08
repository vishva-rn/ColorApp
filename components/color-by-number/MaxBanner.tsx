import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { logMaxAdFailure, logMaxAds, useMaxAds } from '@/lib/max-ads';
import { trackEvent } from '@/lib/rybbit';

export type BannerPlacement = 'canvas_grid' | 'canvas_grid_middle' | 'drawing_palette' | 'onboarding_category_banner';
type BannerState = 'loading' | 'loaded' | { retryDelay: number };

const BANNER_WIDTH = 320;
const LOAD_TIMEOUT_MS = 30_000;
const RETRY_DELAY_MS = 15_000;
const NO_FILL_RETRY_DELAY_MS = 60_000;

export default function MaxBanner({ placement }: { placement: BannerPlacement }) {
  const max = useMaxAds();
  const { width } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const [foreground, setForeground] = useState(() =>
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setForeground(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  if (!foreground || !max || width - left - right < BANNER_WIDTH) return null;
  return <BannerSlot placement={placement} adUnitId={max.units.banner} max={max.sdk} />;
}

function BannerSlot({ placement, adUnitId, max }: {
  placement: BannerPlacement;
  adUnitId: string;
  max: NonNullable<ReturnType<typeof useMaxAds>>['sdk'];
}) {
  const [state, setState] = useState<BannerState>('loading');
  const loaded = state === 'loaded';

  useEffect(() => {
    if (state === 'loaded') return;
    const details = { adUnitId, placement };
    if (state !== 'loading') {
      logMaxAds('banner retry scheduled', { ...details, delayMs: state.retryDelay });
      const timer = setTimeout(() => setState('loading'), state.retryDelay);
      return () => clearTimeout(timer);
    }

    logMaxAds('banner load requested', details);
    const timer = setTimeout(() => {
      logMaxAds('banner load timed out', details);
      setState((current) => current === 'loading' ? { retryDelay: RETRY_DELAY_MS } : current);
    }, LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [adUnitId, placement, state]);

  if (typeof state === 'object') return null;
  const { AdView, AdFormat, ErrorCode } = max;
  const rowStyle = placement === 'onboarding_category_banner' ? styles.onboardingRow : placement === 'drawing_palette' ? styles.drawingRow : styles.galleryRow;
  return (
    // Keep the native ad mounted at its full size while taking the loading row out of layout.
    <View
      style={[styles.row, loaded ? rowStyle : styles.loadingRow]}
      pointerEvents={loaded ? 'auto' : 'none'}
      accessibilityElementsHidden={!loaded}
      importantForAccessibility={loaded ? 'auto' : 'no-hide-descendants'}
    >
      <AdView
        adUnitId={adUnitId}
        adFormat={AdFormat.BANNER}
        placement={placement}
        adaptiveBannerEnabled={false}
        autoRefresh={loaded}
        style={styles.banner}
        onAdRevenuePaid={({ networkName }) => trackEvent('ad_impression', { provider: 'applovin', format: 'banner', placement, network: networkName, callback_source: 'revenue_paid' })}
        onAdLoaded={({ adUnitId, networkName }) => {
          setState((current) => current === 'loading' ? 'loaded' : current);
          logMaxAds('banner ready', { adUnitId, networkName, placement });
        }}
        onAdLoadFailed={(error) => {
          logMaxAdFailure('banner', 'load failed', error, { placement });
          setState({ retryDelay: error.code === ErrorCode.NO_FILL ? NO_FILL_RETRY_DELAY_MS : RETRY_DELAY_MS });
        }}
        onAdDisplayFailed={(error) => {
          logMaxAdFailure('banner', 'display failed', error, { placement });
          setState({ retryDelay: RETRY_DELAY_MS });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { width: '100%', alignItems: 'center' },
  loadingRow: { position: 'absolute', top: 0, left: 0, opacity: 0 },
  galleryRow: { paddingVertical: 12 },
  drawingRow: { marginTop: 16 },
  onboardingRow: { paddingVertical: 0 },
  banner: { width: BANNER_WIDTH, height: 50 },
});
