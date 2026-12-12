import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as StoreReview from 'expo-store-review';
import { Alert, AppState, Linking, Platform } from 'react-native';
import { createRatingPrompt } from './rating-prompt';

const key = 'pixelcolor:completion-review-handled:v1';
const prompt = createRatingPrompt({
  read: () => AsyncStorage.getItem(key),
  save: () => AsyncStorage.setItem(key, '1'),
});
let presenting = false;

export async function offerCompletionReview(isCurrent: () => boolean) {
  const canPresent = () => isCurrent() && AppState.currentState === 'active';
  if ((Platform.OS !== 'ios' && Platform.OS !== 'android') || presenting || !canPresent()) return;
  presenting = true;
  let androidDialog = false;
  try {
    if (!await prompt.shouldShow() || !canPresent()) return;
    if (Platform.OS === 'ios') {
      // Apple chooses whether to show the native sheet and doesn't report the outcome.
      await prompt.submit(async () => {
        if (!await StoreReview.isAvailableAsync() || !canPresent()) return false;
        await StoreReview.requestReview();
        return true;
      });
      return;
    }

    const config = Constants.expoConfig?.android;
    if (!config?.package) return;
    const packageId = encodeURIComponent(config.package);
    const playUrl = config.playStoreUrl || `https://play.google.com/store/apps/details?id=${packageId}`;
    const dismiss = () => { presenting = false; };
    Alert.alert('Rate PixelColor', 'Would you like to rate PixelColor on Google Play?', [
      { text: 'Not now', style: 'cancel', onPress: dismiss },
      { text: 'Rate now', onPress: () => {
        void prompt.submit(async () => {
          try { await Linking.openURL(`market://details?id=${packageId}`); }
          catch { await Linking.openURL(playUrl); }
          return true;
        }).catch(() => {
          if (canPresent()) Alert.alert('Store unavailable', 'Could not open Google Play. Please try again later.');
        }).finally(dismiss);
      } },
    ], { cancelable: true, onDismiss: dismiss });
    androidDialog = true;
  } catch (error) {
    console.warn('[Rating] Completion review unavailable', error);
  } finally {
    if (!androidDialog) presenting = false;
  }
}
