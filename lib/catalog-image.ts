import { catalogUrl } from './catalog-config';

/**
 * Image link for a catalog path. A full http(s) URL (images hosted on our own server) is used as is;
 * an older storage path is still served from the Supabase bucket, so both kinds keep working.
 */
export function catalogImageUri(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  if (/^https?:\/\//i.test(path)) return path;
  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  return `${catalogUrl}/storage/v1/object/public/color-catalog/${encodedPath}`;
}

export function catalogImageSource(path: string | null | undefined, serverUrl?: string | null) {
  const uri = serverUrl || catalogImageUri(path);
  return uri ? { uri } : undefined;
}

/** Server URL when the row has one, else the Supabase storage path (old rows / store app versions). */
export function preferServer(serverUrl: string | null | undefined, fallback: string): string {
  return serverUrl || fallback;
}
