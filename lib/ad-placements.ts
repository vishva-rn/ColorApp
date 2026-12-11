import { Platform } from 'react-native';
import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { catalogKey, catalogUrl } from './catalog-config';

const PLACEMENT_CACHE_TTL_MS = 10 * 60_000;
const placementCache = new Map<string, { value: boolean; at: number }>();

export async function fetchAdPlacement(placement: string): Promise<boolean> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return false;
  const cached = placementCache.get(placement);
  if (cached && Date.now() - cached.at < PLACEMENT_CACHE_TTL_MS) {
    console.log(`[Data] ad placement ${placement}: LOCAL (cached ${Math.round((Date.now() - cached.at) / 1000)} s ago) = ${cached.value}`);
    return cached.value;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4_000);
  try {
    const query = new URLSearchParams({
      select: 'enabled', platform: `eq.${Platform.OS}`, placement: `eq.${placement}`, limit: '1',
    });
    const response = await fetch(`${catalogUrl}/rest/v1/ad_placements?${query}`, {
      headers: { apikey: catalogKey }, signal: controller.signal,
    });
    if (!response.ok) return cached?.value ?? false;
    const rows: unknown = await response.json();
    const first: unknown = Array.isArray(rows) ? rows[0] : undefined;
    const value = typeof first === 'object' && first !== null
      && (first as { enabled?: unknown }).enabled === true;
    placementCache.set(placement, { value, at: Date.now() });
    console.log(`[Data] ad placement ${placement}: SUPABASE = ${value}`);
    return value;
  } catch {
    return cached?.value ?? false;
  } finally {
    clearTimeout(timer);
  }
}

export function useAdPlacement(placement: string, active: boolean) {
  const [enabled, setEnabled] = useState(false);
  useFocusEffect(useCallback(() => {
    if (!active) return;
    let cancelled = false;
    // Refresh once per focus; the 10-minute cache keeps repeated focus cheap.
    void fetchAdPlacement(placement).then((value) => {
      if (!cancelled) setEnabled(value);
    });
    return () => { cancelled = true; };
  }, [placement, active]));
  useEffect(() => { if (!active) setEnabled(false); }, [active]);
  return enabled;
}
