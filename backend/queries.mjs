import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';

const sort = 'sort_order.asc,id.asc';
const event = 'id,title,description,banner_url,button_text';
const story = 'id,title,description,banner_url,banner_url_server';
const drawing = 'id,title,preview_url,outline_url,preview_url_server,outline_url_server,size,line_width,palette,regions';
const page = 'id,title,category_id,outline_path,outline_url_server,size,line_width,added_at,mystery_date';
const adConfigFile = new URL('./ad-config.json', import.meta.url);
let loadedAdConfig;
let loadedAdSignature;

// Re-reads ad-config.json when the file changes, so edits apply without restarting Node.
// A half-written or invalid file keeps the last good config instead of breaking the API.
function currentAdConfig() {
  try {
    const stat = statSync(adConfigFile);
    const signature = `${stat.mtimeMs}:${stat.size}`;
    if (signature !== loadedAdSignature) {
      const config = JSON.parse(readFileSync(adConfigFile, 'utf8'));
      if (!Array.isArray(config.settings) || !Array.isArray(config.placements)) throw new Error('invalid ad config');
      loadedAdConfig = {
        config,
        version: 'static:' + createHash('sha256').update(JSON.stringify(config)).digest('hex').slice(0, 24),
      };
      loadedAdSignature = signature;
      console.log(`[ads] ad-config.json loaded, version ${loadedAdConfig.version}`);
    }
  } catch (error) {
    if (!loadedAdConfig) throw error;
    console.error('[ads] ad-config.json unreadable; keeping last good config');
  }
  return loadedAdConfig;
}
currentAdConfig();
export const staticAdsVersion = () => currentAdConfig().version;

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bad = message => { throw new HttpError(400, message); };
const isId = value => typeof value === 'string' && /^[a-z0-9_-]{1,200}$/i.test(value);
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
const timestamp = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/i.test(value) && Number.isFinite(Date.parse(value));

export function only(params, ...names) {
  const seen = new Set();
  for (const name of params.keys()) {
    if (!names.includes(name) || seen.has(name)) bad('Unexpected or repeated query parameter');
    seen.add(name);
  }
}
function id(params, name) {
  const value = params.get(name);
  if (!isId(value)) bad(`Invalid ${name}`);
  return value;
}
function platform(params) {
  const value = params.get('platform');
  if (value !== 'ios' && value !== 'android') bad('Invalid platform');
  return value;
}
function offset(params) {
  const value = params.get('offset') ?? '0';
  if (!/^\d{1,10}$/.test(value) || Number(value) > 2_147_483_647) bad('Invalid offset');
  return String(Number(value));
}
const batch = params => ({ limit: '100', offset: offset(params) });
const one = (select, params) => ({ select, id: `eq.${id(params, 'id')}`, limit: '1' });

export const rpc = new Map([
  ['/catalog/sync', ['get_catalog_changes', { p_since: value => value === null || timestamp(value) }]],
  ['/catalog/full', ['get_color_catalog', {}]],
  ['/catalog/drawing', ['get_catalog_drawing', { p_id: isId }]],
  ['/catalog/completions', ['record_catalog_completions', {
    p_installation_id: uuid,
    p_drawing_ids: value => Array.isArray(value) && value.length >= 1 && value.length <= 100 && value.every(isId),
  }]],
]);

export function checkBody(body, fields) {
  if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== Object.keys(fields).length ||
      !Object.entries(fields).every(([name, valid]) => Object.hasOwn(body, name) && valid(body[name]))) {
    bad('Invalid request body');
  }
}

export const staticAdReads = new Map([
  ['/ads/settings', p => {
    only(p, 'platform');
    const target = platform(p);
    return currentAdConfig().config.settings.filter(row => row.platform === target).map(({ platform: _, ...settings }) => settings);
  }],
  ['/ads/placement', p => {
    only(p, 'platform', 'placement');
    const target = platform(p);
    const placement = id(p, 'placement');
    const row = currentAdConfig().config.placements.find(row => row.platform === target && row.placement === placement);
    if (!row) return [];
    const { enabled, rewarded, interstitial } = row;
    return typeof rewarded === 'boolean' || typeof interstitial === 'boolean'
      ? [{ enabled, rewarded: rewarded === true, interstitial: interstitial === true }]
      : [{ enabled }];
  }],
]);

export const reads = new Map([
  ['/events', p => {
    only(p, 'id');
    return ['coloring_events', p.has('id') ? one(event, p) : { select: event, order: sort }];
  }],
  ['/events/drawings', p => {
    if (p.has('id')) {
      only(p, 'id');
      return ['event_drawings', one('id,title,event_id,outline_url,preview_url,outline_url_server,preview_url_server,size,line_width,palette,regions', p)];
    }
    only(p, 'eventId', 'offset');
    return ['event_drawings', { select: drawing, event_id: `eq.${id(p, 'eventId')}`, order: sort, ...batch(p) }];
  }],
  ['/stories', p => {
    if (p.has('id')) {
      only(p, 'id');
      return ['drawing_stories', one(story, p)];
    }
    only(p, 'offset');
    return ['drawing_stories', { select: story, order: sort, ...batch(p) }];
  }],
  ['/stories/pages', p => {
    only(p, 'storyId', 'offset');
    return ['drawing_story_chapters', { select: 'story_id,position,drawing_id,title,caption,outline_path,outline_url_server,region_ids', story_id: `eq.${id(p, 'storyId')}`, order: 'position.asc', ...batch(p) }];
  }],
]);

export async function catalogPage(params, rest) {
  only(params, 'offset', 'category', 'known');
  const raw = params.get('known');
  const tokens = raw ? raw.split(',') : [];
  if (tokens.length > 20 || tokens.some(token => !/^[A-Za-z0-9_-]{22}$/.test(token))) bad('Invalid page tokens');
  const query = { select: page, is_published: 'eq.true', order: 'added_at.desc.nullslast,sort_order.asc,id.asc', limit: '20', offset: offset(params) };
  if (params.has('category')) {
    const category = id(params, 'category');
    query.select += ',matching:catalog_drawing_categories()';
    query['matching.category_id'] = `eq.${category}`;
    query.or = `(category_id.eq.${category},matching.not.is.null)`;
  }
  const { data: rows, headers } = await rest('canvas_drawings', { query, count: true });
  const match = /^(?:\*|\d+-\d+)\/(\d+)$/.exec(headers.get('content-range') ?? '');
  const total = match ? Number(match[1]) : NaN;
  if (!Number.isSafeInteger(total)) throw new HttpError(502, 'Catalog count unavailable');
  const missing = rows.filter(row => !row.outline_path).map(row => row.id);
  if (!missing.every(isId)) throw new HttpError(502, 'Invalid catalog data');
  let pageRows = rows;
  if (missing.length) {
    const { data: vectors } = await rest('catalog_drawings', { query: { select: 'id,regions,palette', id: `in.(${missing.join(',')})` } });
    const byId = new Map(vectors.map(({ id, regions, palette }) => [id, { regions, palette }]));
    pageRows = rows.map(row => !row.outline_path && byId.has(row.id) ? { ...row, ...byId.get(row.id) } : row);
  }
  if (raw === null) return { rows: pageRows, total };
  const known = new Set(tokens);
  const order = pageRows.map(row => createHash('sha256').update(JSON.stringify(row)).digest().subarray(0, 16).toString('base64url'));
  return { rows: pageRows.filter((_, i) => !known.has(order[i])), order, total };
}
