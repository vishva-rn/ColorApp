import { type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

/**
 * Pinch-to-zoom + drag-to-pan container for the drawing canvas.
 * Android's ScrollView has no pinch zoom (maximumZoomScale is iOS-only), so the drawing screen
 * uses this on Android. Taps still reach the artwork: the pan only activates after the finger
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
  style?: StyleProp<ViewStyle>;
};

export default function ZoomableCanvas({ children, contentSize, style }: Props) {
  const scale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startScale = useSharedValue(1);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const focalX = useSharedValue(0);
  const focalY = useSharedValue(0);
  const viewW = useSharedValue(0);
  const viewH = useSharedValue(0);

  const onLayout = (event: LayoutChangeEvent) => {
    viewW.value = event.nativeEvent.layout.width;
    viewH.value = event.nativeEvent.layout.height;
  };

  const settle = () => {
    'worklet';
    if (scale.value <= MIN_SCALE) {
      scale.value = withTiming(MIN_SCALE);
      x.value = withTiming(0);
      y.value = withTiming(0);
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
    .averageTouches(true)
    .onStart(() => {
      startX.value = x.value;
      startY.value = y.value;
    })
    .onUpdate((event) => {
      if (scale.value <= MIN_SCALE) return;
      x.value = clampOffset(startX.value + event.translationX, scale.value, contentSize, viewW.value);
      y.value = clampOffset(startY.value + event.translationY, scale.value, contentSize, viewH.value);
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
  area: { flex: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingVertical: 12 },
});
