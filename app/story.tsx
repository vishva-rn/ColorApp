import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';

import { chapterImage, chapterProgress, useDrawingStory, type StoryChapter } from '@/lib/drawing-stories';
import { loadProgress } from '@/lib/number-progress';
import { getCachedDrawing } from '@/lib/catalog-drawing';
import Artwork from '@/components/color-by-number/Artwork';
import StoryFeedback from '@/components/stories/StoryFeedback';

export default function StoryPage() {
  const { storyId } = useLocalSearchParams<{ storyId?: string }>();
  return <StoryChapters key={storyId} storyId={storyId} />;
}

function StoryChapters({ storyId }: { storyId?: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { data, loading, error, refresh, retry } = useDrawingStory(storyId);
  const [progress, setProgress] = useState(loadProgress);
  useFocusEffect(useCallback(() => { setProgress(loadProgress()); retry(); }, [retry]));
  const chapters = data?.chapters ?? [];
  const completed = chapters.filter((chapter) => chapterProgress(chapter, progress).complete).length;
  const colorsFinished = chapters.reduce((total, chapter) => total + chapterProgress(chapter, progress).count, 0);
  const next = chapters.find((chapter) => !chapterProgress(chapter, progress).complete);
  const started = colorsFinished > 0;
  const story = data?.story;
  function openChapter(chapter: StoryChapter) {
    router.push({ pathname: '/drawing', params: { artId: chapter.drawing_id, storyId } });
  }
  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: 24 + insets.bottom }]} refreshControl={<RefreshControl tintColor="#3A3A3A" colors={['#3A3A3A']} refreshing={loading && Boolean(data)} onRefresh={() => { setProgress(loadProgress()); void refresh(); }} />}>
      {story && <>
        <View style={styles.hero}>
          <Image source={{ uri: story.banner_url }} cachePolicy="memory-disk" contentFit="cover" style={styles.banner} accessible={false} />
        </View>
        <View style={styles.body}>
          <Text accessibilityRole="header" style={styles.title}>{story.title}</Text>
          {story.description ? <Text style={styles.description}>{story.description}</Text> : null}
          {chapters.length > 0 && <>
            <View style={styles.summary}>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{completed} / {chapters.length}</Text>
                <View style={styles.statLabelRow}><Ionicons name="checkmark-circle-outline" size={14} color="#817684" /><Text style={styles.statLabel}>Drawings finished</Text></View>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={styles.statValue}>{colorsFinished}</Text>
                <View style={styles.statLabelRow}><Ionicons name="brush-outline" size={14} color="#817684" /><Text style={styles.statLabel}>Areas colored</Text></View>
              </View>
            </View>
            <View style={styles.grid}>
              {chapters.map((chapter, index) => {
                const status = chapterProgress(chapter, progress);
                const image = chapterImage(chapter.outline_path, chapter.outline_url_server);
                const saved = status.count ? getCachedDrawing(chapter.drawing_id) : undefined;
                return <Pressable key={chapter.position} accessibilityRole="button" accessibilityLabel={`Chapter ${index + 1}: ${chapter.title}, ${status.complete ? 'completed' : `${status.percent}% complete`}`} onPress={() => openChapter(chapter)} style={styles.tile}>
                  <View pointerEvents="none" style={styles.artwork}>
                    {saved ? <Artwork art={saved} filled={progress[chapter.drawing_id] ?? []} hideNumbers /> : image ? <Image source={image} cachePolicy="memory-disk" contentFit="contain" style={styles.thumbnail} accessible={false} /> : <Ionicons name="color-palette-outline" size={44} color="#A49B90" />}
                  </View>
                  <View style={[styles.chapterBadge, status.complete && styles.completedBadge]}>
                    {status.complete ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : <Text style={styles.chapterNumber}>{index + 1}</Text>}
                  </View>
                  {status.count > 0 && !status.complete && <View style={styles.progressBadge}><Text style={styles.progressText}>{status.percent}%</Text></View>}
                </Pressable>;
              })}
            </View>
            <Pressable accessibilityRole="button" style={styles.continueButton} onPress={() => openChapter(next ?? chapters[0])}>
              <Text style={styles.continueLabel}>{next ? started ? 'Continue story' : 'Start story' : 'View story again'}</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            </Pressable>
          </>}
          <StoryFeedback loading={false} error={error} empty={!error && !loading && !chapters.length ? 'The first chapter is coming soon.' : undefined} retry={retry} />
        </View>
      </>}
      {!story && <StoryFeedback loading={loading} error={error} empty={!loading && !error ? 'This story is not available right now.' : undefined} retry={retry} />}
    </ScrollView>
    <Pressable accessibilityRole="button" accessibilityLabel="Back to stories" onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)/stories')} style={[styles.back, { top: insets.top + 12 }]}><Ionicons name="arrow-back" size={24} color="#3A3A3A" /></Pressable>
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F7F2EF' },
  scroll: { flex: 1, width: '100%', maxWidth: 820, alignSelf: 'center' },
  content: { paddingBottom: 36 },
  hero: { width: '100%', aspectRatio: 1.2, backgroundColor: '#E8E1DB' },
  banner: { width: '100%', height: '100%' },
  back: { position: 'absolute', left: 14, top: 14, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  body: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 24, marginTop: -22, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: '#F7F2EF' },
  title: { fontFamily: 'Poppins-SemiBold', fontSize: 24, lineHeight: 32, color: '#3A3A3A' },
  description: { fontFamily: 'Poppins-Regular', fontSize: 13, lineHeight: 22, color: '#817684', marginTop: 8, marginBottom: 8 },
  summary: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 20, marginVertical: 20, paddingVertical: 16 },
  stat: { flex: 1, alignItems: 'center', gap: 5 },
  statValue: { fontFamily: 'Poppins-SemiBold', color: '#3A3A3A', fontSize: 19 },
  statLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statLabel: { fontFamily: 'Poppins-Regular', fontSize: 11, color: '#817684' },
  statDivider: { width: 1, height: 32, backgroundColor: '#F0ECE7' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48%', flexGrow: 1, flexBasis: '46%', maxWidth: '49%', aspectRatio: 1, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 6, overflow: 'hidden' },
  artwork: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  thumbnail: { width: '100%', height: '100%' },
  chapterBadge: { position: 'absolute', left: 7, top: 7, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center' },
  chapterNumber: { fontFamily: 'Poppins-Medium', fontSize: 11, color: '#3A3A3A' },
  completedBadge: { backgroundColor: '#36634E' },
  progressBadge: { position: 'absolute', bottom: 7, right: 7, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: '#3A3A3A' },
  progressText: { fontFamily: 'Poppins-Medium', fontSize: 10, color: '#FFFFFF' },
  continueButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#3A3A3A', borderRadius: 24, paddingVertical: 13, marginTop: 24 },
  continueLabel: { fontFamily: 'Poppins-Medium', fontSize: 13, color: '#FFFFFF' },
});
