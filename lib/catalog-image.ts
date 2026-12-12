import { catalogApiUrl } from './catalog-config';

// Only used to migrate legacy absolute URLs from previously saved catalog data.
const legacyStorage = 'https://cjkiqibisvkeqbwyhhcj.supabase.co/storage/v1/object/public/color-catalog/';

export function catalogImageUri(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  if (path.startsWith(legacyStorage)) {
    return catalogApiUrl(`/catalog/assets/${path.slice(legacyStorage.length)}`);
  }
  if (/^https?:\/\//i.test(path)) return path;
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  return catalogApiUrl(`/catalog/assets/${encoded}`);
}

export function catalogImageSource(path: string | null | undefined, serverUrl?: string | null) {
  const uri = catalogImageUri(serverUrl || path);
  return uri ? { uri } : undefined;
}

export function migrateCachedImage(source?: { uri: string }) {
  return source?.uri?.startsWith(legacyStorage) ? catalogImageSource(source.uri) : source;
}

export function preferServer(serverUrl: string | null | undefined, fallback: string): string {
  return catalogImageUri(serverUrl || fallback) ?? '';
}
