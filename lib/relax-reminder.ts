import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { RELAX_MESSAGES, RELAX_TITLE } from './relax-messages';
import { buildSchedule, lastDelivered } from './relax-reminder-core';

/**
 * Local daily "relax" reminder (no server, no push). Each of the next DAYS days gets its own notification
 * with a random calm message; the batch is topped up whenever the app opens or returns to the foreground.
 * Never throws: a failed reminder must not affect the app.
 */
const HOUR = 20; // 8:00 PM local time
const MINUTE = 0;
const DAYS = 14; // iOS keeps at most 64 pending local notifications
const TOP_UP_BELOW = 8; // re-plan when fewer than this many are still pending
const CHANNEL_ID = 'daily-relax';
const KIND = 'daily-relax';
const ASKED_KEY = '@pixelcolor:relax-reminder-asked';
const PLAN_KEY = '@pixelcolor:relax-reminder-plan'; // [{ t: ms, i: messageIndex }]

const supported = Platform.OS === 'ios' || Platform.OS === 'android';
let handlerSet = false;

function setupHandler() {
  if (handlerSet || !supported) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

async function ours() {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return all.filter((request) => (request.content.data as { kind?: string } | undefined)?.kind === KIND);
}

async function cancelOurs() {
  for (const request of await ours()) await Notifications.cancelScheduledNotificationAsync(request.identifier);
  await AsyncStorage.removeItem(PLAN_KEY);
}

async function schedule() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Daily relax reminder',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  if ((await ours()).length >= TOP_UP_BELOW) return;

  const now = new Date();
  let previous: { t: number; i: number }[] = [];
  try { previous = JSON.parse(await AsyncStorage.getItem(PLAN_KEY) ?? '[]'); } catch { /* start fresh */ }
  await cancelOurs();

  const slots = buildSchedule({
    now, hour: HOUR, minute: MINUTE, days: DAYS, messageCount: RELAX_MESSAGES.length, lastIndex: lastDelivered(previous, now),
  });
  for (const { date, index } of slots) {
    await Notifications.scheduleNotificationAsync({
      content: { title: RELAX_TITLE, body: RELAX_MESSAGES[index], data: { kind: KIND } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL_ID },
    });
  }
  await AsyncStorage.setItem(PLAN_KEY, JSON.stringify(slots.map(({ date, index }) => ({ t: date.getTime(), i: index }))));
  console.log(`[Relax] scheduled ${slots.length} daily reminders, first at ${slots[0]?.date.toString()}`);
}

/**
 * On by default: call when the app opens or returns to the foreground. With `ask`, shows the system
 * permission prompt once (the first time); afterwards it only schedules if notifications are already allowed.
 * Users can turn the reminder off in the phone's notification settings for the app.
 */
export async function ensureRelaxReminders({ ask = false } = {}): Promise<void> {
  if (!supported) return;
  try {
    setupHandler();
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && ask && permission.canAskAgain && !await AsyncStorage.getItem(ASKED_KEY)) {
      await AsyncStorage.setItem(ASKED_KEY, '1');
      permission = await Notifications.requestPermissionsAsync();
    }
    if (!permission.granted) return;
    await schedule();
  } catch (error) {
    console.warn('[Relax] could not schedule reminders', error);
  }
}
