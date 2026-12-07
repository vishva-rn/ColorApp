import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

/**
 * Pinch-to-zoom + drag-to-pan container for the drawing canvas.
 * Used on both platforms to keep zoom and positioning consistent. Taps still reach the artwork: the pan only activates after the finger
 * moves, and when it does it cancels the tap so a drag never paints an area.
 */
const MIN_SCALE = 1;
const MAX_SCALE = 3;

function clampOffset(offset: number, scale: number, content: number, viewport: number) {
  'worklet';
  const max = Math.max(0, (content * scale - viewport) / 2);
  return Math.min(max, Math.max(-max, offset));
}

type Props = {
  children: ReactNode;
  /** width/height of the square canvas being zoomed */
  contentSize: number;
  /** Hint coordinates normalized to the artwork (0–1). */
  focusTarget?: { x: number; y: number };
  style?: StyleProp<ViewStyle>;
};

export default function ZoomableCanvas({ children, contentSize, focusTarget, style }: Props) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startScale = useSharedValue(1);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const panStartX = useSharedValue(0);
  const panStartY = useSharedValue(0);
  const focalX = useSharedValue(0);
  const focalY = useSharedValue(0);
  const viewW = useSharedValue(0);
  const viewH = useSharedValue(0);

  useEffect(() => {
    if (!focusTarget) return;
    const nextScale = MAX_SCALE;
    const nextX = clampOffset((0.5 - focusTarget.x) * contentSize * nextScale, nextScale, contentSize, viewW.value);
    const nextY = clampOffset((0.5 - focusTarget.y) * contentSize * nextScale, nextScale, contentSize, viewH.value);
    const duration = reduceMotion ? 0 : 350;
    scale.value = withTiming(nextScale, { duration });
    x.value = withTiming(nextX, { duration });
    y.value = withTiming(nextY, { duration });
  }, [contentSize, focusTarget, reduceMotion, scale, viewH, viewW, x, y]);

  const onLayout = (event: LayoutChangeEvent) => {
    viewW.value = event.nativeEvent.layout.width;
    viewH.value = event.nativeEvent.layout.height;
    x.value = clampOffset(x.value, scale.value, contentSize, viewW.value);
    y.value = clampOffset(y.value, scale.value, contentSize, viewH.value);
  };

  const settle = () => {
    'worklet';
    if (scale.value <= MIN_SCALE) {
      scale.value = withTiming(MIN_SCALE);
      x.value = withTiming(clampOffset(x.value, MIN_SCALE, contentSize, viewW.value));
      y.value = withTiming(clampOffset(y.value, MIN_SCALE, contentSize, viewH.value));
      return;
    }
    x.value = withTiming(clampOffset(x.value, scale.value, contentSize, viewW.value));
    y.value = withTiming(clampOffset(y.value, scale.value, contentSize, viewH.value));
  };

  const pinch = Gesture.Pinch()
    .onStart((event) => {
      startScale.value = scale.value;
      startX.value = x.value;
      startY.value = y.value;
      // focal point relative to the centre of the canvas area (where the content is centred)
      focalX.value = event.focalX - viewW.value / 2;
      focalY.value = event.focalY - viewH.value / 2;
    })
    .onUpdate((event) => {
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE * 0.85, startScale.value * event.scale));
      const ratio = next / startScale.value;
      const fx = event.focalX - viewW.value / 2;
      const fy = event.focalY - viewH.value / 2;
      // keep the content point under the fingers in place while zooming
      x.value = fx - (focalX.value - startX.value) * ratio;
      y.value = fy - (focalY.value - startY.value) * ratio;
      scale.value = next;
    })
    .onEnd(() => settle());

  const pan = Gesture.Pan()
    .minDistance(8)
    .maxPointers(1)
    .averageTouches(true)
    .onStart(() => {
      panStartX.value = x.value;
      panStartY.value = y.value;
    })
    .onUpdate((event) => {
      x.value = clampOffset(panStartX.value + event.translationX, scale.value, contentSize, viewW.value);
      y.value = clampOffset(panStartY.value + event.translationY, scale.value, contentSize, viewH.value);
    })
    .onEnd(() => settle());

  const gesture = Gesture.Simultaneous(pinch, pan);

  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View style={[styles.area, style]} onLayout={onLayout} collapsable={false}>
        <Animated.View style={animated}>{children}</Animated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1, minHeight: 0, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
