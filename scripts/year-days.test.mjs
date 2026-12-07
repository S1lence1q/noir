import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTs } from './lib/load-ts.mjs';

const { yearDays, yearDayDate } = await loadTs(new URL('../src/app/services/listening/yearDays.ts', import.meta.url).pathname);
const NOW = new Date(2026, 11, 7, 15, 0).getTime(); // Monday 7 Dec 2026, local
const at = (daysAgo, h = 12) => { const d = new Date(NOW); d.setDate(d.getDate() - daysAgo); d.setHours(h, 0, 0, 0); return d.getTime(); };
const ev = (daysAgo, min = 3, outcome = 'completed') => ({ id: `${daysAgo}-${min}-${outcome}`, songKey: 'x', title: 't', artist: 'a', startedAt: at(daysAgo), listenedMs: min * 60_000, outcome, source: 'queue' });

test('weeks start on Monday, today is the last real cell', () => {
  const events = [0, 1, 2, 3, 4, 5, 6, 10].map((d) => ev(d));
  const y = yearDays(events, NOW);
  assert.equal(y.days.length % 7, 0);
  assert.equal(yearDayDate(y, 0).getDay(), 1, 'first column starts on a Monday');
  assert.equal(yearDayDate(y, y.todayIndex).getDate(), 7);
  assert.equal(y.days[y.todayIndex], 3);
  assert.equal(y.days[y.todayIndex + 1] ?? null, null);
  assert.equal(y.todayIndex - y.firstIndex, 364);
  assert.equal(y.activeDays, 8);
  assert.equal(y.longestRun, 7);
});

test('skips do not count; the peak is the biggest day', () => {
  const events = [0, 1, 2, 3, 4, 5, 6].map((d) => ev(d)).concat([ev(3, 40), ev(2, 90, 'skipped')]);
  const y = yearDays(events, NOW);
  assert.equal(yearDayDate(y, y.peakIndex).getDate(), 4);
  assert.equal(y.days[y.todayIndex - 2], 3);
});

test('fewer than seven days with music: null', () => {
  assert.equal(yearDays([ev(0), ev(1), ev(400)], NOW), null);
});
