import { useCallback } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';

import { useDrawingStories } from '@/lib/drawing-stories';
import StoryFeedback from '@/components/stories/StoryFeedback';
import StoryShade from '@/components/stories/StoryShade';

export default function StoriesTab() {
  const router = useRouter();
  const { data: stories, loading, error, refresh } = useDrawingStories();
  useFocusEffect(useCallback(() => { refresh(false); }, [refresh]));
  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
    <FlatList
      style={styles.list}
      data={stories ?? []}
      keyExtractor={({ id }) => id}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshing={loading && Boolean(stories)}
      onRefresh={() => refresh()}
      renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={`Read ${item.title}`} onPress={() => router.push({ pathname: '/story', params: { storyId: item.id } })} style={styles.card}>
        <Image source={{ uri: item.banner_url }} cachePolicy="memory-disk" contentFit="cover" style={styles.banner} accessible={false} />
        <StoryShade />
        <View style={styles.caption}>
          <Text numberOfLines={2} style={styles.title}>{item.title}</Text>
          {item.description ? <Text numberOfLines={2} style={styles.description}>{item.description}</Text> : null}
        </View>
      </Pressable>}
      ListFooterComponent={<StoryFeedback loading={loading && !stories} error={error} empty={!stories?.length && !error ? 'New stories are on their way. Come back soon.' : undefined} retry={() => refresh()} />}
    />
  </SafeAreaView>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F7F2EF' },
  list: { flex: 1, width: '100%', maxWidth: 820, alignSelf: 'center' },
  content: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 24 },
  card: { width: '100%', aspectRatio: 1.65, backgroundColor: '#63783D', borderRadius: 14, overflow: 'hidden', marginBottom: 12 },
  banner: { width: '100%', height: '100%' },
  caption: { position: 'absolute', bottom: 14, left: 14, right: 14 },
  title: { fontFamily: 'Poppins-SemiBold', fontSize: 18, lineHeight: 25, color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.4)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  description: { fontFamily: 'Poppins-Regular', fontSize: 12, lineHeight: 18, color: '#F3F0E7', marginTop: 4 },
});
