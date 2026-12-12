import test from 'node:test';
import assert from 'node:assert/strict';
import { pageTokens, mergeCatalogPage } from '../lib/catalog-page-delta.ts';

const tokens = ['A', 'B', 'C', 'D'].map(x => x.repeat(22));
const rows = ['a', 'b', 'c', 'd'].map(id => ({ id }));

test('adds a new item, keeps old rows in server order and discards a removed row', () => {
  const previous = { rows: rows.slice(0, 3), order: tokens.slice(0, 3), total: 3 };
  const delta = { rows: [rows[3]], order: [tokens[3], tokens[1], tokens[0]], total: 3 };
  assert.deepEqual(pageTokens(previous), previous.order);
  assert.deepEqual(mergeCatalogPage(previous, delta), { ...delta, rows: [rows[3], rows[1], rows[0]] });
});

test('accepts a legacy full page and rejects incomplete or duplicate delta data', () => {
  const old = { rows: [rows[0]], total: 1 };
  assert.deepEqual(mergeCatalogPage(undefined, old), old);
  assert.deepEqual(pageTokens(old), []);
  assert.throws(() => mergeCatalogPage(old, { rows: [], order: [tokens[1]], total: 1 }));
  assert.throws(() => mergeCatalogPage(old, { rows: [rows[0], rows[1]], order: [tokens[1], tokens[1]], total: 2 }));
});
