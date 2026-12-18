import assert from 'node:assert/strict';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';

const file = new URL('../ad-config.json', import.meta.url);
const original = readFileSync(file, 'utf8');

test('ad config edits change placements and the ads version without a restart', async (t) => {
  t.after(() => writeFileSync(file, original));
  const { staticAdsVersion, staticAdReads } = await import('../queries.mjs');
  const read = (placement) => staticAdReads.get('/ads/placement')(new URLSearchParams({ platform: 'android', placement }));
  const before = { version: staticAdsVersion(), row: read('new_drawing_reward') };
  assert.equal(before.row[0].rewarded, true);

  const config = JSON.parse(original);
  config.placements.find((p) => p.platform === 'android' && p.placement === 'new_drawing_reward').rewarded = false;
  writeFileSync(file, JSON.stringify(config, null, 2) + '\n');
  assert.equal(read('new_drawing_reward')[0].rewarded, false);
  assert.notEqual(staticAdsVersion(), before.version);

  writeFileSync(file, '{ not json');
  assert.equal(read('new_drawing_reward')[0].rewarded, false, 'keeps last good config on a bad file');

  writeFileSync(file, original);
  assert.equal(read('new_drawing_reward')[0].rewarded, true);
  assert.equal(staticAdsVersion(), before.version);
});
