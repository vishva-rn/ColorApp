import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useReducedMotion } from 'react-native-reanimated';

type Props = { width: number; children: ReactNode[] };
const GAP = 12;

export default function FeaturedCarousel({ width, children }: Props) {
  const scroll = useRef<ScrollView>(null);
  const current = useRef(0);
  const [interacting, setInteracting] = useState(false);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const focused = useIsFocused();
  const reduceMotion = useReducedMotion();
  const count = children.length;
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    current.current = 0;
    scroll.current?.scrollTo({ x: 0, animated: false });
  }, [width, count]);
  useEffect(() => {
    if (count < 2 || !active || !focused || reduceMotion || interacting) return;
    const timer = setInterval(() => {
      current.current = (current.current + 1) % count;
      scroll.current?.scrollTo({ x: current.current * (width + GAP), animated: true });
    }, 4_000);
    return () => clearInterval(timer);
  }, [active, count, focused, interacting, reduceMotion, width]);
  if (!count) return null;
  return (
    <ScrollView
      ref={scroll}
      horizontal
      style={{ width }}
      contentContainerStyle={styles.content}
      showsHorizontalScrollIndicator={false}
      snapToInterval={width + GAP}
      decelerationRate="fast"
      directionalLockEnabled
      bounces={false}
      scrollEnabled={count > 1}
      onTouchStart={() => setInteracting(true)}
      onTouchEnd={() => setInteracting(false)}
      onTouchCancel={() => setInteracting(false)}
      onScrollBeginDrag={() => setInteracting(true)}
      onScrollEndDrag={({ nativeEvent }) => {
        current.current = Math.max(0, Math.min(count - 1, Math.round(nativeEvent.contentOffset.x / (width + GAP))));
        setInteracting(false);
      }}
      onMomentumScrollEnd={({ nativeEvent }) => {
        current.current = Math.max(0, Math.min(count - 1, Math.round(nativeEvent.contentOffset.x / (width + GAP))));
        setInteracting(false);
      }}
    >
      {children.map((child, index) => <View key={index} style={{ width, minHeight: Math.max(166, Math.min(220, width * 292 / 590)) }}>{child}</View>)}
    </ScrollView>
  );
}
const styles = StyleSheet.create({ content: { gap: GAP, alignItems: 'stretch' } });
