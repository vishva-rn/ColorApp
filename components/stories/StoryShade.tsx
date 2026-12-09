import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

export default function StoryShade({ color = '#000000' }: { color?: string }) {
  const id = `story-shade-${useId().replace(/\W/g, '')}`;
  return <View pointerEvents="none" style={StyleSheet.absoluteFill} accessible={false}>
    <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" accessible={false}>
    <Defs><LinearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
      <Stop offset="0" stopColor={color} stopOpacity="0" />
      <Stop offset="0.4" stopColor={color} stopOpacity="0" />
      <Stop offset="0.7" stopColor={color} stopOpacity="0.25" />
      <Stop offset="1" stopColor={color} stopOpacity="0.75" />
    </LinearGradient></Defs>
    <Rect width="100" height="100" fill={`url(#${id})`} />
    </Svg>
  </View>;
}
