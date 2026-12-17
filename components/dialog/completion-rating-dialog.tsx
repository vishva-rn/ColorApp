import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { openAndroidCompletionReview } from '@/lib/completion-review';

export default function CompletionRatingDialog({ onDismiss }: { onDismiss: () => void }) {
  const opening = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  function dismiss() {
    if (!opening.current) onDismiss();
  }

  async function rate() {
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    setError(false);
    try {
      await openAndroidCompletionReview();
      onDismiss();
    } catch {
      setError(true);
    } finally {
      opening.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal transparent animationType="fade" onRequestClose={dismiss}>
      <ScrollView style={styles.overlay} contentContainerStyle={styles.center} bounces={false}>
        <View style={styles.card}>
          <Image
            source={require('@/assets/images/icon.png')}
            style={styles.logo}
            contentFit="contain"
            accessible={false}
          />
          <Text accessibilityRole="header" style={styles.title}>Enjoying PixelColor?</Text>
          <Text style={styles.message}>If you enjoyed coloring, leave us a rating on Google Play.</Text>
          {error && (
            <Text accessibilityLiveRegion="polite" style={styles.error}>
              Couldn’t open Google Play. Try again.
            </Text>
          )}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Rate on Google Play"
            accessibilityState={{ busy, disabled: busy }}
            disabled={busy}
            onPress={() => { void rate(); }}
            activeOpacity={0.8}
            style={styles.primary}
          >
            {busy ? <ActivityIndicator color="#312828" /> : (
              <>
                <Ionicons name="star-outline" size={19} color="#312828" />
                <Text style={styles.primaryLabel}>Rate on Google Play</Text>
              </>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            disabled={busy}
            onPress={dismiss}
            style={styles.secondary}
          >
            <Text style={styles.secondaryLabel}>Not now</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { backgroundColor: 'rgba(49, 40, 40, 0.36)' },
  center: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  card: {
    width: '100%', maxWidth: 360, borderRadius: 24, borderWidth: 1, borderColor: '#EBE1DB',
    padding: 20, backgroundColor: '#FFFFFF', alignItems: 'center', elevation: 5,
  },
  logo: { width: 72, height: 72, borderRadius: 18, marginBottom: 16 },
  title: { fontFamily: 'Fraunces-Regular', fontSize: 28, color: '#312828', textAlign: 'center' },
  message: { fontFamily: 'Poppins-Regular', fontSize: 14, color: '#645353', textAlign: 'center', marginTop: 6, marginBottom: 20 },
  error: { fontFamily: 'Poppins-Regular', fontSize: 13, color: '#9B2E43', textAlign: 'center', marginBottom: 12 },
  primary: {
    width: '100%', minHeight: 50, padding: 12, borderRadius: 16,
    backgroundColor: '#F4D9DD', flexDirection: 'row', gap: 8,
    alignItems: 'center', justifyContent: 'center',
  },
  primaryLabel: { flexShrink: 1, fontFamily: 'Poppins-SemiBold', fontSize: 14, color: '#312828', textAlign: 'center' },
  secondary: { alignSelf: 'stretch', minHeight: 48, padding: 8, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  secondaryLabel: { fontFamily: 'Poppins-Medium', fontSize: 14, color: '#645353', textAlign: 'center' },
});
