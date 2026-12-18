import { Directory, File, Paths } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { catalogApiUrl, catalogFetch } from './catalog-config';
import { mergeCatalogPage, pageTokens } from './catalog-page-delta';
import { createResourceCache, type DataScope } from './data-cache-core';

export type { DataScope } from './data-cache-core';
const scopes = ['catalog', 'events', 'stories', 'ads'] as const;
type Versions = Record<DataScope, string>;
const listeners = new Set<() => void>();
let versions: Versions | undefined;
let revisionRequest: Promise<void> | undefined;
let checkedAt = 0;
const CHECK_INTERVAL = 5 * 60_000;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function dataVersion(scope: DataScope) { return versions?.[scope]; }
export function useDataVersion(scope: DataScope) {
  return useSyncExternalStore(subscribe, () => dataVersion(scope), () => undefined);
}

export function checkDataVersion(force = false): Promise<void> {
  if (revisionRequest) return revisionRequest;
  if (!force && Date.now() - checkedAt < CHECK_INTERVAL) return Promise.resolve();
  checkedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  revisionRequest = (async () => {
    try {
      const response = await catalogFetch('/sync/version', { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const next = await response.json() as Versions;
      if (!next || !scopes.every(scope => typeof next[scope] === 'string' && next[scope])) throw new Error('Invalid revision');
      if (scopes.some(scope => next[scope] !== versions?.[scope])) {
        versions = next;
        listeners.forEach(listener => listener());
      }
      console.log('[Data] sync/version: NODE API checked');
    } catch (error) {
      console.log('[Data] sync/version: unavailable; keeping LOCAL data', error instanceof Error ? error.message : '');
    } finally {
      clearTimeout(timer);
      revisionRequest = undefined;
    }
  })();
  return revisionRequest;
}

type Stored = { key: string; version?: string; data: unknown };
const directory = Platform.OS === 'web' ? undefined : new Directory(Paths.document, 'colorapp-cache-v1');
const memory = new Map<string, Stored>();
const origin = catalogApiUrl('') ?? '';
function makeStorageKey(key: string) {
  const namespaced = `${origin}:${key}`;
  let first = 2166136261;
  let second = 5381;
  for (let i = 0; i < namespaced.length; i++) {
    first = Math.imul(first ^ namespaced.charCodeAt(i), 16777619);
    second = Math.imul(second, 33) ^ namespaced.charCodeAt(i);
  }
  return `resource-${first >>> 0}-${second >>> 0}.json`;
}
const cache = createResourceCache({
  version: dataVersion,
  read(key: string) {
    const hit = memory.get(key);
    if (hit) return hit;
    try {
      const name = makeStorageKey(key);
      const file = directory && new File(directory, name);
      const raw = file ? file.exists ? file.textSync() : null : globalThis.localStorage?.getItem(name);
      const saved = raw ? JSON.parse(raw) as Stored : undefined;
      if (saved?.key !== key || !Object.hasOwn(saved, 'data')) return undefined;
      memory.set(key, saved);
      return saved;
    } catch { return undefined; }
  },
  write(key, value) {
    memory.set(key, value);
    try {
      const name = makeStorageKey(key);
      const raw = JSON.stringify(value);
      if (directory) {
        directory.create({ intermediates: true, idempotent: true });
        new File(directory, name).write(raw);
      } else {
        globalThis.localStorage?.setItem(name, raw);
      }
    } catch { /* Memory still serves this process. */ }
  },
  onResult(result, path, error) {
    if (result === 'cached') console.log(`[Data] ${path}: CACHED - no server call`);
    else console.log(`[Data] ${path}: SERVER call failed, using CACHED copy`, error instanceof Error ? error.message : '');
  },
  async load(path, previous) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const options = { signal: controller.signal };
      const isCanvas = path.split('?', 1)[0] === '/catalog/page';
      const known = isCanvas ? pageTokens(previous).join(',') : '';
      let response = await catalogFetch(isCanvas ? `${path}${path.includes('?') ? '&' : '?'}known=${known}` : path, options);
      // Older backend versions reject the opt-in parameter.
      if (isCanvas && response.status === 400) response = await catalogFetch(path, options);
      if (!response.ok) throw new Error(`ColorApp API ${response.status}`);
      const data: unknown = await response.json();
      if (isCanvas) {
        const merged = mergeCatalogPage(previous, data);
        console.log(`[Data] ${path}: SERVER call HTTP ${response.status} (${(data as { rows: unknown[] }).rows.length} drawing rows downloaded)`);
        return merged;
      }
      console.log(`[Data] ${path}: SERVER call HTTP ${response.status}`);
      return data;
    } finally { clearTimeout(timer); }
  },
});

export function readCached<T>(scope: DataScope, path: string): T | undefined {
  return cache.read<T>(scope, path);
}

export async function fetchCached<T>(scope: DataScope, path: string, options?: { signal?: AbortSignal }): Promise<T> {
  // Read hits immediately, even while the app-wide check is in flight.
  if (readCached<T>(scope, path) === undefined) await revisionRequest;
  if (options?.signal?.aborted) throw new Error('Request aborted');
  // Shared requests stay alive when one caller unmounts so the result can still be saved.
  const data = await cache.fetch<T>(scope, path);
  if (options?.signal?.aborted) throw new Error('Request aborted');
  return data;
}
