import { Image } from 'expo-image';
import { Pressable, StyleSheet } from 'react-native';
import type { ColoringEvent } from '@/lib/coloring-events';

export default function EventCard({ event, onPress }: { event: ColoringEvent; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${event.title}. ${event.button_text}`} onPress={onPress} style={styles.card}>
      <Image source={{ uri: event.banner_url }} style={styles.banner} contentFit="cover" transition={150} accessible={false} />
    </Pressable>
  );
}
const styles = StyleSheet.create({
  card: { flex: 1, borderRadius: 20, overflow: 'hidden', backgroundColor: '#FFF8F0', minHeight: 166 },
  banner: { flex: 1, width: '100%', aspectRatio: 590 / 292 },
});
