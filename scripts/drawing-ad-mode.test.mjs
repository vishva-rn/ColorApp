import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveDrawingAdMode } from '../lib/drawing-ad-mode.ts';

test('rewarded and interstitial flags choose one format, with rewarded priority', () => {
  for (const [rewarded, interstitial, mode] of [
    [true, false, 'rewarded'], [false, true, 'interstitial'], [true, true, 'rewarded'], [false, false, 'none'],
  ]) assert.equal(resolveDrawingAdMode([{ enabled: true, rewarded, interstitial }]), mode);
});

test('master off, missing configuration or malformed flags never trigger an ad', () => {
  assert.equal(resolveDrawingAdMode([{ enabled: false, rewarded: true, interstitial: true }]), 'none');
  for (const value of [undefined, [], [{ enabled: true, rewarded: 'true' }]]) assert.equal(resolveDrawingAdMode(value), 'none');
});

test('old API responses still enable the original rewarded flow', () => {
  assert.equal(resolveDrawingAdMode([{ enabled: true }]), 'rewarded');
  assert.equal(resolveDrawingAdMode([{ enabled: false }]), 'none');
});
