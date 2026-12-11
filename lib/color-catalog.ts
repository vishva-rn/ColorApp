import { File, Paths } from 'expo-file-system';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';

import { queueCatalogCompletion, syncCatalogCompletions } from './catalog-completions';
import { catalogKey, catalogUrl } from './catalog-config';
import { catalogImageSource } from './catalog-image';
import { INTEREST_ART } from './interest-art';
import { MOSAIC_SUNRISE } from './mosaic-sunrise';
import type { ArtGradient, ArtRegion, NumberArt } from './number-art';
import { loadProgress } from './number-progress';
import { cachedDrawings, invalidateCatalogDrawings, warmDrawingCache } from './catalog-drawing';

type CategoryRow = {
  id: string;
  label: string;
  image_path: string | null;
  image_url_server?: string | null;
  sort_order?: number | null;
};

type DrawingRow = {
  id: string;
  title: string;
  category_id: string;
  outline_path: string | null;
  size: number | null;
  line_width: number | null;
  palette: string[];
  regions: ArtRegion[];
  extra_category_ids: string[];
  completed_count?: number;
  added_at?: string;
};

type DailyChallengeRow = {
  challenge_date: string;
  catalog_drawing_id?: string | null;
  outline_path?: string | null;
  outline_url_server?: string | null;
  title: string;
  size: number;
  palette: string[];
  gradients?: ArtGradient[] | null;
  regions: ArtRegion[];
  featured_art?: {
    id: string;
    title: string;
    palette: string[];
    gradients: ArtGradient[];
    regions: ArtRegion[];
    details: string[];
  } | null;
};

type CatalogData = {
  categories: CategoryRow[];
  drawings: DrawingRow[];
  daily_challenges?: DailyChallengeRow[];
};
export type DailyChallenge = NumberArt & { challengeDate: string };
type CachedCatalog = CatalogData & {
  fetchedAt?: number;
  syncedAt?: string;
  savedDrawings?: (DrawingRow & { categoryLabel: string })[];
};
type CatalogChanges = {
  server_time: string;
  full: boolean;
  categories: CategoryRow[];
  removed_categories: string[];
  daily_challenges: DailyChallengeRow[];
  removed_daily: string[];
  changed_drawings: string[] | null;
};
type CatalogCategory = { id: string; label: string; image?: { uri: string } };
type CatalogDrawing = NumberArt & {
  categoryIds: string[];
  completedCount: number;
  addedAt: string | null;
};
type Catalog = {
  status: 'loading' | 'ready' | 'unavailable';
  categories: CatalogCategory[];
  drawings: CatalogDrawing[];
  dailyChallenges: DailyChallenge[];
  history: NumberArt[];
};

// Keep older vector drawings available for existing progress in History.
const legacyHistory = [...INTEREST_ART, MOSAIC_SUNRISE];
const initialCatalog: Catalog = {
  status: 'loading',
  categories: [],
  drawings: [],
  dailyChallenges: [],
  history: legacyHistory,
};

const cacheKey = 'color-catalog-v2.json';
// Older full-catalog cache: read once to show something instantly, then replaced by a full sync.
const legacyCacheKey = 'color-catalog-v1.json';
const CATALOG_MAX_AGE = 15 * 60_000;
const DAILY_KEEP_DAYS = 30;
const listeners = new Set<() => void>();
let catalog = initialCatalog;
let cachedData: CachedCatalog | undefined;
let cacheLoaded = false;
let lastRefresh = 0;
let pendingRefresh: Promise<void> | undefined;

function imageSource(path: string | null) {
  return catalogImageSource(path);
}

function toDrawing(row: DrawingRow, label: string): CatalogDrawing {
  if (!row.palette?.length || !row.regions?.length || !Array.isArray(row.extra_category_ids)) {
    throw new Error('Invalid catalog drawing');
  }
  return {
    id: row.id,
    title: row.title,
    category: label,
    categoryIds: [row.category_id, ...row.extra_category_ids],
    size: row.size ?? undefined,
    lineWidth: row.line_width ?? undefined,
    palette: row.palette,
    regions: row.regions,
    outline: imageSource(row.outline_path),
    completedCount: row.completed_count ?? 0,
    addedAt: row.added_at ?? null,
  };
}

function dailyPaletteGradients(palette: string[]): ArtGradient[] {
  return palette.map((color) => {
    if (!/^#[0-9a-f]{6}$/i.test(color)) return [color, color];

    const rgb = [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16));
    const blend = (target: number[], amount: number) => '#' + rgb.map((channel, index) => (
      Math.round(channel + (target[index] - channel) * amount).toString(16).padStart(2, '0')
    )).join('');

    return [blend([255, 249, 229], 0.35), blend([45, 35, 66], 0.18)];
  });
}

function toCatalog(data: CachedCatalog): Catalog {
  const categories = data.categories.map((row) => ({
    id: row.id,
    label: row.label,
    image: catalogImageSource(row.image_path, row.image_url_server),
  }));
  const labels = new Map(categories.map(({ id, label }) => [id, label]));
  const drawings = data.drawings.map((row) => {
    const label = labels.get(row.category_id);
    if (!label) throw new Error('Missing catalog category');
    return toDrawing(row, label);
  });
  const dailyRows = data.daily_challenges ?? [];
  const originalChallenges = dailyRows.map((row): DailyChallenge => {
    // A daily row with its own outline PNG is drawn like a catalog page: outline image over the regions.
    const outline = catalogImageSource(row.outline_path ?? null, row.outline_url_server);
    if (outline) {
      return {
        id: `daily-${row.challenge_date}-${row.catalog_drawing_id ?? 'outline'}`,
        challengeDate: row.challenge_date,
        title: row.title,
        category: 'Daily Challenge',
        size: row.size,
        palette: row.palette,
        gradients: row.gradients ?? dailyPaletteGradients(row.palette),
        regions: row.regions,
        outline,
      };
    }
    return {
      id: `daily-${row.challenge_date}`,
      challengeDate: row.challenge_date,
      title: row.title,
      category: 'Daily Challenge',
      size: row.size,
      lineWidth: row.gradients ? 1.45 : 2.2,
      palette: row.palette,
      gradients: row.gradients ?? undefined,
      regions: row.regions,
    };
  });
  const drawingsById = new Map(drawings.map((drawing) => [drawing.id, drawing]));
  const previousChallenges = originalChallenges.map((challenge, index): DailyChallenge => {
    if (dailyRows[index].outline_path) return challenge;
    const sourceId = dailyRows[index].catalog_drawing_id;
    const source = sourceId ? drawingsById.get(sourceId) : undefined;
    if (!source?.outline) return challenge;

    return {
      ...source,
      id: `${challenge.id}-${source.id}`,
      challengeDate: challenge.challengeDate,
      category: challenge.category,
      gradients: dailyPaletteGradients(source.palette),
    };
  });
  const dailyChallenges = previousChallenges.map((challenge, index): DailyChallenge => {
    const artwork = dailyRows[index].featured_art;
    if (!artwork || dailyRows[index].outline_path) return challenge;

    return {
      ...artwork,
      id: `daily-${challenge.challengeDate}-${artwork.id}`,
      challengeDate: challenge.challengeDate,
      category: challenge.category,
      size: 300,
      lineWidth: 1.3,
    };
  });
  const saved = (data.savedDrawings ?? []).map((row) => toDrawing(row, row.categoryLabel));
  const history = new Map<string, NumberArt>();
  for (const art of [...drawings, ...dailyChallenges, ...previousChallenges, ...originalChallenges, ...saved, ...legacyHistory]) {
    if (!history.has(art.id)) history.set(art.id, art);
  }
  return { status: 'ready', categories, drawings, dailyChallenges, history: [...history.values()] };
}

function readRaw(key: string) {
  const file = Platform.OS !== 'web' ? new File(Paths.document, key) : null;
  return file ? (file.exists ? file.textSync() : null) : globalThis.localStorage?.getItem(key) ?? null;
}

function readCache() {
  if (cacheLoaded) return;
  cacheLoaded = true;
  try {
    const raw = readRaw(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw) as CachedCatalog;
      catalog = toCatalog(parsed);
      cachedData = parsed;
      console.log(`[Data] catalog: LOCAL loaded from phone storage (${(raw.length / 1024).toFixed(1)} KB, last synced ${parsed.syncedAt ?? 'never'})`);
      return;
    }
  } catch {
    // Fall back to the legacy cache or a fresh fetch.
  }
  try {
    const raw = readRaw(legacyCacheKey);
    if (raw) {
      // No syncedAt, so the next refresh asks for a full catalog; fetchedAt 0 makes it run now.
      const parsed = { ...(JSON.parse(raw) as CachedCatalog), syncedAt: undefined, fetchedAt: 0 };
      catalog = toCatalog(parsed);
      cachedData = parsed;
    }
  } catch {
    // A fresh fetch can still load the catalog.
  }
}

function removeLegacyCache() {
  try {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.removeItem(legacyCacheKey);
    } else {
      const file = new File(Paths.document, legacyCacheKey);
      if (file.exists) file.delete();
    }
  } catch {
    // Leaving the old file behind is harmless.
  }
}

function saveCache(data: CachedCatalog) {
  try {
    const raw = JSON.stringify(data);
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(cacheKey, raw);
    } else {
      new File(Paths.document, cacheKey).write(raw);
    }
  } catch {
    // The live catalog stays available in memory.
  }
}

function retainStartedDrawings(data: CatalogData) {
  const progress = loadProgress();
  const active = new Set(data.drawings.map(({ id }) => id));
  const oldCategories = new Map(cachedData?.categories.map(({ id, label }) => [id, label]));
  const oldDrawings = (cachedData?.drawings ?? []).map((drawing) => ({
    ...drawing,
    categoryLabel: oldCategories.get(drawing.category_id) ?? '',
  }));
  return [...(cachedData?.savedDrawings ?? []), ...oldDrawings].filter(({ id }) =>
    !active.has(id) && Boolean(progress[id]?.length),
  );
}

function localDateString(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function compareCategories(a: CategoryRow, b: CategoryRow) {
  const order = (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER);
  if (order !== 0) return order;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function mergeChanges(previous: CachedCatalog | undefined, changes: CatalogChanges): CatalogData {
  if (changes.full || !previous) {
    return {
      categories: [...changes.categories].sort(compareCategories),
      drawings: [],
      daily_challenges: [...changes.daily_challenges].sort((a, b) => a.challenge_date.localeCompare(b.challenge_date)),
    };
  }

  const categories = new Map(previous.categories.map((row) => [row.id, row]));
  for (const row of changes.categories) categories.set(row.id, row);
  for (const id of changes.removed_categories) categories.delete(id);

  const daily = new Map((previous.daily_challenges ?? []).map((row) => [row.challenge_date, row]));
  for (const row of changes.daily_challenges) daily.set(row.challenge_date, row);
  for (const date of changes.removed_daily) daily.delete(date);
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - DAILY_KEEP_DAYS);
  const oldest = localDateString(cutoff);

  return {
    categories: [...categories.values()].sort(compareCategories),
    drawings: [],
    daily_challenges: [...daily.values()]
      .filter(({ challenge_date }) => challenge_date >= oldest)
      .sort((a, b) => a.challenge_date.localeCompare(b.challenge_date)),
  };
}

function publishCatalog(next: Catalog) {
  catalog = next;
  listeners.forEach((listener) => listener());
}

export function refreshColorCatalog(force = false): Promise<void> {
  if (pendingRefresh) return pendingRefresh;
  readCache();
  const now = Date.now();
  const fetchedAt = cachedData?.fetchedAt ?? 0;
  // Persist freshness across launches, but always check again on a new local day.
  const sameDay = new Date(fetchedAt).toDateString() === new Date(now).toDateString();
  const fresh = fetchedAt <= now && now - fetchedAt < CATALOG_MAX_AGE && sameDay;
  if (!force && (fresh || now - lastRefresh < 30_000)) {
    console.log(`[Data] catalog: LOCAL (saved on phone, checked ${Math.round((now - fetchedAt) / 60_000)} min ago) - no Supabase call`);
    return Promise.resolve();
  }
  if (catalog.status === 'unavailable') publishCatalog(initialCatalog);
  lastRefresh = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  pendingRefresh = (async () => {
    try {
      const headers = { apikey: catalogKey, 'Content-Type': 'application/json' };
      const commit = (data: CatalogData, syncedAt?: string) => {
        const next: CachedCatalog = { ...data, fetchedAt: Date.now(), syncedAt, savedDrawings: retainStartedDrawings(data) };
        const nextCatalog = toCatalog(next);
        saveCache(next);
        if (!cachedData?.syncedAt) removeLegacyCache();
        cachedData = next;
        publishCatalog(nextCatalog);
      };
      // Old server without get_catalog_changes: download the whole catalog as before.
      const fetchFullCatalog = async () => {
        const response = await fetch(`${catalogUrl}/rest/v1/rpc/get_color_catalog`, {
          method: 'POST',
          headers,
          body: '{}',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Catalog request failed');
        const text = await response.text();
        console.log(`[Data] catalog: SUPABASE get_color_catalog (old full call) ${(text.length / 1024).toFixed(1)} KB unzipped`);
        commit(JSON.parse(text) as CatalogData);
      };
      const fetchCatalog = async () => {
        const response = await fetch(`${catalogUrl}/rest/v1/rpc/get_catalog_changes`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ p_since: cachedData?.syncedAt ?? null }),
          signal: controller.signal,
        });
        if (response.status === 404) {
          await fetchFullCatalog();
          return;
        }
        if (!response.ok) throw new Error('Catalog request failed');
        const text = await response.text();
        const changes = JSON.parse(text) as CatalogChanges;
        const changedCount = changes.categories.length + changes.daily_challenges.length + changes.removed_categories.length + changes.removed_daily.length;
        console.log(changes.full
          ? `[Data] catalog: SUPABASE full download (first launch or reset) ${(text.length / 1024).toFixed(1)} KB unzipped, ${changes.categories.length} categories, ${changes.daily_challenges.length} daily challenges`
          : changedCount || changes.changed_drawings?.length
            ? `[Data] catalog: SUPABASE changes only ${(text.length / 1024).toFixed(1)} KB unzipped - ${changes.daily_challenges.length} daily, ${changes.categories.length} categories, ${changes.changed_drawings?.length ?? 0} changed drawings; rest from LOCAL`
            : `[Data] catalog: SUPABASE version check ${text.length} bytes unzipped - nothing changed, using LOCAL copy`);
        commit(mergeChanges(cachedData, changes), changes.server_time);
        if (changes.full || changes.changed_drawings === null) {
          invalidateCatalogDrawings(null);
        } else if (changes.changed_drawings.length) {
          invalidateCatalogDrawings(changes.changed_drawings);
        }
      };

      await fetchCatalog();
      warmDrawingCache();
      if (await syncCatalogCompletions([...catalog.drawings, ...cachedDrawings()], controller.signal)) {
        await fetchCatalog();
      }
    } catch {
      if (catalog.status === 'loading') {
        publishCatalog({ ...initialCatalog, status: 'unavailable' });
      }
    } finally {
      clearTimeout(timeout);
      pendingRefresh = undefined;
    }
  })();
  return pendingRefresh;
}

export function reportCatalogCompletion(drawingId: string) {
  // Seasonal drawings live outside catalog_drawings and its completion RPC.
  if (drawingId.startsWith('event-')) return;
  readCache();
  if (!catalog.drawings.some(({ id }) => id === drawingId) && !cachedDrawings().some(({ id }) => id === drawingId)) return;

  try {
    queueCatalogCompletion(drawingId);
  } catch {
    // The next refresh can recover the completion from saved coloring progress.
  }

  // An in-flight refresh may already have taken its snapshot of queued completions.
  void Promise.resolve(pendingRefresh).then(() => refreshColorCatalog(true));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function getSnapshot() {
  readCache();
  return catalog;
}

export function useColorCatalog({ refresh = true } = {}) {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, () => initialCatalog);

  useEffect(() => {
    if (!refresh) return;
    void refreshColorCatalog();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshColorCatalog();
    });
    return () => listener.remove();
  }, [refresh]);

  return snapshot;
}
