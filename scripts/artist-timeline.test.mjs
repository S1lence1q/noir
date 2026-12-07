import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './lib/load-ts.mjs';

const { artistTimeline } = await loadTs(new URL('../src/app/services/listening/artistPlays.ts', import.meta.url).pathname);

const NOW = Date.parse('2026-12-07T12:00:00Z');
const DAY = 86_400_000;
const ev = (daysAgo, title, artist = 'Mas', outcome = 'completed') => ({
  id: `${daysAgo}${title}`, songKey: title, title, artist, startedAt: NOW - daysAgo * DAY, listenedMs: 180_000, outcome, source: 'queue',
});

test('weeks from the first listen, at least 12, newest last', () => {
  const t = artistTimeline([ev(1, 'Signaler'), ev(2, 'Signaler'), ev(9, 'Ik Tænk'), ev(3, 'X', 'Josef'), ev(1, 'Skip', 'Mas', 'skipped')], 'Mas', NOW);
  assert.equal(t.weeks.length, 12);
  assert.equal(t.weeks[11], 2);
  assert.equal(t.weeks[10], 1);
  assert.equal(t.plays, 3);
  assert.equal(t.peakWeek, 11);
  assert.deepEqual(t.topTrack, { title: 'Signaler', plays: 2 });
  assert.equal(t.clipped, false);
});

test('features count for the main artist; long history keeps the last year', () => {
  const t = artistTimeline([ev(500, 'Old'), ev(1, 'Ik Tænk', 'Mas feat. Thor Farlov')], 'Mas', NOW);
  assert.equal(t.weeks.length, 52);
  assert.equal(t.clipped, true);
  assert.equal(t.plays, 2);
  assert.equal(t.weeks.reduce((a, b) => a + b, 0), 1);
});

test('nobody played: null', () => {
  assert.equal(artistTimeline([ev(1, 'Hej', 'Thor Farlov')], 'Mas', NOW), null);
});
