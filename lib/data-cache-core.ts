export type DataScope = 'catalog' | 'events' | 'stories' | 'ads';
type Entry = { key: string; version?: string; data: unknown };
type Options = {
  read: (key: string) => Entry | undefined;
  write: (key: string, value: Entry) => void;
  version: (scope: DataScope) => string | undefined;
  load: (path: string, previous: unknown) => Promise<unknown>;
  // Optional diagnostics: how a request was answered.
  onResult?: (result: 'cached' | 'fallback', path: string, error?: unknown) => void;
};

export function createResourceCache(options: Options) {
  const pending = new Map<string, Promise<unknown>>();
  const keyFor = (scope: DataScope, path: string) => `${scope}:${path}`;
  function read<T>(scope: DataScope, path: string): T | undefined {
    return options.read(keyFor(scope, path))?.data as T | undefined;
  }
  async function fetch<T>(scope: DataScope, path: string): Promise<T> {
    const key = keyFor(scope, path);
    const cached = options.read(key);
    const version = options.version(scope);
    if (cached && (version === undefined || cached.version === version)) {
      options.onResult?.('cached', path);
      return cached.data as T;
    }
    const pendingKey = JSON.stringify([key, version]);
    const current = pending.get(pendingKey);
    if (current) return current as Promise<T>;
    const request = (async () => {
      try {
        const data = await options.load(path, cached?.data);
        if (options.version(scope) === version || !options.read(key)) options.write(key, { key, version, data });
        return data;
      } catch (error) {
        const fallback = options.read(key) ?? cached;
        if (fallback) {
          options.onResult?.('fallback', path, error);
          return fallback.data;
        }
        throw error;
      } finally {
        pending.delete(pendingKey);
      }
    })();
    pending.set(pendingKey, request);
    return request as Promise<T>;
  }
  return { read, fetch };
}
