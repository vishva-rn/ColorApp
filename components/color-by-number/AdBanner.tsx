import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { googleRequestOptions, useGoogleAds } from '@/lib/google-ads';
import { trackEvent } from '@/lib/rybbit';
import MaxBanner, { type BannerPlacement } from './MaxBanner';

export default function AdBanner({ placement }: { placement: BannerPlacement }) {
  const google = useGoogleAds();
  return google
    ? <GoogleBanner google={google} placement={placement} />
    : <MaxBanner placement={placement} />;
}

function GoogleBanner({ google, placement }: {
  google: NonNullable<ReturnType<typeof useGoogleAds>>;
  placement: BannerPlacement;
}) {
  const { width } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const [foreground, setForeground] = useState(() => AppState.currentState === 'active');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  if (!foreground || width - left - right < 320) return null;
  return <GoogleBannerSlot google={google} placement={placement} />;
}

function GoogleBannerSlot({ google, placement }: {
  google: NonNullable<ReturnType<typeof useGoogleAds>>;
  placement: BannerPlacement;
}) {
  const [status, setStatus] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const { BannerAd, BannerAdSize } = google.sdk;
  useEffect(() => {
    if (status !== 'failed') return;
    const timer = setTimeout(() => setStatus('loading'), 60_000);
    return () => clearTimeout(timer);
  }, [status]);
  if (status === 'failed') return null;
  const loaded = status === 'loaded';
  return (
    <View
      style={[styles.row, !loaded ? styles.loading : placement === 'drawing_palette' ? styles.drawing : styles.canvas]}
      pointerEvents={loaded ? 'auto' : 'none'}
      accessibilityElementsHidden={!loaded}
    >
      <BannerAd
        unitId={google.bannerId}
        size={BannerAdSize.BANNER}
        requestOptions={googleRequestOptions}
        onAdImpression={() => trackEvent('ad_shown', { provider: 'google', format: 'banner', placement, test_ad: __DEV__ })}
        onAdLoaded={() => {
          if (__DEV__) console.info('[Google Ads] Banner loaded', placement);
          setStatus('loaded');
        }}
        onAdFailedToLoad={(error) => {
          console.warn('[Google Ads] Banner failed to load', placement, error);
          setStatus('failed');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { width: '100%', alignItems: 'center' },
  loading: { position: 'absolute', top: 0, left: 0, opacity: 0 },
  drawing: { marginTop: 16 },
  canvas: { paddingVertical: 12 },
});
