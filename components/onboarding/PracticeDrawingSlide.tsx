import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import Artwork from '@/components/color-by-number/Artwork';

import { mandala } from './practice-mandala';

const TIME_LIMIT = 20;

type Attempt = {
  phase: 'ready' | 'playing' | 'expired' | 'complete';
  deadline: number;
  seconds: number;
  filled: string[];
  selected: number;
};

const initialAttempt: Attempt = {
  phase: 'ready',
  deadline: 0,
  seconds: TIME_LIMIT,
  filled: [],
  selected: 1,
};

export default function PracticeDrawingSlide({ onContinue }: { onContinue: () => void }) {
  const [attempt, setAttempt] = useState(initialAttempt);
  const { width, height } = useWindowDimensions();
  const artSize = Math.min(width - 72, Math.max(160, height * 0.42), 340);
  const labelTargetSize = artSize * 0.1;
  const { phase, seconds, selected, filled } = attempt;
  const playing = phase === 'playing';
  const countdownDeadline = playing ? attempt.deadline : null;

  useEffect(() => {
    if (countdownDeadline === null) return;

    function tick() {
      const now = Date.now();
      setAttempt((current) => {
        if (current.phase !== 'playing' || current.deadline !== countdownDeadline) return current;
        const remaining = Math.ceil((current.deadline - now) / 1000);
        if (remaining <= 0) return { ...current, phase: 'expired', seconds: 0 };
        return remaining === current.seconds ? current : { ...current, seconds: remaining };
      });
    }

    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [countdownDeadline]);

  function start() {
    const deadline = Date.now() + TIME_LIMIT * 1000;
    setAttempt((current) => (
      current.phase === 'ready' || current.phase === 'expired'
        ? { ...initialAttempt, phase: 'playing', deadline }
        : current
    ));
  }

  function paint(id: string) {
    const now = Date.now();
    setAttempt((current) => {
      if (current.phase !== 'playing') return current;
      if (now >= current.deadline) return { ...current, phase: 'expired', seconds: 0 };
      const region = mandala.regions.find((entry) => entry.id === id);
      if (region?.color !== current.selected || current.filled.includes(id)) return current;

      const nextFilled = [...current.filled, id];
      if (nextFilled.length === mandala.regions.length) {
        return { ...current, filled: nextFilled, phase: 'complete' };
      }

      // Move to the next color when all areas for the current color are filled.
      const nextColor = mandala.regions.find((entry) => !nextFilled.includes(entry.id))?.color;
      const hasCurrentColor = mandala.regions.some((entry) => (
        entry.color === current.selected && !nextFilled.includes(entry.id)
      ));
      return {
        ...current,
        filled: nextFilled,
        selected: hasCurrentColor ? current.selected : nextColor ?? current.selected,
      };
    });
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text accessibilityRole="header" style={styles.title}>Color a mandala</Text>
        <Text style={styles.instructions}>
          Tap the highlighted areas. Fill all {mandala.regions.length} in {TIME_LIMIT} seconds.
        </Text>

        <View style={styles.card}>
          <View style={styles.timerRow}>
            <View style={styles.timerLabel}>
              <Ionicons name="timer-outline" size={18} color="#574049" accessible={false} />
              <Text style={styles.timerText}>{phase === 'complete' ? 'Complete' : `${seconds}s left`}</Text>
            </View>
            <Text style={styles.progressText}>{filled.length} / {mandala.regions.length} colored</Text>
          </View>
          <View style={styles.timerTrack}>
            <View style={[styles.timerFill, { width: phase === 'complete' ? '100%' : `${seconds / TIME_LIMIT * 100}%` }]} />
          </View>
          <View style={[styles.artwork, { width: artSize, height: artSize }]}>
            <View style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <Artwork
                art={mandala}
                filled={filled}
                hideNumbers
                selected={playing ? selected : undefined}
                onRegion={playing ? paint : undefined}
              />
            </View>
            {mandala.regions.map(({ id, label, color, x, y }) => {
              if (filled.includes(id)) return null;
              const active = playing && selected === color;
              return (
                <TouchableOpacity
                  key={id}
                  accessibilityRole="button"
                  accessibilityLabel={`${label}, color ${color}`}
                  accessibilityState={{ disabled: !playing }}
                  activeOpacity={1}
                  disabled={!playing}
                  onPress={() => paint(id)}
                  style={[styles.areaLabel, {
                    left: artSize * x / mandala.size - labelTargetSize / 2,
                    top: artSize * y / mandala.size - labelTargetSize / 2,
                    width: labelTargetSize,
                    height: labelTargetSize,
                  }]}
                >
                  <Text
                    allowFontScaling={false}
                    style={[styles.areaNumber, active && styles.activeAreaNumber, { fontSize: Math.min(16, artSize * 0.05) }]}
                  >
                    {color}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={styles.palette}>
            {mandala.palette.map((color, index) => {
              const number = index + 1;
              const active = playing && selected === number;
              const finished = !mandala.regions.some((region) => region.color === number && !filled.includes(region.id));
              const disabled = !playing || finished;
              return (
                <TouchableOpacity
                  key={color}
                  accessibilityRole="button"
                  accessibilityLabel={finished ? `Color ${number} complete` : `Color ${number}`}
                  accessibilityState={{ selected: active, disabled }}
                  disabled={disabled}
                  onPress={() => setAttempt((current) => (
                    current.phase === 'playing' ? { ...current, selected: number } : current
                  ))}
                  style={[styles.swatchRing, active && styles.swatchSelected]}
                >
                  <View style={[styles.swatch, { backgroundColor: color }]}>
                    {finished
                      ? <Ionicons name="checkmark" size={18} color="#312828" accessible={false} />
                      : <Text style={styles.swatchNumber}>{number}</Text>}
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={styles.footer}>
          {phase === 'ready' && <ActionButton label="Start coloring" onPress={start} />}
          {phase === 'expired' && (
            <>
              <Text accessibilityLiveRegion="polite" style={styles.status}>Time’s up! Try again.</Text>
              <ActionButton label="Try again" onPress={start} />
            </>
          )}
          {phase === 'complete' && (
            <>
              <Text accessibilityLiveRegion="polite" style={styles.status}>Beautifully done!</Text>
              <ActionButton label="Continue" onPress={onContinue} />
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function ActionButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" onPress={onPress} activeOpacity={0.8} style={styles.button}>
      <Text style={styles.buttonLabel}>{label}</Text>
      <Ionicons name="arrow-forward" size={20} color="#FFFFFF" accessible={false} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F7F2EF' },
  content: {
    flexGrow: 1, width: '100%', maxWidth: 440, alignSelf: 'center',
    justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 20,
  },
  title: { fontFamily: 'Fraunces-Regular', fontSize: 32, color: '#312828', textAlign: 'center' },
  instructions: {
    fontFamily: 'Poppins-Regular', fontSize: 14, color: '#645353', textAlign: 'center',
    marginTop: 6, marginBottom: 16,
  },
  card: {
    borderRadius: 24, borderWidth: 1, borderColor: '#EBE1DB',
    backgroundColor: '#FFFFFF', padding: 14, alignItems: 'center',
  },
  timerRow: {
    alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap',
    justifyContent: 'space-between', alignItems: 'center', gap: 8,
  },
  timerLabel: {
    flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 14,
    backgroundColor: '#F7F2EF', paddingHorizontal: 9, paddingVertical: 5,
  },
  timerText: { fontFamily: 'Poppins-SemiBold', fontSize: 13, color: '#574049', fontVariant: ['tabular-nums'] },
  progressText: { fontFamily: 'Poppins-Regular', fontSize: 12, color: '#645353' },
  timerTrack: {
    alignSelf: 'stretch', height: 5, borderRadius: 5, marginTop: 10,
    backgroundColor: '#F7F2EF', overflow: 'hidden',
  },
  timerFill: { height: '100%', borderRadius: 5, backgroundColor: '#D994A5' },
  artwork: { maxWidth: '100%' },
  areaLabel: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  areaNumber: { fontFamily: 'Poppins-SemiBold', color: '#685A6D' },
  activeAreaNumber: { color: '#47367F' },
  palette: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  swatchRing: {
    width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: 'transparent',
    alignItems: 'center', justifyContent: 'center',
  },
  swatchSelected: { borderColor: '#312828' },
  swatch: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  swatchNumber: { fontFamily: 'Poppins-SemiBold', fontSize: 16, color: '#312828' },
  footer: { minHeight: 95, paddingTop: 14, gap: 8 },
  status: { fontFamily: 'Poppins-Medium', fontSize: 14, color: '#574049', textAlign: 'center' },
  button: {
    minHeight: 54, borderRadius: 28, padding: 12, backgroundColor: '#3A3A3A',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
  },
  buttonLabel: { flexShrink: 1, fontFamily: 'Poppins-SemiBold', fontSize: 15, color: '#FFFFFF' },
});
