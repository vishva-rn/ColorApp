import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useAdLoading } from '@/lib/ad-loader';

/** Full-screen "Loading ad…" shown while an ad is requested on demand. Blocks taps so the action can't be repeated. */
export default function AdLoadingOverlay() {
  const loading = useAdLoading();
  if (!loading) return null;
  return (
    <View
      style={styles.overlay}
      accessibilityViewIsModal
      accessibilityLiveRegion="polite"
      accessibilityLabel="Loading"
    >
      <View style={styles.card}>
        <ActivityIndicator size="large" color="#5E4E42" />
        <Text style={styles.text}>Loading…</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 1000,
    elevation: 1000,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(49, 40, 40, 0.36)',
  },
  card: {
    minWidth: 150,
    paddingVertical: 22,
    paddingHorizontal: 26,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    gap: 12,
  },
  text: { fontFamily: 'Poppins-Medium', fontSize: 14, color: '#3A332E' },
});
