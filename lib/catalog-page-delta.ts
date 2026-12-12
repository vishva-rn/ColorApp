type Row = { id: string };
type Page = { rows: Row[]; order?: string[]; total: number };

function validOrder(order: unknown): order is string[] {
  return Array.isArray(order) && order.length <= 20 && new Set(order).size === order.length
    && order.every(token => typeof token === 'string' && /^[A-Za-z0-9_-]{22}$/.test(token));
}
function validRows(rows: unknown): rows is Row[] {
  return Array.isArray(rows) && rows.length <= 20 && rows.every(row => row && typeof row.id === 'string');
}

export function pageTokens(value: unknown): string[] {
  const page = value as Page | null | undefined;
  return page && validOrder(page.order) && validRows(page.rows) && page.rows.length === page.order.length ? page.order : [];
}

export function mergeCatalogPage(previous: unknown, response: unknown): Page {
  const page = response as Page | null;
  if (!page || !validRows(page.rows) || !Number.isSafeInteger(page.total) || page.total < 0) {
    throw new Error('Invalid Canvas page');
  }
  if (page.order === undefined) return page; // Older Node backend.
  if (!validOrder(page.order) || page.total < page.order.length) throw new Error('Invalid Canvas page order');

  const saved = new Map(pageTokens(previous).map((token, i) => [token, (previous as Page).rows[i]]));
  let next = 0;
  const rows = page.order.map(token => saved.get(token) ?? page.rows[next++]);
  if (next !== page.rows.length || rows.some(row => !row) || new Set(rows.map(row => row.id)).size !== rows.length) {
    throw new Error('Incomplete Canvas page update');
  }
  return { ...page, rows };
}
