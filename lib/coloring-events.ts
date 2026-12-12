import { useCallback, useEffect, useState } from 'react';
import { catalogPath } from './catalog-config';
import { fetchCached, readCached, useDataVersion } from './data-cache';
import { catalogImageSource, preferServer } from './catalog-image';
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

function withBanner(event: ColoringEvent): ColoringEvent {
  return { ...event, banner_url: preferServer(undefined, event.banner_url) };
}

export function useColoringEvents(enabled = true) {
  const [events, setEvents] = useState<ColoringEvent[]>([]);
  const version = useDataVersion('events');
  const refresh = useCallback(() => {
    if (!enabled) return;
    const saved = readCached<ColoringEvent[]>('events', '/events');
    if (Array.isArray(saved)) setEvents(saved.map(withBanner));
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void fetchCached<ColoringEvent[]>('events', '/events', { signal: controller.signal }).then((rows) => {
      if (!controller.signal.aborted) setEvents(rows.map(withBanner));
    }).catch((error) => {
      if (!controller.signal.aborted) console.warn('[Events] Could not load events', error);
    });
    return () => controller.abort();
  }, [enabled, version]);
  return { events, refresh };
}

export function fetchColoringEvent(id: string, signal?: AbortSignal) {
  return fetchCached<ColoringEvent[]>('events', catalogPath('/events', { id }), { signal }).then((rows) => rows[0] ? withBanner(rows[0]) : null);
}

export async function fetchEventDrawings(eventId: string, signal?: AbortSignal) {
  const drawings: EventDrawing[] = [];
  const batchSize = 100;
  while (true) {
    const rows = await fetchCached<EventDrawing[]>('events', catalogPath('/events/drawings', { eventId, offset: drawings.length }), { signal });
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
  const rows = await fetchCached<EventDrawing[]>('events', catalogPath('/events/drawings', { id }), { signal });
  const row = rows[0];
  if (!row) return null;
  if (!row.palette.length || !row.regions.length) throw new Error('Event drawing is not ready');
  return eventDrawingArtwork(row);
}
