import { useCallback, useEffect, useState } from 'react';
import { catalogKey, catalogUrl } from './catalog-config';
import { catalogImageSource } from './catalog-image';
import type { NumberArt } from './number-art';

export type ColoringEvent = {
  id: string;
  title: string;
  description: string;
  banner_url: string;
  button_text: string;
};
export type EventDrawing = {
  id: string;
  title: string;
  preview_url: string | null;
  outline_url: string | null;
  preview_url_server?: string | null;
  outline_url_server?: string | null;
  size: number;
  line_width: number | null;
} & Pick<NumberArt, 'palette' | 'regions'>;

async function request<T>(table: string, query: URLSearchParams, signal?: AbortSignal): Promise<T> {
  console.log(`[Data] ${table}: SUPABASE`);
  const response = await fetch(`${catalogUrl}/rest/v1/${table}?${query}`, {
    headers: { apikey: catalogKey }, signal,
  });
  if (!response.ok) throw new Error('Could not load event');
  return response.json();
}

export function useColoringEvents(enabled = true) {
  const [events, setEvents] = useState<ColoringEvent[]>([]);
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt((value) => value + 1), []);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void request<ColoringEvent[]>('coloring_events', new URLSearchParams({
      select: 'id,title,description,banner_url,button_text', order: 'sort_order.asc,id.asc',
    }), controller.signal).then(setEvents).catch((error) => {
      if (!controller.signal.aborted) console.warn('[Events] Could not load events', error);
    });
    return () => controller.abort();
  }, [attempt, enabled]);
  return { events, refresh };
}

export function fetchColoringEvent(id: string, signal?: AbortSignal) {
  return request<ColoringEvent[]>('coloring_events', new URLSearchParams({
    select: 'id,title,description,banner_url,button_text', id: `eq.${id}`, limit: '1',
  }), signal).then((rows) => rows[0] ?? null);
}

export async function fetchEventDrawings(eventId: string, signal?: AbortSignal) {
  const drawings: EventDrawing[] = [];
  const batchSize = 100;
  while (true) {
    const rows = await request<EventDrawing[]>('event_drawings', new URLSearchParams({
      select: 'id,title,preview_url,outline_url,preview_url_server,outline_url_server,size,line_width,palette,regions', event_id: `eq.${eventId}`,
      order: 'sort_order.asc,id.asc', offset: String(drawings.length), limit: String(batchSize),
    }), signal);
    drawings.push(...rows);
    if (rows.length < batchSize) return drawings;
  }
}

export function eventDrawingArtwork(row: EventDrawing): NumberArt {
  return {
    id: row.id, title: row.title, category: 'Events', palette: row.palette, regions: row.regions,
    size: row.size, lineWidth: row.line_width ?? undefined,
    outline: catalogImageSource(row.outline_url, row.outline_url_server),
  };
}

export async function fetchEventDrawing(id: string, signal?: AbortSignal): Promise<NumberArt | null> {
  const rows = await request<EventDrawing[]>(
    'event_drawings', new URLSearchParams({
      select: 'id,title,event_id,outline_url,preview_url,outline_url_server,preview_url_server,size,line_width,palette,regions', id: `eq.${id}`, limit: '1',
    }), signal,
  );
  const row = rows[0];
  if (!row) return null;
  if (!row.palette.length || !row.regions.length) throw new Error('Event drawing is not ready');
  return eventDrawingArtwork(row);
}
