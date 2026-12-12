import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { catalogPath } from './catalog-config';
import { catalogImageSource, preferServer } from './catalog-image';
import { fetchCached, readCached, useDataVersion } from './data-cache';
import type { ArtProgress } from './number-progress';

export type DrawingStory = { id: string; title: string; description: string; banner_url: string };
export type StoryChapter = {
  story_id: string;
  position: number;
  drawing_id: string;
  title: string;
  caption: string;
  outline_path: string | null;
  outline_url_server?: string | null;
  region_ids: string[];
};
export type StoryDetail = { story: DrawingStory | null; chapters: StoryChapter[] };

type Entry = { fetchedAt: number; data: unknown };
const cacheKey = (key: string) => `drawing-stories:v1:${key}`;

async function requestRows<T>(path: string, localOnly: boolean): Promise<T[]> {
  if (localOnly) {
    const saved = readCached<T[]>('stories', path);
    if (!Array.isArray(saved)) throw new Error('No saved story response');
    return saved;
  }
  const rows = await fetchCached<unknown>('stories', path);
  if (!Array.isArray(rows)) throw new Error('Invalid story response');
  return rows as T[];
}

async function readEntry(key: string) {
  try {
    const raw = await AsyncStorage.getItem(cacheKey(key));
    const entry = raw ? JSON.parse(raw) as Entry : undefined;
    if (entry && typeof entry.fetchedAt === 'number' && entry.data !== undefined) {
      if (key === 'list' && Array.isArray(entry.data)) {
        entry.data = entry.data.map(withServerBanner);
      } else if (key.startsWith('story:') && (entry.data as StoryDetail | undefined)?.story) {
        const detail = entry.data as StoryDetail;
        entry.data = { ...detail, story: withServerBanner(detail.story!) };
      }
      return entry;
    }
  } catch { /* A network request can recover missing or invalid saved data. */ }
}

function useStoryResource<T>(key: string | undefined, loader: (localOnly: boolean) => Promise<T>) {
  const [state, setState] = useState<{ key?: string; data?: T; loading: boolean; error: boolean }>({ loading: Boolean(key), error: false });
  const [attempt, setAttempt] = useState(0);
  const version = useDataVersion('stories');
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const refresh = useCallback(async () => {
    if (!key) return;
    const data = await loader(true).catch(() => undefined);
    if (data !== undefined) setState((current) => current.key === key
      ? { ...current, data, error: false }
      : current);
  }, [key, loader]);
  useEffect(() => {
    if (!key) return;
    let active = true;
    setState((current) => ({ key, data: current.key === key ? current.data : undefined, loading: true, error: false }));
    void (async () => {
      const cached = await readEntry(key);
      if (!active) return;
      if (cached) setState((current) => ({ ...current, data: current.data ?? (cached.data as T) }));
      const data = await loader(false);
      if (active) setState({ key, data, loading: false, error: false });
    })().catch(() => {
      if (active) setState((current) => ({ ...current, loading: false, error: current.data === undefined }));
    });
    return () => { active = false; };
  }, [key, loader, attempt, version]);
  return { data: state.key === key ? state.data : undefined, loading: Boolean(key) && (state.key !== key || state.loading), error: state.key === key && state.error, refresh, retry };
}

async function listStories(localOnly: boolean) {
  const stories: DrawingStory[] = [];
  for (let offset = 0; ; offset += 100) {
    const rows = await requestRows<StoryRow>(catalogPath('/stories', { offset }), localOnly);
    stories.push(...rows.map(withServerBanner));
    if (rows.length < 100) return stories;
  }
}

export function useDrawingStories() { return useStoryResource('list', listStories); }

export function useDrawingStory(id?: string) {
  const loader = useCallback(async (localOnly: boolean): Promise<StoryDetail> => {
    if (!id) return { story: null, chapters: [] };
    const [row] = await requestRows<StoryRow>(catalogPath('/stories', { id }), localOnly);
    if (!row) return { story: null, chapters: [] };
    const story = withServerBanner(row);
    const chapters: StoryChapter[] = [];
    for (let offset = 0; ; offset += 100) {
      const rows = await requestRows<StoryChapter>(catalogPath('/stories/pages', { storyId: id, offset }), localOnly);
      chapters.push(...rows);
      if (rows.length < 100) return { story, chapters };
    }
  }, [id]);
  return useStoryResource(id ? `story:${id}` : undefined, loader);
}

export function chapterProgress(chapter: StoryChapter, progress: ArtProgress) {
  const filled = new Set(progress[chapter.drawing_id] ?? []);
  const total = chapter.region_ids.length;
  const count = chapter.region_ids.filter((id) => filled.has(id)).length;
  return { count, percent: total ? Math.floor(count / total * 100) : 0, complete: total > 0 && count === total };
}

export function nextStoryChapter(chapters: StoryChapter[], drawingId: string) {
  const index = chapters.findIndex((chapter) => chapter.drawing_id === drawingId);
  return index < 0 ? undefined : chapters[index + 1];
}

export function chapterImage(path: string | null, serverUrl?: string | null) {
  return catalogImageSource(path, serverUrl);
}

type StoryRow = DrawingStory & { banner_url_server?: string | null };

/** Prefer the existing image CDN; fetch legacy catalog images through the API. */
function withServerBanner({ banner_url_server, ...story }: StoryRow): DrawingStory {
  return { ...story, banner_url: preferServer(banner_url_server, story.banner_url) };
}
