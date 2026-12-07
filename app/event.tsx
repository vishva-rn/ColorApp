import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { EVENT_PAGE_SIZE, eventDrawingArtwork, fetchColoringEvent, fetchEventDrawings, type ColoringEvent, type EventDrawing } from '@/lib/coloring-events';
import Artwork from '@/components/color-by-number/Artwork';
import { loadProgress } from '@/lib/number-progress';

export default function EventPage() {
  const { eventId } = useLocalSearchParams<{ eventId?: string }>();
  return <EventGallery key={eventId} eventId={eventId} />;
}

function EventGallery({ eventId }: { eventId?: string }) {
  const router = useRouter();
  const [event, setEvent] = useState<ColoringEvent | null>(null);
  const [drawings, setDrawings] = useState<EventDrawing[]>([]);
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [width, setWidth] = useState(0);
  const [progress, setProgress] = useState(loadProgress);
  useFocusEffect(useCallback(() => {
    setProgress(loadProgress());
  }, []));

  useEffect(() => {
    const controller = new AbortController();
    if (!eventId) { setLoading(false); return; }
    setLoading(true);
    setError(false);
    void (async () => {
      const current = await fetchColoringEvent(eventId, controller.signal);
      if (!current) {
        setEvent(null);
        setDrawings([]);
        setHasMore(false);
        return;
      }
      const rows = await fetchEventDrawings(eventId, page * EVENT_PAGE_SIZE, controller.signal);
      if (controller.signal.aborted) return;
      setEvent(current);
      setHasMore(rows.length > EVENT_PAGE_SIZE);
      setDrawings((previous) => {
        const merged = page === 0 ? [] : previous;
        return [...new Map([...merged, ...rows.slice(0, EVENT_PAGE_SIZE)].map((row) => [row.id, row])).values()];
      });
    })().catch(() => {
      if (!controller.signal.aborted) setError(true);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [eventId, page, attempt]);

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to Canvas" onPress={() => router.canGoBack() ? router.back() : router.replace('/(tabs)')} style={styles.back}>
          <Ionicons name="chevron-back" size={24} color="#3A3A3A" />
        </Pressable>
        <Text style={styles.heading}>{event?.title ?? 'Seasonal drawings'}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content} directionalLockEnabled alwaysBounceHorizontal={false} showsHorizontalScrollIndicator={false}>
        {event && <>
          <Image source={{ uri: event.banner_url }} style={styles.banner} contentFit="cover" accessible={false} />
          {event.description ? <Text style={styles.description}>{event.description}</Text> : null}
        </>}
        <View style={styles.grid} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
          {width > 0 && drawings.map((drawing) => {
            const filled = progress[drawing.id] ?? [];
            const painted = new Set(filled);
            const filledCount = drawing.regions.filter(({ id }) => painted.has(id)).length;
            const complete = drawing.regions.length > 0 && filledCount === drawing.regions.length;
            const percentage = drawing.regions.length ? Math.floor(filledCount / drawing.regions.length * 100) : 0;
            return (
            <Pressable key={drawing.id} accessibilityRole="button" accessibilityLabel={`${drawing.title}, ${complete ? 'completed' : `${percentage}% complete`}`} onPress={() => router.push({ pathname: '/drawing', params: { artId: drawing.id } })} style={[styles.tile, { width: (width - 12) / 2 }]}>
              <View pointerEvents="none" style={styles.preview}>
                <Artwork art={eventDrawingArtwork(drawing)} filled={filled} outlineOnly={filledCount === 0} hideNumbers />
              </View>
              <Text style={styles.tileTitle}>{drawing.title}</Text>
              <Text style={[styles.progressLabel, complete && styles.completedLabel]}>{complete ? 'Completed' : `${percentage}% complete`}</Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${percentage}%` }, complete && styles.completedFill]} />
              </View>
            </Pressable>
            );
          })}
        </View>
        {loading && <ActivityIndicator style={styles.message} accessibilityLabel="Loading event drawings" />}
        {!loading && !error && !drawings.length && <Text style={styles.message}>{event ? 'New pictures are coming soon. Check back for new drawings!' : 'This event is not available right now.'}</Text>}
        {error && <View style={styles.message}>
          <Text style={styles.description}>Couldn’t load the drawings.</Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)} style={styles.button}><Text style={styles.buttonText}>Try again</Text></Pressable>
        </View>}
        {!loading && !error && hasMore && <Pressable accessibilityRole="button" onPress={() => { setLoading(true); setPage((value) => value + 1); }} style={styles.button}><Text style={styles.buttonText}>Load more</Text></Pressable>}
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FAF8F5' },
  header: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  back: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  heading: { flex: 1, fontFamily: 'Poppins-SemiBold', fontSize: 20, color: '#3A3A3A' },
  content: { padding: 20, paddingBottom: 32 },
  banner: { width: '100%', aspectRatio: 2, borderRadius: 20, backgroundColor: '#FFF8F0' },
  description: { fontFamily: 'Poppins-Regular', fontSize: 13, color: '#68616B', marginVertical: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { padding: 8, borderRadius: 16, backgroundColor: '#FFFFFF' },
  preview: { width: '100%', aspectRatio: 1, borderRadius: 10 },
  tileTitle: { fontFamily: 'Poppins-Medium', fontSize: 12, marginTop: 6, color: '#3A3A3A' },
  progressLabel: { fontFamily: 'Poppins-Regular', fontSize: 11, color: '#68616B', marginTop: 4 },
  completedLabel: { color: '#36634E' },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: '#E8E4E0', overflow: 'hidden', marginTop: 6, marginBottom: 4 },
  progressFill: { height: '100%', backgroundColor: '#3A3A3A', borderRadius: 2 },
  completedFill: { backgroundColor: '#36634E' },
  message: { marginVertical: 30, textAlign: 'center', color: '#68616B', alignItems: 'center' },
  button: { alignSelf: 'center', borderRadius: 24, backgroundColor: '#3A3A3A', paddingHorizontal: 24, paddingVertical: 13, marginTop: 20 },
  buttonText: { fontFamily: 'Poppins-Medium', color: '#FFFFFF', fontSize: 14 },
});
