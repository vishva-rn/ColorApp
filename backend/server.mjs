import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { catalogPage, checkBody, HttpError, only, reads, rpc, staticAdReads, staticAdsVersion } from './queries.mjs';

const prefix = '/api/v1';
const assets = '/catalog/assets/';
const maxBody = 32 * 1024;
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']);
const versionScopes = ['catalog', 'events', 'stories', 'ads'];
const mediaType = value => value?.split(';', 1)[0].trim().toLowerCase();
const failure = () => new HttpError(502, 'Upstream request failed');

function send(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

async function jsonBody(req) {
  if (mediaType(req.headers['content-type']) !== 'application/json') throw new HttpError(415, 'Expected application/json');
  if (Number(req.headers['content-length']) > maxBody) throw new HttpError(413, 'Request body too large');
  let length = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > maxBody) throw new HttpError(413, 'Request body too large');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new HttpError(400, 'Invalid JSON'); }
}

function assetPath(raw) {
  try {
    return raw.split('/').map(part => {
      const decoded = decodeURIComponent(part);
      if (!decoded || decoded === '.' || decoded === '..' || /[/\\%\x00-\x1f\x7f]/.test(decoded)) throw new Error();
      return encodeURIComponent(decoded);
    }).join('/');
  } catch { throw new HttpError(400, 'Invalid asset path'); }
}

function projectOrigin(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('SUPABASE_URL must be a project origin'); }
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('SUPABASE_URL must be an HTTPS project origin (HTTP allowed for loopback testing)');
  }
  return url.origin;
}

export function createApp({ supabaseUrl, publishableKey, upstreamTimeoutMs = 10_000 }) {
  const origin = projectOrigin(supabaseUrl);
  if (typeof publishableKey !== 'string' || !/^sb_publishable_[a-z0-9_-]+$/i.test(publishableKey)) {
    throw new Error('SUPABASE_PUBLISHABLE_KEY must be an sb_publishable_ key');
  }

  return createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, async (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const client = new AbortController();
    res.once('close', () => client.abort());
    let deadline;
    try {
      // Do not normalize the path before checking encoded asset segments.
      const q = req.url.indexOf('?');
      const pathname = q < 0 ? req.url : req.url.slice(0, q);
      const params = new URLSearchParams(q < 0 ? '' : req.url.slice(q + 1));
      const route = pathname.startsWith(`${prefix}/`) ? pathname.slice(prefix.length) : null;
      const isAsset = route?.startsWith(assets);
      const procedure = rpc.get(route);
      const read = reads.get(route);
      const readAd = staticAdReads.get(route);
      const isPage = route === '/catalog/page';
      const isVersion = route === '/sync/version';
      const health = pathname === '/health';
      if (!isAsset && !procedure && !read && !readAd && !isPage && !isVersion && !health) throw new HttpError(404, 'Not found');
      if (isVersion) res.setHeader('Cache-Control', 'no-store');
      const method = procedure ? 'POST' : 'GET';
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { Allow: `${method}, OPTIONS`, 'Access-Control-Allow-Methods': `${method}, OPTIONS`, 'Access-Control-Allow-Headers': 'Content-Type' });
        return res.end();
      }
      if (req.method !== method) {
        res.setHeader('Allow', `${method}, OPTIONS`);
        throw new HttpError(405, 'Method not allowed');
      }
      if (health) { only(params); return send(res, 200, { ok: true }); }
      if (readAd) return send(res, 200, readAd(params));

      const upstream = async (path, init = {}, allow404 = false) => {
        deadline ??= AbortSignal.timeout(upstreamTimeoutMs);
        const signal = AbortSignal.any([client.signal, deadline]);
        const response = await fetch(origin + path, { ...init, signal, redirect: 'manual' });
        if (!response.ok) {
          await response.body?.cancel();
          if (allow404 && response.status === 404) throw new HttpError(404, 'Not found upstream');
          throw failure();
        }
        return response;
      };
      const rest = async (table, { query, body, count = false, allow404 = false } = {}) => {
        const headers = { apikey: publishableKey, Accept: 'application/json' };
        if (count) headers.Prefer = 'count=exact';
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        const search = query ? `?${new URLSearchParams(query)}` : '';
        const response = await upstream(`/rest/v1/${table}${search}`, {
          headers, method: body === undefined ? 'GET' : 'POST', body: JSON.stringify(body),
        }, allow404);
        const data = await response.json();
        if (body === undefined && !Array.isArray(data)) throw failure();
        return { data, headers: response.headers };
      };

      if (isAsset) {
        if (q >= 0) throw new HttpError(400, 'Asset queries are not supported');
        const path = assetPath(route.slice(assets.length));
        const response = await upstream(`/storage/v1/object/public/color-catalog/${path}`, {}, true);
        const type = mediaType(response.headers.get('content-type'));
        if (!imageTypes.has(type) || !response.body) {
          await response.body?.cancel();
          throw failure();
        }
        res.writeHead(200, { 'Content-Type': type });
        await pipeline(Readable.fromWeb(response.body), res);
        return;
      }
      if (procedure) {
        only(params);
        const [name, fields] = procedure;
        const body = await jsonBody(req);
        checkBody(body, fields);
        const { data } = await rest(`rpc/${name}`, { body, allow404: route === '/catalog/sync' });
        return send(res, 200, data);
      }
      if (isVersion) {
        only(params);
        const { data } = await rest('rpc/get_colorapp_data_version', { body: {} });
        if (!data || typeof data !== 'object' || Array.isArray(data) ||
            Object.keys(data).length !== versionScopes.length || !versionScopes.every(scope =>
              Object.hasOwn(data, scope) && typeof data[scope] === 'string' && data[scope].trim().length > 0)) {
          throw failure();
        }
        return send(res, 200, { ...data, ads: staticAdsVersion() });
      }
      if (isPage) return send(res, 200, await catalogPage(params, rest));
      const [table, query] = read(params);
      const { data } = await rest(table, { query });
      send(res, 200, data);
    } catch (error) {
      if (res.destroyed) return;
      if (res.headersSent) { res.destroy(); return; }
      const safe = error instanceof HttpError ? error
        : deadline?.aborted ? new HttpError(504, 'Upstream request timed out') : failure();
      if (safe.status === 413) res.setHeader('Connection', 'close');
      send(res, safe.status, { error: safe.message });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, HOST = '127.0.0.1', PORT = '3100' } = process.env;
  try {
    if (!/^\d{1,5}$/.test(PORT) || Number(PORT) > 65535) throw new Error('PORT must be an integer from 0 to 65535');
    const server = createApp({ supabaseUrl: SUPABASE_URL, publishableKey: SUPABASE_PUBLISHABLE_KEY });
    server.on('error', () => { console.error('ColorApp could not start listening'); process.exitCode = 1; });
    server.listen(Number(PORT), HOST, () => console.log(`ColorApp listening on ${HOST}:${server.address().port}`));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
