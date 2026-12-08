import { Platform } from 'react-native';
import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { catalogKey, catalogUrl } from './catalog-config';

export async function fetchAdPlacement(placement: string): Promise<boolean> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4_000);
  try {
    const query = new URLSearchParams({
      select: 'enabled', platform: `eq.${Platform.OS}`, placement: `eq.${placement}`, limit: '1',
    });
    const response = await fetch(`${catalogUrl}/rest/v1/ad_placements?${query}`, {
      headers: { apikey: catalogKey }, signal: controller.signal,
    });
    if (!response.ok) return false;
    const rows = await response.json();
    return rows[0]?.enabled === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export function useAdPlacement(placement: string, active: boolean) {
  const [enabled, setEnabled] = useState(false);
  useFocusEffect(useCallback(() => {
    if (!active) return;
    let cancelled = false;
    const refresh = () => void fetchAdPlacement(placement).then((value) => {
      if (!cancelled) setEnabled(value);
    });
    refresh();
    const timer = setInterval(refresh, 30_000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [placement, active]));
  useEffect(() => { if (!active) setEnabled(false); }, [active]);
  return enabled;
}
