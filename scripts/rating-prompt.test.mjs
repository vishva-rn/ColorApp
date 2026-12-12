import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRatingPrompt } from '../lib/rating-prompt.ts';

function setup(initial) {
  let value = initial;
  const gate = createRatingPrompt({ read: async () => value, save: async () => { value = '1'; } });
  return { gate, value: () => value };
}

test('remembers a successful store action and does not repeat it', async () => {
  const { gate, value } = setup();
  assert.equal(await gate.shouldShow(), true);
  assert.equal(await gate.submit(async () => true), true);
  assert.equal(value(), '1');
  assert.equal(await gate.shouldShow(), false);
  assert.equal(await setup(value()).gate.shouldShow(), false);
});

test('an unavailable or failed store action remains eligible', async () => {
  const { gate, value } = setup();
  assert.equal(await gate.submit(async () => false), false);
  await assert.rejects(gate.submit(async () => { throw Error('unavailable'); }));
  assert.equal(value(), undefined);
  assert.equal(await gate.shouldShow(), true);
});
