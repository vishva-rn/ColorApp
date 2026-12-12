import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { catalogFetch } from './catalog-config';
import { catalogImageSource, migrateCachedImage } from './catalog-image';
import { dataVersion, useDataVersion } from './data-cache';
import { fetchEventDrawing } from './coloring-events';
import type { ArtGradient, ArtRegion, NumberArt } from './number-art';

type DrawingRow = {
  id: string;
  title: string;
  category_id: string;
  category_label?: string | null;
  outline_path: string | null;
  painted_path?: string | null;
  outline_url_server?: string | null;
  painted_url_server?: string | null;
  size: number | null;
  line_width: number | null;
  palette: string[];
  gradients?: ArtGradient[] | null;
  regions: ArtRegion[];
  extra_category_ids: string[];
};

/** Full page data for one picture. Cached on the device after the first open, so it works offline. */
export type FullDrawing = NumberArt & { categoryIds: string[] };

const PREFIX = 'catalog-drawing-';
const memory = new Map<string, FullDrawing>();
const fetchedAt = new Map<string, number>();
const EVENT_PREFIX = 'event-';
let warmed = false;

function cacheFile(id: string) {
  return new File(Paths.document, `${PREFIX}${encodeURIComponent(id)}.json`);
}

function toFull(row: DrawingRow): FullDrawing {
  if (!row.palette?.length || !row.regions?.length) throw new Error('Invalid catalog drawing');
  return {
    id: row.id,
    title: row.title,
    category: row.category_label ?? '',
    categoryIds: [row.category_id, ...(row.extra_category_ids ?? [])],
    size: row.size ?? undefined,
    lineWidth: row.line_width ?? undefined,
    palette: row.palette,
    // Optional shading per colour; only used when it matches the palette exactly.
    gradients: row.gradients?.length === row.palette.length ? row.gradients : undefined,
    regions: row.regions,
    outline: catalogImageSource(row.outline_path, row.outline_url_server),
    painted: catalogImageSource(row.painted_path ?? null, row.painted_url_server),
  };
}

function parse(raw: string | null | undefined): FullDrawing | undefined {
  if (!raw) return undefined;
  try {
    const art = JSON.parse(raw) as FullDrawing;
    return art?.regions?.length ? { ...art, outline: migrateCachedImage(art.outline), painted: migrateCachedImage(art.painted) } : undefined;
  } catch {
    return undefined;
  }
}

export function getCachedDrawing(id: string): FullDrawing | undefined {
  const hit = memory.get(id);
  if (hit) return hit;
  try {
    const raw = Platform.OS === 'web'
      ? globalThis.localStorage?.getItem(`${PREFIX}${id}`)
      : (cacheFile(id).exists ? cacheFile(id).textSync() : null);
    const art = parse(raw);
    if (art) {
      memory.set(id, art);
      const timestamp = (JSON.parse(raw!) as { fetchedAt?: number }).fetchedAt;
      if (typeof timestamp === 'number') fetchedAt.set(id, timestamp);
    }
    return art;
  } catch {
    return undefined;
  }
}

function persist(art: FullDrawing, timestamp: number) {
  try {
    const raw = JSON.stringify({ ...art, fetchedAt: timestamp });
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(`${PREFIX}${art.id}`, raw);
    else cacheFile(art.id).write(raw);
  } catch {
    // Kept in memory for this session.
  }
}

function writeCached(art: FullDrawing) {
  memory.set(art.id, art);
  const timestamp = Date.now();
  fetchedAt.set(art.id, timestamp);
  persist(art, timestamp);
}

/** Loads every previously opened picture from the device into memory (once per app run). */
export function warmDrawingCache() {
  if (warmed) return;
  warmed = true;
  try {
    if (Platform.OS === 'web') {
      const storage = globalThis.localStorage;
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key?.startsWith(PREFIX)) getCachedDrawing(key.slice(PREFIX.length));
      }
      return;
    }
    for (const entry of new Directory(Paths.document).list()) {
      const name = entry.name;
      if (entry instanceof File && name.startsWith(PREFIX) && name.endsWith('.json')) {
        getCachedDrawing(decodeURIComponent(name.slice(PREFIX.length, -'.json'.length)));
      }
    }
  } catch {
    // Nothing cached yet.
  }
}

/** Pictures opened at least once: lets My Art and completion sync include paged pictures. */
export function cachedDrawings(): FullDrawing[] {
  return [...memory.values()];
}

/**
 * Marks cached catalog pictures as changed on the server (`null` = unknown, mark all).
 * Keeps the cached art (offline use, History); the next open shows it and re-downloads in the background.
 */
export function invalidateCatalogDrawings(ids: string[] | null): void {
  try {
    warmDrawingCache();
    const targets = ids ?? [...memory.keys()].filter((id) => !id.startsWith(EVENT_PREFIX));
    for (const id of targets) {
      try {
        const art = memory.get(id) ?? getCachedDrawing(id);
        if (!art) continue;
        if (fetchedAt.get(id) === 0) continue;
        fetchedAt.set(id, 0);
        persist(art, 0);
      } catch {
        // Skip this picture.
      }
    }
  } catch {
    // Never block sync on cache bookkeeping.
  }
}

/** True when a cached picture can be used without asking the server. */
function isFresh(id: string): boolean {
  const timestamp = fetchedAt.get(id);
  if (timestamp === undefined || timestamp <= 0) return false;
  if (!id.startsWith(EVENT_PREFIX)) return true;
  return dataVersion('events') === undefined;
}

async function fetchDrawing(id: string, signal?: AbortSignal): Promise<FullDrawing | null> {
  if (id.startsWith(EVENT_PREFIX)) {
    const drawing = await fetchEventDrawing(id, signal);
    if (!drawing) return null;
    const art = { ...drawing, categoryIds: [] };
    writeCached(art);
    return art;
  }
  const response = await catalogFetch('/catalog/drawing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_id: id }),
    signal,
  });
  if (!response.ok) throw new Error('Drawing request failed');
  const row = await response.json() as DrawingRow | null;
  if (!row) return null;
  const art = toFull(row);
  writeCached(art);
  return art;
}

/**
 * Loads one picture for the coloring screen. A cached copy shows immediately; catalog pictures are
 * only re-downloaded after invalidation; event pictures use the shared revision cache.
 * `skip` = the caller already has the picture.
 */
export function useCatalogDrawing(id: string | undefined, skip = false) {
  const [attempt, setAttempt] = useState(0);
  const eventVersion = useDataVersion('events');
  const currentEventVersion = id?.startsWith(EVENT_PREFIX) ? eventVersion : undefined;
  const [art, setArt] = useState<FullDrawing | undefined>(() => (id && !skip ? getCachedDrawing(id) : undefined));
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'unavailable'>(() => (art ? 'ready' : 'loading'));

  useEffect(() => {
    if (!id || skip) return;
    let active = true;
    const controller = new AbortController();
    const cached = getCachedDrawing(id);
    if (cached) { setArt(cached); setStatus('ready'); } else setStatus('loading');
    if (cached && attempt === 0 && isFresh(id)) {
      console.log(`[Data] drawing ${id}: LOCAL (saved on phone) - no API call`);
      return;
    }
    console.log(`[Data] drawing ${id}: NODE API download (${cached ? 'changed on server or retry' : 'first time opened'})`);
    fetchDrawing(id, controller.signal)
      .then((fresh) => {
        if (!active) return;
        if (fresh) { setArt(fresh); setStatus('ready'); } else if (!cached) setStatus('missing');
      })
      .catch(() => { if (active && !cached) setStatus('unavailable'); });
    return () => { active = false; controller.abort(); };
  }, [id, skip, attempt, currentEventVersion]);

  return { art, status, retry: () => setAttempt((value) => value + 1) };
}
