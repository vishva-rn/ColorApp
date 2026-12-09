import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet } from 'react-native';

import { useDrawingMusicPlayback } from '@/hooks/use-drawing-music-playback';

const MUSIC_KEY = 'drawing-music-enabled';
const MUSIC_TRACK = require('../../assets/audio/drawing-music.m4a') as number;

export default function DrawingMusicToggle({ canPlay }: { canPlay: boolean }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [foreground, setForeground] = useState(() => AppState.currentState === 'active');

  useEffect(() => {
    let mounted = true;
    void AsyncStorage.getItem(MUSIC_KEY).catch(() => null).then((value) => {
      if (mounted) setEnabled(value !== 'false');
    });
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  useDrawingMusicPlayback(MUSIC_TRACK, enabled === true && foreground && canPlay);

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel="Drawing music"
      accessibilityState={{ checked: enabled === true, disabled: enabled === null }}
      disabled={enabled === null}
      onPress={() => {
        const next = !enabled;
        setEnabled(next);
        void AsyncStorage.setItem(MUSIC_KEY, String(next)).catch((error) => {
          console.warn('Could not save the drawing music setting', error);
        });
      }}
      style={[styles.button, enabled && styles.enabled]}
    >
      <Ionicons name={enabled ? 'volume-medium-outline' : 'volume-mute-outline'} size={22} color={enabled ? '#574584' : '#655D6B'} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: '#FFFFFF' },
  enabled: { backgroundColor: '#EEE8F8' },
});
