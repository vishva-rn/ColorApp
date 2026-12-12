import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { catalogPath } from './catalog-config';
import { catalogImageSource } from './catalog-image';
import { fetchCached, readCached, useDataVersion } from './data-cache';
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

const pagePath = (category: string | null, page: number) =>
  catalogPath('/catalog/page', { category, offset: (page - 1) * CATALOG_PAGE_SIZE });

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
  const selection = useRef({ category, page: 1 });
  const version = useDataVersion('catalog');

  const loadPage = useCallback(async (page: number) => {
    if (!enabled) return;
    const id = ++request.current;
    const path = pagePath(category, page);
    const saved = readCached<CatalogPage>('catalog', path);
    selection.current = { category, page };
    setState((current) => {
      const pages = current?.category === category ? current.pages : {};
      return { category, page, pages: saved ? { ...pages, [page]: saved } : pages, loading: true, error: false };
    });
    try {
      const result = await fetchCached<CatalogPage>('catalog', path);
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
    void loadPage(selection.current.category === category ? selection.current.page : 1);
    return () => { request.current += 1; };
  }, [category, loadPage, version]);

  const current = enabled && state?.category === category ? state : null;
  const page = current?.page ?? 1;
  const result = current?.pages[page];
  const rows = result?.rows ?? emptyRows;
  const total = result?.total ?? null;
  const loading = enabled && !result && (current?.loading ?? true);
  const error = !result && (current?.error ?? false);
  const items = useMemo(() => rows.map((row) => toItem(row, labels)), [rows, labels]);
  const hasMore = total !== null && page * CATALOG_PAGE_SIZE < total;

  function next() {
    if (!current || loading || error || !hasMore) return;
    void loadPage(page + 1);
  }

  function previous() {
    if (!loading && page > 1) void loadPage(page - 1);
  }

  const retry = useCallback(() => {
    if (!result) return loadPage(page);
  }, [loadPage, page, result]);
  const refresh = useCallback(() => {
    if (!enabled) return;
    const saved = readCached<CatalogPage>('catalog', pagePath(category, page));
    if (saved) setState((current) => current?.category === category && current.page === page
      ? { ...current, pages: { ...current.pages, [page]: saved }, error: false }
      : current);
  }, [category, enabled, page]);

  return { items, page, total, loading, error, hasMore, next, previous, retry, refresh };
}
