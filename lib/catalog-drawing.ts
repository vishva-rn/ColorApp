import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { catalogKey, catalogUrl } from './catalog-config';
import { fetchEventDrawing } from './coloring-events';
import type { ArtGradient, ArtRegion, NumberArt } from './number-art';

type DrawingRow = {
  id: string;
  title: string;
  category_id: string;
  category_label?: string | null;
  outline_path: string | null;
  painted_path?: string | null;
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
const DRAWING_MAX_AGE = 60 * 60_000;
let warmed = false;

function cacheFile(id: string) {
  return new File(Paths.document, `${PREFIX}${encodeURIComponent(id)}.json`);
}

function outlineSource(path: string | null) {
  if (!path) return undefined;
  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  return { uri: `${catalogUrl}/storage/v1/object/public/color-catalog/${encodedPath}` };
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
    outline: outlineSource(row.outline_path),
    painted: outlineSource(row.painted_path ?? null),
  };
}

function parse(raw: string | null | undefined): FullDrawing | undefined {
  if (!raw) return undefined;
  try {
    const art = JSON.parse(raw) as FullDrawing;
    return art?.regions?.length ? art : undefined;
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

function writeCached(art: FullDrawing) {
  memory.set(art.id, art);
  const timestamp = Date.now();
  fetchedAt.set(art.id, timestamp);
  try {
    const raw = JSON.stringify({ ...art, fetchedAt: timestamp });
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(`${PREFIX}${art.id}`, raw);
    else cacheFile(art.id).write(raw);
  } catch {
    // Kept in memory for this session.
  }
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

async function fetchDrawing(id: string, signal?: AbortSignal): Promise<FullDrawing | null> {
  if (id.startsWith('event-')) {
    const drawing = await fetchEventDrawing(id, signal);
    if (!drawing) return null;
    const art = { ...drawing, categoryIds: [] };
    writeCached(art);
    return art;
  }
  const response = await fetch(`${catalogUrl}/rest/v1/rpc/get_catalog_drawing`, {
    method: 'POST',
    headers: { apikey: catalogKey, 'Content-Type': 'application/json' },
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
 * Loads one picture for the coloring screen. A cached copy shows immediately;
 * fresh cached drawings avoid a download for one hour. `skip` = the caller already has the picture.
 */
export function useCatalogDrawing(id: string | undefined, skip = false) {
  const [attempt, setAttempt] = useState(0);
  const [art, setArt] = useState<FullDrawing | undefined>(() => (id && !skip ? getCachedDrawing(id) : undefined));
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'unavailable'>(() => (art ? 'ready' : 'loading'));

  useEffect(() => {
    if (!id || skip) return;
    let active = true;
    const controller = new AbortController();
    const cached = getCachedDrawing(id);
    if (cached) { setArt(cached); setStatus('ready'); } else setStatus('loading');
    const age = Date.now() - (fetchedAt.get(id) ?? 0);
    if (cached && attempt === 0 && age >= 0 && age < DRAWING_MAX_AGE) return;
    fetchDrawing(id, controller.signal)
      .then((fresh) => {
        if (!active) return;
        if (fresh) { setArt(fresh); setStatus('ready'); } else if (!cached) setStatus('missing');
      })
      .catch(() => { if (active && !cached) setStatus('unavailable'); });
    return () => { active = false; controller.abort(); };
  }, [id, skip, attempt]);

  return { art, status, retry: () => setAttempt((value) => value + 1) };
}
