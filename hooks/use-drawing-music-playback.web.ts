import { Asset } from 'expo-asset';
import { useEffect } from 'react';

export function useDrawingMusicPlayback(track: number, playing: boolean) {
  useEffect(() => {
    if (!playing) return;
    const audio = new Audio(Asset.fromModule(track).uri);
    audio.loop = true;
    audio.volume = 0.6;
    audio.defaultPlaybackRate = 0.9;
    audio.playbackRate = 0.9;
    audio.preservesPitch = true;

    const tryPlay = () => {
      void audio.play().then(() => {
        document.removeEventListener('pointerup', tryPlay);
        document.removeEventListener('keydown', tryPlay);
      }).catch(() => {});
    };
    document.addEventListener('pointerup', tryPlay);
    document.addEventListener('keydown', tryPlay);
    tryPlay();

    return () => {
      document.removeEventListener('pointerup', tryPlay);
      document.removeEventListener('keydown', tryPlay);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    };
  }, [playing, track]);
}
