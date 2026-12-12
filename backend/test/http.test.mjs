import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import config from '../ad-config.json' with { type: 'json' };

const key = 'sb_publishable_test';
const api = '/api/v1';

async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  return `http://127.0.0.1:${server.address().port}`;
}

async function setup(t, answer = () => ({ data: [] }), options = {}) {
  const { createApp } = await import('../server.mjs');
  const calls = [];
  const upstream = await listen(t, createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString();
    const url = new URL(req.url, 'http://localhost');
    const call = { path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers,
      method: req.method, body: raw ? JSON.parse(raw) : undefined };
    calls.push(call);
    const { status = 200, headers, data, bytes } = await answer(call);
    res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
    res.end(bytes ?? JSON.stringify(data));
  }));
  const origin = await listen(t, createApp({ supabaseUrl: upstream, publishableKey: key, ...options }));
  return { calls, get: (path, init) => fetch(origin + path, init),
    post: (path, body) => fetch(origin + api + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) };
}

const installation = '1ca751d8-df2a-4a43-8139-c5d8689e6bb6';
const version = { catalog: 'c1', events: 'e2', stories: 's3', ads: 'a4' };

test('sync version returns four opaque tokens without caching or forwarding client input', async t => {
  const { get, calls } = await setup(t, () => ({ data: version }));
  const response = await get(api + '/sync/version', { headers: { Authorization: 'Bearer fixture' } });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const { ads, ...content } = await response.json();
  assert.match(ads, /^static:/);
  assert.deepEqual(content, { catalog: version.catalog, events: version.events, stories: version.stories });
  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call.path, '/rest/v1/rpc/get_colorapp_data_version');
  assert.equal(call.method, 'POST');
  assert.deepEqual(call.query, {});
  assert.deepEqual(call.body, {});
  assert.equal(call.headers.apikey, key);
  assert.equal(call.headers.authorization, undefined);
});

test('ad settings and placements are static even when Supabase is unavailable', async t => {
  const { get, calls } = await setup(t, () => ({ status: 503 }));
  for (const { platform, ...settings } of config.settings) {
    const response = await get(`${api}/ads/settings?platform=${platform}`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), [settings]);
  }
  for (const { platform, placement, ...flags } of config.placements) {
    const response = await get(`${api}/ads/placement?platform=${platform}&placement=${placement}`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), [flags]);
  }
  assert.deepEqual(await (await get(api + '/ads/placement?platform=ios&placement=no-such-flag')).json(), []);
  assert.equal((await get(api + '/ads/settings?platform=ios&platform=android')).status, 400);
  assert.equal(calls.length, 0);
});

test('app ad revision stays stable when only the retained database tables change', async t => {
  let ads = 'db-old';
  const { get } = await setup(t, () => ({ data: { ...version, ads } }));
  const first = await (await get(api + '/sync/version')).json();
  ads = 'db-new';
  const next = await (await get(api + '/sync/version')).json();
  assert.equal(first.ads, next.ads);
  assert.match(next.ads, /^static:/);
});

test('sync version accepts only GET without query parameters and supports preflight', async t => {
  const { get, calls } = await setup(t);
  const path = api + '/sync/version';
  assert.equal((await get(path + '?scope=catalog')).status, 400);
  const rejected = await get(path, { method: 'POST' });
  assert.equal(rejected.status, 405);
  assert.equal(rejected.headers.get('allow'), 'GET, OPTIONS');
  assert.equal((await get(path, { method: 'OPTIONS' })).status, 204);
  assert.equal(calls.length, 0);
});

test('sync version sanitizes unavailable and malformed upstream responses', async t => {
  const answers = [
    { status: 404, data: { details: 'private' } }, { bytes: 'not JSON' },
    ...[null, [version], { catalog: 'c1' }, { ...version, ads: 4 }, { ...version, ads: '' },
      { ...version, extra: 'private' }].map(data => ({ data })),
  ];
  const { get } = await setup(t, () => answers.shift());
  for (const _ of [...answers]) {
    const response = await get(api + '/sync/version');
    assert.equal(response.status, 502);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { error: 'Upstream request failed' });
  }
});

for (const [route, rpc, body, data] of [
  ['sync', 'get_catalog_changes', { p_since: '2026-12-11T00:00:00.123456+00:00' }, { full: false }],
  ['sync', 'get_catalog_changes', { p_since: null }, { full: true }],
  ['full', 'get_color_catalog', {}, { categories: [], drawings: [] }],
  ['drawing', 'get_catalog_drawing', { p_id: 'drawing-1' }, null],
  ['completions', 'record_catalog_completions', { p_installation_id: installation, p_drawing_ids: ['drawing-1'] }, ['drawing-1']],
]) {
  test(`HTTP RPC ${route} preserves its request and response shape (${JSON.stringify(body)})`, async t => {
    const { post, calls } = await setup(t, () => ({ data }));
    const response = await post(`/catalog/${route}`, body);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), data);
    assert.equal(calls.length, 1);
    const [call] = calls;
    assert.equal(call.path, `/rest/v1/rpc/${rpc}`);
    assert.equal(call.method, 'POST');
    assert.equal(call.headers.apikey, key);
    assert.deepEqual(call.body, body);
  });
}

test('liveness and uncredentialed CORS preflight do not contact Supabase', async t => {
  const { get, calls } = await setup(t);
  const response = await get('/health');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  const preflight = await get(api + '/catalog/sync', { method: 'OPTIONS', headers: { Origin: 'https://app.example', 'Access-Control-Request-Method': 'POST' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
  assert.equal(preflight.headers.get('access-control-allow-credentials'), null);
  assert.equal(calls.length, 0);
});

test('catalog page counts filtered published rows and adds only needed vectors', async t => {
  const rows = [{ id: 'a', outline_path: 'a.png' }, { id: 'b', outline_path: null }];
  const vector = { id: 'b', palette: ['#000000'], regions: [{ id: 'r' }] };
  const { get, calls } = await setup(t, ({ path }) => path.endsWith('/canvas_drawings')
    ? { headers: { 'Content-Range': '20-21/42' }, data: rows } : { data: [vector] });
  const response = await get(api + '/catalog/page?offset=20&category=cats');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { rows: [rows[0], { ...rows[1], ...vector }], total: 42 });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].path, '/rest/v1/canvas_drawings');
  assert.equal(calls[0].headers.prefer, 'count=exact');
  assert.deepEqual(calls[0].query, {
    select: 'id,title,category_id,outline_path,outline_url_server,size,line_width,added_at,mystery_date,matching:catalog_drawing_categories()',
    is_published: 'eq.true', order: 'added_at.desc.nullslast,sort_order.asc,id.asc', limit: '20', offset: '20',
    'matching.category_id': 'eq.cats', or: '(category_id.eq.cats,matching.not.is.null)',
  });
  assert.equal(calls[1].path, '/rest/v1/catalog_drawings');
  assert.deepEqual(calls[1].query, { select: 'id,regions,palette', id: 'in.(b)' });
});

test('an empty catalog page does not load vectors', async t => {
  const { get, calls } = await setup(t, () => ({ data: [], headers: { 'Content-Range': '*/0' } }));
  assert.deepEqual(await (await get(api + '/catalog/page')).json(), { rows: [], total: 0 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].query.offset, '0');
  assert.equal(calls[0].query.or, undefined);
});

test('catalog page delta sends only changed rows, with current order and total', async t => {
  const a = { id: 'a', title: 'Old A', outline_path: 'a.png' };
  const b = { id: 'b', title: 'B', outline_path: 'b.png' };
  const c = { id: 'c', title: 'C', outline_path: 'c.png' };
  const d = { id: 'd', title: 'D', outline_path: 'd.png' };
  let rows = [a, b, c];
  const { get, calls } = await setup(t, () => ({ data: rows, headers: { 'Content-Range': '0-2/3' } }));
  const route = api + '/catalog/page';
  const initial = await get(route + '?known=');
  assert.equal(initial.status, 200);
  const first = await initial.json();
  assert.deepEqual(first.rows, rows);
  assert.equal(first.order.length, 3);
  rows = [d, { ...a, title: 'New A' }, b];
  const delta = await get(route + '?known=' + first.order.join(','));
  assert.equal(delta.status, 200);
  const changed = await delta.json();
  assert.deepEqual(changed.rows, rows.slice(0, 2));
  assert.equal(changed.order[2], first.order[1]);
  assert.ok(!changed.order.includes(first.order[2]));
  assert.equal(changed.total, 3);
  const unchanged = await (await get(route + '?known=' + changed.order.join(','))).json();
  assert.deepEqual(unchanged, { rows: [], order: changed.order, total: 3 });
  assert.equal((await get(route + '?known=bad')).status, 400);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].query.known, undefined);
});

const event = 'id,title,description,banner_url,button_text';
const story = 'id,title,description,banner_url,banner_url_server';
const eventDrawings = 'id,title,preview_url,outline_url,preview_url_server,outline_url_server,size,line_width,palette,regions';
for (const [route, table, query] of [
  ['/events', 'coloring_events', { select: event, order: 'sort_order.asc,id.asc' }],
  ['/events?id=summer', 'coloring_events', { select: event, id: 'eq.summer', limit: '1' }],
  ['/events/drawings?id=event-pic', 'event_drawings', { select: 'id,title,event_id,outline_url,preview_url,outline_url_server,preview_url_server,size,line_width,palette,regions', id: 'eq.event-pic', limit: '1' }],
  ['/events/drawings?eventId=summer&offset=100', 'event_drawings', { select: eventDrawings, event_id: 'eq.summer', order: 'sort_order.asc,id.asc', limit: '100', offset: '100' }],
  ['/stories?offset=200', 'drawing_stories', { select: story, order: 'sort_order.asc,id.asc', limit: '100', offset: '200' }],
  ['/stories?id=fox', 'drawing_stories', { select: story, id: 'eq.fox', limit: '1' }],
  ['/stories/pages?storyId=fox&offset=100', 'drawing_story_chapters', { select: 'story_id,position,drawing_id,title,caption,outline_path,outline_url_server,region_ids', story_id: 'eq.fox', order: 'position.asc', limit: '100', offset: '100' }],
]) {
  test(`HTTP GET ${route} forwards only the fixed query and returns an array`, async t => {
    const data = [{ id: 'fixture' }];
    const { get, calls } = await setup(t, () => ({ data }));
    const response = await get(api + route, { headers: { apikey: 'client-key', Authorization: 'Bearer client-token' } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), data);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, 'GET');
    assert.equal(calls[0].path, `/rest/v1/${table}`);
    assert.equal(calls[0].headers.apikey, key);
    assert.equal(calls[0].headers.authorization, undefined);
    assert.deepEqual(calls[0].query, query);
  });
}

test('validation rejects unknown routes, wrong methods, invalid requests and oversized bodies before upstream', async t => {
  const { get, post, calls } = await setup(t);
  assert.equal((await get(api + '/rest/v1/catalog_drawings')).status, 404);
  assert.equal((await get(api + '/catalog/sync')).status, 405);
  for (const route of ['/catalog/page?offset=-1', '/catalog/page?offset=2&offset=3', '/catalog/page?select=*', '/catalog/page?category=bad%2Cvalue', '/ads/settings?platform=web', '/events/drawings?id=one&eventId=two', '/stories?id=fox&offset=1', '/stories/pages']) {
    assert.equal((await get(api + route)).status, 400, route);
  }
  for (const [route, body] of [['sync', { p_since: 'bad' }], ['full', { extra: true }], ['drawing', { p_id: 1 }], ['completions', { p_installation_id: 'bad', p_drawing_ids: ['a'] }], ['completions', { p_installation_id: installation, p_drawing_ids: Array(101).fill('a') }]]) {
    assert.equal((await post('/catalog/' + route, body)).status, 400, route);
  }
  assert.equal((await get(api + '/catalog/full', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' })).status, 400);
  assert.equal((await post('/catalog/drawing', { p_id: 'a'.repeat(100_000) })).status, 413);
  assert.equal(calls.length, 0);
});

test('sync preserves upstream 404 while other RPC failures are sanitized', async t => {
  const { post } = await setup(t, () => ({ status: 404, data: { details: 'sensitive internal details' } }));
  for (const [route, body, status] of [['sync', { p_since: null }, 404], ['full', {}, 502]]) {
    const response = await post('/catalog/' + route, body);
    assert.equal(response.status, status);
    assert.doesNotMatch(await response.text(), /sensitive|details/);
  }
});

test('upstream deadline yields a sanitized timeout', async t => {
  const { get } = await setup(t, () => new Promise(resolve => setTimeout(() => resolve({ data: [] }), 200)), { upstreamTimeoutMs: 40 });
  const response = await get(api + '/events');
  assert.equal(response.status, 504);
});

test('public bucket assets are streamed with a safe image type', async t => {
  const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const { get, calls } = await setup(t, () => ({ headers: { 'Content-Type': 'image/png' }, bytes }));
  const response = await get(api + '/catalog/assets/folder/a%20b.png');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  assert.equal(calls[0].path, '/storage/v1/object/public/color-catalog/folder/a%20b.png');
  assert.equal(calls[0].headers.apikey, undefined);
});

test('asset route rejects invalid segments, redirects and active content', async t => {
  const { get, calls } = await setup(t, ({ path }) => path.endsWith('redirect.png')
    ? { status: 302, headers: { Location: '/rest/v1/private' }, data: {} }
    : { headers: { 'Content-Type': 'image/svg+xml' }, bytes: '<svg/>' });
  for (const path of ['folder%2Ffile.png', 'folder%5Cfile.png', '%252e%252e/file.png', 'folder//file.png', 'file.png?download=true']) {
    assert.equal((await get(api + '/catalog/assets/' + path)).status, 400, path);
  }
  assert.equal(calls.length, 0);
  assert.equal((await get(api + '/catalog/assets/redirect.png')).status, 502);
  assert.equal((await get(api + '/catalog/assets/file.svg')).status, 502);
  assert.equal(calls.length, 2);
});

test('asset 404 does not reveal the upstream body', async t => {
  const { get } = await setup(t, () => ({ status: 404, data: { info: key } }));
  const response = await get(api + '/catalog/assets/missing.png');
  assert.equal(response.status, 404);
  assert.doesNotMatch(await response.text(), /sb_publishable/);
});

test('configuration rejects privileged keys and non-project URLs', async () => {
  const { createApp } = await import('../server.mjs');
  for (const publishableKey of ['sb_secret_test', 'arbitrary', 'sb_publishable_']) {
    assert.throws(() => createApp({ supabaseUrl: 'https://project.example', publishableKey }), /publishable/i);
  }
  assert.throws(() => createApp({ supabaseUrl: 'https://user:pass@project.example/path', publishableKey: key }), /SUPABASE_URL/);
});
