import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './lib/load-ts.mjs';

const { topTracks } = await loadTs(new URL('../src/app/services/listening/tasteProfile.ts', import.meta.url).pathname);
const ev = (i, songKey, title = 'Signaler', artist = 'Mas') => ({ id: `e${i}`, songKey, title, artist, startedAt: Date.now() - i * 1000, listenedMs: 180000, outcome: 'completed', source: 'queue' });

test('a Spotify play and a NOIR play of the same song are one song, under the playable key', () => {
  const top = topTracks([ev(1, 'spotify:abc'), ev(2, 'spotify:abc'), ev(3, 'vid12345678'), ev(4, 'spotify:zzz', 'Ik Tænk')]);
  assert.equal(top.length, 2);
  assert.equal(top[0].songKey, 'vid12345678');
  assert.equal(top[0].plays, 3);
  assert.equal(top[1].songKey, 'spotify:zzz');
});
