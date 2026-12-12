import { Platform } from 'react-native';
import { useEffect, useState } from 'react';
import { useIsFocused } from '@react-navigation/native';
import { resolveDrawingAdMode, type DrawingAdPlacement } from './drawing-ad-mode';
import { catalogPath } from './catalog-config';
import { fetchCached, readCached, useDataVersion } from './data-cache';

function placementEnabled(rows: unknown): boolean {
  const first: unknown = Array.isArray(rows) ? rows[0] : undefined;
  return typeof first === 'object' && first !== null
    && (first as { enabled?: unknown }).enabled === true;
}

async function fetchPlacementRows(placement: string): Promise<unknown> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return undefined;

  const path = catalogPath('/ads/placement', { platform: Platform.OS, placement });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const rows = await Promise.race([
      fetchCached<unknown>('ads', path),
      new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), 4_000); }),
    ]);
    return rows ?? readCached('ads', path);
  } catch {
    return readCached('ads', path);
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchAdPlacement(placement: string): Promise<boolean> {
  return placementEnabled(await fetchPlacementRows(placement));
}

export async function fetchDrawingAdMode(placement: DrawingAdPlacement) {
  return resolveDrawingAdMode(await fetchPlacementRows(placement));
}

export function useAdPlacement(placement: string, active: boolean) {
  return placementEnabled(usePlacementRows(placement, active));
}

export function useDrawingAdMode(placement: DrawingAdPlacement, active: boolean) {
  return resolveDrawingAdMode(usePlacementRows(placement, active));
}

function usePlacementRows(placement: string, active: boolean) {
  const [rows, setRows] = useState<unknown>();
  const isFocused = useIsFocused();
  const version = useDataVersion('ads');
  useEffect(() => {
    if (!active || !isFocused) return;
    let cancelled = false;

    void fetchPlacementRows(placement).then((value) => {
      if (!cancelled) setRows(value);
    });
    return () => { cancelled = true; };
  }, [placement, active, isFocused, version]);
  return active ? rows : undefined;
}
