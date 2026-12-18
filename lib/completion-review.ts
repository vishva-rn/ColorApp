import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as StoreReview from 'expo-store-review';
import { AppState, Linking, Platform } from 'react-native';
import { createRatingPrompt } from './rating-prompt';

const key = 'pixelcolor:completion-review-handled:v1';
const prompt = createRatingPrompt({
  read: () => AsyncStorage.getItem(key),
  save: () => AsyncStorage.setItem(key, '1'),
});
let presenting = false;

export async function offerCompletionReview(isCurrent: () => boolean, showAndroidDialog: () => void) {
  const canPresent = () => isCurrent() && AppState.currentState === 'active';
  if ((Platform.OS !== 'ios' && Platform.OS !== 'android') || presenting || !canPresent()) return;
  presenting = true;
  try {
    if (Platform.OS === 'ios') {
      // Apple doesn't report whether the user submitted a review and limits how often the
      // native sheet appears, so request it after every completion and let iOS decide.
      if (!await StoreReview.isAvailableAsync() || !canPresent()) return;
      await StoreReview.requestReview();
      return;
    }

    // Android: the dialog repeats after each completion until the user taps Rate.
    if (!await prompt.shouldShow() || !canPresent()) return;
    if (Constants.expoConfig?.android?.package) showAndroidDialog();
  } catch (error) {
    console.warn('[Rating] Completion review unavailable', error);
  } finally {
    presenting = false;
  }
}

export async function openAndroidCompletionReview() {
  const config = Constants.expoConfig?.android;
  if (!config?.package) throw new Error('Android package is not configured.');
  const packageId = encodeURIComponent(config.package);
  const playUrl = config.playStoreUrl || `https://play.google.com/store/apps/details?id=${packageId}`;
  await prompt.submit(async () => {
    try { await Linking.openURL(`market://details?id=${packageId}`); }
    catch { await Linking.openURL(playUrl); }
    return true;
  });
}
