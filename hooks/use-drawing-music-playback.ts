import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioSource } from 'expo-audio';
import { useEffect } from 'react';
import { AppState } from 'react-native';

export function useDrawingMusicPlayback(track: AudioSource, playing: boolean) {
  useEffect(() => {
    if (!playing) return;
    let active = true;
    let player: AudioPlayer | undefined;

    void setAudioModeAsync({
      playsInSilentMode: false,
      interruptionMode: 'mixWithOthers',
      shouldPlayInBackground: false,
    }).then(() => {
      if (!active || AppState.currentState !== 'active') return;
      player = createAudioPlayer(track);
      player.loop = true;
      player.volume = 0.6;
      player.shouldCorrectPitch = true;
      player.setPlaybackRate(0.9);
      player.play();
    }).catch(() => {});

    return () => {
      active = false;
      player?.pause();
      player?.release();
    };
  }, [playing, track]);
}
