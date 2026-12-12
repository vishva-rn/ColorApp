import test from 'node:test';
import assert from 'node:assert/strict';
import { createResourceCache } from '../lib/data-cache-core.ts';

function run(disk = new Map()) {
  let revision;
  let count = 0;
  let offline = false;
  const cache = createResourceCache({
    read: key => disk.get(key), write: (key, value) => disk.set(key, value), version: () => revision,
    load: async () => { count++; if (offline) throw Error('offline'); return { count }; },
  });
  return { cache, disk, revision: value => { revision = value; }, count: () => count, offline: () => { offline = true; } };
}

test('loads once on a miss, serves disk after restart, and fetches only on a changed revision', async () => {
  const first = run();
  first.revision('one');
  assert.deepEqual(await first.cache.fetch('events', '/events'), { count: 1 });
  const reopened = run(first.disk);
  assert.deepEqual(reopened.cache.read('events', '/events'), { count: 1 });
  await reopened.cache.fetch('events', '/events'); // No version available yet.
  reopened.revision('one');
  await reopened.cache.fetch('events', '/events');
  assert.equal(reopened.count(), 0);
  reopened.revision('two');
  await Promise.all([reopened.cache.fetch('events', '/events'), reopened.cache.fetch('events', '/events')]);
  await reopened.cache.fetch('events', '/events');
  assert.equal(reopened.count(), 1);
});

test('does not overwrite stale data or mark it current after a failed refresh', async () => {
  const first = run();
  first.revision('one');
  const saved = await first.cache.fetch('catalog', '/catalog/page');
  first.revision('two');
  first.offline();
  assert.deepEqual(await first.cache.fetch('catalog', '/catalog/page'), saved);
  assert.deepEqual(await first.cache.fetch('catalog', '/catalog/page'), saved);
  assert.equal(first.count(), 3);
  await assert.rejects(first.cache.fetch('catalog', '/catalog/page?offset=20'), /offline/);
});

test('a revision change during a request never labels an old response current', async () => {
  const first = run();
  first.revision('one');
  const old = first.cache.fetch('stories', '/stories');
  first.revision('two');
  await old;
  await first.cache.fetch('stories', '/stories');
  assert.equal(first.count(), 2);
});
