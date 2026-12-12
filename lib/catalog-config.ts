const apiOrigin = process.env.EXPO_PUBLIC_COLORAPP_API_URL?.trim().replace(/\/+$/, '');

export function catalogApiUrl(path: string): string | undefined {
  return apiOrigin ? `${apiOrigin}/api/v1${path}` : undefined;
}

export function catalogPath(path: string, params: Record<string, string | number | null | undefined>): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value != null) query.set(name, String(value));
  }
  const suffix = query.toString();
  return suffix ? `${path}?${suffix}` : path;
}

export async function catalogFetch(path: string, options?: RequestInit): Promise<Response> {
  const url = catalogApiUrl(path);
  if (!url) throw new Error('ColorApp API URL is not configured');
  // Avoid logging query parameters, headers, or bodies, which may contain private data.
  const logUrl = url.split('?', 1)[0];
  const method = options?.method ?? 'GET';
  const started = Date.now();
  console.log(`[API] ${method} ${logUrl} started`);
  try {
    const response = await fetch(url, options);
    console.log(`[API] ${method} ${logUrl} HTTP ${response.status} (${Date.now() - started}ms)`);
    return response;
  } catch (error) {
    console.warn(`[API] ${method} ${logUrl} failed (${Date.now() - started}ms)`, error);
    throw error;
  }
}
