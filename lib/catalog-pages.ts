import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { catalogKey, catalogUrl } from './catalog-config';
import { catalogImageSource } from './catalog-image';
import type { ArtRegion, NumberArt } from './number-art';

export const CATALOG_PAGE_SIZE = 20;

type LightRow = {
  id: string;
  title: string;
  category_id: string;
  outline_path: string | null;
  outline_url_server?: string | null;
  size: number | null;
  line_width: number | null;
  added_at: string | null;
  mystery_date: string | null;
};

type VectorThumbnail = { id: string; regions: ArtRegion[]; palette: string[] };
type PageRow = LightRow & Partial<Pick<VectorThumbnail, 'regions' | 'palette'>>;

export type CatalogListItem = NumberArt & {
  addedAt: string | null;
  mysteryDate: string | null;
};

function outlineSource(path: string | null) {
  return catalogImageSource(path);
}

function toItem(row: PageRow, labels: Map<string, string>): CatalogListItem {
  return {
    id: row.id,
    title: row.title,
    category: labels.get(row.category_id) ?? '',
    size: row.size ?? undefined,
    lineWidth: row.line_width ?? undefined,
    palette: row.palette ?? [],
    regions: row.regions ?? [],
    outline: catalogImageSource(row.outline_path, row.outline_url_server),
    addedAt: row.added_at,
    mysteryDate: row.mystery_date,
  };
}

async function fetchCatalogPage(category: string | null, offset: number) {
  // Filter story assignments on the server, before counting and paginating.
  const endpoint = `${catalogUrl}/rest/v1/canvas_drawings`;
  const columns = 'id,title,category_id,outline_path,outline_url_server,size,line_width,added_at,mystery_date';
  const query = new URLSearchParams({
    select: columns,
    is_published: 'eq.true',
    order: 'added_at.desc.nullslast,sort_order.asc,id.asc',
    limit: String(CATALOG_PAGE_SIZE),
    offset: String(offset),
  });
  if (category !== null) {
    query.set('select', `${columns},matching:catalog_drawing_categories()`);
    query.set('matching.category_id', `eq.${category}`);
    query.set('or', `(category_id.eq.${category},matching.not.is.null)`);
  }

  const headers = { apikey: catalogKey };
  console.log(`[Data] library page (offset ${offset}, ${category ?? 'all'}): SUPABASE`);
  const response = await fetch(`${endpoint}?${query}`, { headers: { ...headers, Prefer: 'count=exact' } });
  if (!response.ok) throw new Error('Catalog page request failed');
  const rows: LightRow[] = await response.json();
  const total = Number(response.headers.get('content-range')?.split('/')[1]);
  if (!Number.isInteger(total) || total < 0) throw new Error('Catalog count is unavailable');

  // Download vector paths only for cards without an outline image.
  const missingOutlines = rows.filter((row) => !row.outline_path).map((row) => row.id);
  if (missingOutlines.length === 0) return { rows, total };

  const vectorQuery = new URLSearchParams({ select: 'id,regions,palette', id: `in.(${missingOutlines.join(',')})` });
  const vectorResponse = await fetch(`${catalogUrl}/rest/v1/catalog_drawings?${vectorQuery}`, { headers });
  if (!vectorResponse.ok) throw new Error('Catalog thumbnail request failed');
  const vectors: VectorThumbnail[] = await vectorResponse.json();
  const byId = new Map(vectors.map((vector) => [vector.id, vector]));
  return { rows: rows.map((row) => ({ ...row, ...byId.get(row.id) })), total };
}

type CatalogPage = { rows: PageRow[]; total: number };
type CatalogState = {
  category: string | null;
  page: number;
  pages: Partial<Record<number, CatalogPage>>;
  loading: boolean;
  error: boolean;
};
const emptyRows: PageRow[] = [];

/** Fetches pages on demand and keeps visited pages for the current category. */
export function usePagedDrawings(category: string | null, labels: Map<string, string>, enabled = true) {
  const [state, setState] = useState<CatalogState | null>(null);
  const request = useRef(0);

  const loadPage = useCallback(async (page: number, reset = false) => {
    if (!enabled) return;
    const id = ++request.current;
    const offset = (page - 1) * CATALOG_PAGE_SIZE;
    setState((current) => ({
      category,
      page,
      pages: !reset && current?.category === category ? current.pages : {},
      loading: true,
      error: false,
    }));
    try {
      const result = await fetchCatalogPage(category, offset);
      if (id !== request.current) return;
      setState((current) => current && {
        ...current,
        pages: { ...current.pages, [page]: result },
        loading: false,
      });
    } catch {
      if (id !== request.current) return;
      setState((current) => current && { ...current, loading: false, error: true });
    }
  }, [category, enabled]);

  useEffect(() => {
    void loadPage(1, true);
    return () => { request.current += 1; };
  }, [loadPage]);

  const current = enabled && state?.category === category ? state : null;
  const page = current?.page ?? 1;
  const result = current?.pages[page];
  const rows = result?.rows ?? emptyRows;
  const total = result?.total ?? null;
  const loading = enabled && (current?.loading ?? true);
  const error = current?.error ?? false;
  const items = useMemo(() => rows.map((row) => toItem(row, labels)), [rows, labels]);
  const hasMore = total !== null && page * CATALOG_PAGE_SIZE < total;

  function showCachedPage(target: number) {
    if (current?.pages[target]) setState({ ...current, page: target, error: false });
  }

  function next() {
    if (!current || loading || error || !hasMore) return;
    const target = page + 1;
    if (current.pages[target]) showCachedPage(target);
    else void loadPage(target);
  }

  function previous() {
    if (!loading && page > 1) showCachedPage(page - 1);
  }

  const retry = useCallback(() => {
    if (!result) return loadPage(page);
  }, [loadPage, page, result]);
  const refresh = useCallback(() => loadPage(1, true), [loadPage]);

  return { items, page, total, loading, error, hasMore, next, previous, retry, refresh };
}
