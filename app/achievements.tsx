import { useCallback, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppState, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { loadAchievementStats } from '@/lib/achievements';
import { cachedDrawings } from '@/lib/catalog-drawing';
import { useColorCatalog } from '@/lib/color-catalog';
import { loadDailyStreak } from '@/lib/daily-streak';

const masterArtistIcon = require('@/assets/images/achievements/master-artist.png');

type Badge = {
  title: string;
  description: string;
  icon: number;
  lockedIcon: number;
  unlocked: boolean;
  progress?: { current: number; goal: number };
};

export default function Achievements() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { drawings, dailyChallenges, history } = useColorCatalog();
  const readStats = useCallback(() => loadAchievementStats([
    ...drawings, ...dailyChallenges, ...history, ...cachedDrawings(),
  ]), [drawings, dailyChallenges, history]);
  const [stats, setStats] = useState(readStats);
  const [dailyStreak, setDailyStreak] = useState(loadDailyStreak);
  const [previewTitle, setPreviewTitle] = useState<string | null>(null);
  const closePreview = () => setPreviewTitle(null);

  useFocusEffect(useCallback(() => {
    function refresh() {
      setStats(readStats());
      setDailyStreak(loadDailyStreak());
    }

    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [readStats]));

  const badges: Badge[] = [
    {
      title: 'Color Explorer',
      description: 'Color on 2 different days',
      icon: require('@/assets/images/achievements/color-explorer.png'),
      lockedIcon: require('@/assets/images/achievements/color-explorer-locked.png'),
      unlocked: stats.coloredDays >= 2,
      progress: { current: stats.coloredDays, goal: 2 },
    },
    {
      title: 'Early Starter',
      description: 'Color 3 days in a row',
      icon: require('@/assets/images/achievements/early-starter.png'),
      lockedIcon: require('@/assets/images/achievements/early-starter-locked.png'),
      unlocked: stats.longestStreak >= 3,
      progress: { current: stats.longestStreak, goal: 3 },
    },
    {
      title: 'Art Collector',
      description: 'Complete 5 artworks',
      icon: require('@/assets/images/achievements/art-collector.png'),
      lockedIcon: require('@/assets/images/achievements/art-collector-locked.png'),
      unlocked: stats.completed >= 5,
      progress: { current: stats.completed, goal: 5 },
    },
    {
      title: 'Focus Mode',
      description: 'Complete an artwork without breaks',
      icon: require('@/assets/images/achievements/focus-mode.png'),
      lockedIcon: require('@/assets/images/achievements/focus-mode-locked.png'),
      unlocked: stats.focused,
    },
    {
      title: 'Pro Artist',
      description: 'Complete 20 artworks',
      icon: require('@/assets/images/achievements/pro-artist.png'),
      lockedIcon: require('@/assets/images/achievements/pro-artist-locked.png'),
      unlocked: stats.completed >= 20,
      progress: { current: stats.completed, goal: 20 },
    },
    {
      title: 'Speed Colorer',
      description: 'Complete an artwork in under 5 minutes',
      icon: require('@/assets/images/achievements/speed-colorer.png'),
      lockedIcon: require('@/assets/images/achievements/speed-colorer-locked.png'),
      unlocked: stats.fast,
    },
    {
      title: 'Consistency',
      description: 'Color on 14 different days',
      icon: require('@/assets/images/achievements/consistency.png'),
      lockedIcon: require('@/assets/images/achievements/consistency-locked.png'),
      unlocked: stats.coloredDays >= 14,
      progress: { current: stats.coloredDays, goal: 14 },
    },
    {
      title: 'Master Artist',
      description: 'Complete 50 artworks',
      icon: masterArtistIcon,
      lockedIcon: require('@/assets/images/achievements/locked.png'),
      unlocked: stats.completed >= 50,
      progress: { current: stats.completed, goal: 50 },
    },
  ];
  const preview = badges.find(({ title }) => title === previewTitle);
  const progress = preview?.unlocked ? undefined : preview?.progress;

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="dark" />
      <View style={styles.content}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)')}
            style={styles.backButton}
          >
            <Ionicons name="chevron-back" size={23} color="#382E2C" />
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>Achievements</Text>
        </View>
        <ScrollView
          style={styles.scroll}
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          <View style={styles.streak}>
            <Image
              source={require('@/assets/images/canvas/popular-picture-background.png')}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              accessible={false}
            />
            <Image
              source={require('@/assets/images/canvas/daily-streak-flame.png')}
              style={styles.flame}
              contentFit="contain"
              accessible={false}
            />
            <View style={styles.streakCopy}>
              <Text style={styles.streakTitle}>{dailyStreak}-day streak</Text>
              <Text style={styles.streakDescription}>Finish the daily challenge to grow your streak.</Text>
            </View>
          </View>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Your Achievements</Text>
          {Array.from({ length: badges.length / 2 }, (_, row) => (
            <View key={row} style={styles.row}>
              {badges.slice(row * 2, row * 2 + 2).map(({ title, description, icon, lockedIcon, unlocked }) => (
                <Pressable
                  key={title}
                  style={styles.card}
                  accessibilityRole="button"
                  accessibilityLabel={`${title}. ${description}. ${unlocked ? 'Unlocked' : 'Locked'}.`}
                  accessibilityHint={unlocked ? 'Opens the badge preview' : 'Shows how to unlock this badge'}
                  onPress={() => setPreviewTitle(title)}
                >
                  <Image source={unlocked ? icon : lockedIcon} style={styles.badgeIcon} contentFit="contain" accessible={false} />
                  <Text style={styles.badgeTitle}>{title}</Text>
                  <Text style={styles.badgeDescription}>{description}</Text>
                  <View style={[styles.pill, !unlocked && styles.lockedPill]}>
                    <Ionicons name={unlocked ? 'lock-open-outline' : 'lock-closed-outline'} size={12} color={unlocked ? '#137233' : '#626262'} />
                    <Text style={[styles.pillText, !unlocked && styles.lockedText]}>{unlocked ? 'Unlocked' : 'Locked'}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          ))}
        </ScrollView>
      </View>
      <Modal transparent visible={Boolean(preview)} animationType="fade" onRequestClose={closePreview} statusBarTranslucent>
        {preview && (
          <View style={styles.previewOverlay} accessibilityViewIsModal>
            <StatusBar style="light" />
            <Pressable style={StyleSheet.absoluteFill} onPress={closePreview} accessible={false} />
            <View
              style={[styles.previewContent, {
                paddingTop: insets.top,
                paddingBottom: insets.bottom,
                paddingLeft: insets.left,
                paddingRight: insets.right,
              }]}
              pointerEvents="box-none"
            >
              <View style={styles.previewToolbar} pointerEvents="box-none">
                <Pressable
                  style={styles.previewClose}
                  accessibilityRole="button"
                  accessibilityLabel="Close badge preview"
                  onPress={closePreview}
                >
                  <Ionicons name="close" size={24} color="#FFFFFF" />
                </Pressable>
              </View>
              <View style={styles.previewBadge} pointerEvents="none">
                <Image
                  source={preview.unlocked ? preview.icon : preview.lockedIcon}
                  style={[
                    styles.previewImage,
                    preview.unlocked && preview.icon === masterArtistIcon ? styles.masterPreviewImage : styles.previewIconTile,
                  ]}
                  contentFit="contain"
                  accessible={false}
                />
                <Text accessibilityRole="header" style={styles.previewTitle}>{preview.title}</Text>
                <Text style={styles.previewDescription}>{preview.description}</Text>
                {!preview.unlocked && (
                  <View style={styles.previewStatus}>
                    <Ionicons name="lock-closed-outline" size={15} color="#E7E2DF" />
                    <Text style={styles.previewDescription}>Locked</Text>
                  </View>
                )}
                {progress && (
                  <View
                    style={styles.previewProgress}
                    accessible
                    accessibilityRole="progressbar"
                    accessibilityLabel="Achievement progress"
                    accessibilityValue={{ min: 0, now: progress.current, max: progress.goal }}
                  >
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${progress.current / progress.goal * 100}%` }]} />
                    </View>
                    <Text style={styles.previewDescription}>{progress.current} / {progress.goal}</Text>
                  </View>
                )}
              </View>
            </View>
          </View>
        )}
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', backgroundColor: '#F6F0ED' },
  content: { flex: 1, width: '100%', maxWidth: 620 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16 },
  backButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, marginRight: 44, textAlign: 'center', fontFamily: 'Fraunces-Regular', fontSize: 24, color: '#382E2C' },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 12 },
  streak: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 18, overflow: 'hidden', backgroundColor: '#F8E4DE' },
  flame: { width: 42, height: 42 },
  streakCopy: { flex: 1 },
  streakTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 16, color: '#382E2C' },
  streakDescription: { fontFamily: 'Poppins-Regular', fontSize: 11, color: '#5C4843' },
  sectionTitle: { marginTop: 14, marginBottom: 10, fontFamily: 'Fraunces-Regular', fontSize: 19, color: '#382E2C' },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: 12, marginBottom: 10 },
  card: {
    flexBasis: 0, flexGrow: 1, flexShrink: 1, minHeight: 144, minWidth: 0,
    alignItems: 'center', paddingHorizontal: 8,
    paddingVertical: 10, borderRadius: 20, backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#ECE7E5', boxShadow: '0 4px 12px rgba(58, 42, 36, 0.07)',
  },
  badgeIcon: { width: 82, height: 56, marginBottom: 4 },
  badgeTitle: { fontFamily: 'Poppins-SemiBold', fontSize: 14, color: '#33302F', textAlign: 'center' },
  badgeDescription: { flexGrow: 1, flexShrink: 0, maxWidth: '100%', marginBottom: 5, fontFamily: 'Poppins-Regular', fontSize: 10, color: '#6D6664', textAlign: 'center' },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 2,
    borderRadius: 12, borderWidth: 1, borderColor: '#BCD99F', backgroundColor: '#E4F1C5',
  },
  pillText: { fontFamily: 'Poppins-Medium', fontSize: 11, color: '#137233' },
  lockedPill: { borderColor: '#D1CCCC', backgroundColor: '#E3E0E0' },
  lockedText: { color: '#626262' },
  previewOverlay: { flex: 1, backgroundColor: 'rgba(27, 27, 27, 0.98)' },
  previewContent: { flex: 1 },
  previewToolbar: { alignItems: 'flex-end', paddingHorizontal: 20, paddingTop: 12 },
  previewClose: {
    width: 44, height: 44,
    alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: '#3B3B3B',
  },
  previewBadge: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, paddingBottom: 56, gap: 8 },
  previewImage: { width: 190, height: 132, marginBottom: 12 },
  masterPreviewImage: { width: 224, height: 224 },
  previewIconTile: { backgroundColor: '#FFFFFF', borderRadius: 24 },
  previewTitle: { fontFamily: 'Fraunces-Regular', fontSize: 28, color: '#FFFFFF', textAlign: 'center' },
  previewDescription: { fontFamily: 'Poppins-Regular', fontSize: 13, color: '#E7E2DF', textAlign: 'center' },
  previewStatus: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  previewProgress: { width: '100%', maxWidth: 220, alignItems: 'center', gap: 6, marginTop: 4 },
  progressTrack: { width: '100%', height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: '#484442' },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: '#B9DA9A' },
});
