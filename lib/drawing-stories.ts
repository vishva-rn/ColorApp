import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { catalogKey, catalogUrl } from './catalog-config';
import { catalogImageSource, preferServer } from './catalog-image';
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

const MAX_AGE = 15 * 60_000;
type Entry = { fetchedAt: number; data: unknown };
const memory = new Map<string, Entry>();
const pending = new Map<string, Promise<unknown>>();
const cacheKey = (key: string) => `drawing-stories:v1:${key}`;

async function requestRows<T>(table: string, query: URLSearchParams): Promise<T[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(`${catalogUrl}/rest/v1/${table}?${query}`, {
      headers: { apikey: catalogKey }, signal: controller.signal,
    });
    if (!response.ok) throw new Error('Could not load stories');
    const rows: unknown = await response.json();
    if (!Array.isArray(rows)) throw new Error('Invalid story response');
    return rows as T[];
  } finally { clearTimeout(timeout); }
}

async function readEntry(key: string) {
  const hit = memory.get(key);
  if (hit) return hit;
  try {
    const raw = await AsyncStorage.getItem(cacheKey(key));
    const entry = raw ? JSON.parse(raw) as Entry : undefined;
    if (entry && typeof entry.fetchedAt === 'number' && entry.data !== undefined) {
      memory.set(key, entry);
      return entry;
    }
  } catch { /* A network request can recover missing or invalid saved data. */ }
}

async function loadResource<T>(key: string, loader: () => Promise<T>, force: boolean): Promise<T> {
  const entry = await readEntry(key);
  const age = Date.now() - (entry?.fetchedAt ?? 0);
  if (!force && entry && age >= 0 && age < MAX_AGE) {
    console.log(`[Data] story ${key}: LOCAL (saved ${Math.round(age / 60_000)} min ago) - no Supabase call`);
    return entry.data as T;
  }
  console.log(`[Data] story ${key}: SUPABASE`);
  const running = pending.get(key);
  if (running) return running as Promise<T>;
  const job = (async () => {
    const data = await loader();
    const next = { fetchedAt: Date.now(), data };
    memory.set(key, next);
    await AsyncStorage.setItem(cacheKey(key), JSON.stringify(next)).catch(() => {});
    return data;
  })();
  pending.set(key, job);
  try { return await job; } finally { pending.delete(key); }
}

function useStoryResource<T>(key: string | undefined, loader: () => Promise<T>) {
  const [state, setState] = useState<{ key?: string; data?: T; loading: boolean; error: boolean }>({ loading: Boolean(key), error: false });
  const [attempt, setAttempt] = useState({ value: 0, force: false });
  const refresh = useCallback((force = true) => setAttempt((current) => ({ value: current.value + 1, force })), []);
  useEffect(() => {
    if (!key) return;
    let active = true;
    setState((current) => ({ key, data: current.key === key ? current.data : undefined, loading: true, error: false }));
    void (async () => {
      const cached = await readEntry(key);
      if (active && cached) setState({ key, data: cached.data as T, loading: true, error: false });
      const data = await loadResource(key, loader, attempt.force);
      if (active) setState({ key, data, loading: false, error: false });
    })().catch(() => {
      if (active) setState((current) => ({ ...current, loading: false, error: true }));
    });
    return () => { active = false; };
  }, [key, loader, attempt]);
  return { data: state.key === key ? state.data : undefined, loading: Boolean(key) && (state.key !== key || state.loading), error: state.key === key && state.error, refresh };
}

async function listStories() {
  const stories: DrawingStory[] = [];
  for (let offset = 0; ; offset += 100) {
    const rows = await requestRows<StoryRow>('drawing_stories', new URLSearchParams({
      select: 'id,title,description,banner_url,banner_url_server', order: 'sort_order.asc,id.asc', limit: '100', offset: String(offset),
    }));
    stories.push(...rows.map(withServerBanner));
    if (rows.length < 100) return stories;
  }
}

export function useDrawingStories() { return useStoryResource('list', listStories); }

export function useDrawingStory(id?: string) {
  const loader = useCallback(async (): Promise<StoryDetail> => {
    const [row] = await requestRows<StoryRow>('drawing_stories', new URLSearchParams({ select: 'id,title,description,banner_url,banner_url_server', id: `eq.${id}`, limit: '1' }));
    if (!row) return { story: null, chapters: [] };
    const story = withServerBanner(row);
    const chapters: StoryChapter[] = [];
    for (let offset = 0; ; offset += 100) {
      const rows = await requestRows<StoryChapter>('drawing_story_chapters', new URLSearchParams({
        select: 'story_id,position,drawing_id,title,caption,outline_path,outline_url_server,region_ids', story_id: `eq.${id}`,
        order: 'position.asc', limit: '100', offset: String(offset),
      }));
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

/** Prefer our image server for the banner; keep the Supabase URL for rows without one. */
function withServerBanner({ banner_url_server, ...story }: StoryRow): DrawingStory {
  return { ...story, banner_url: preferServer(banner_url_server, story.banner_url) };
}
