import assert from 'node:assert/strict';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { prefetchCharts, STOREFRONTS, validateChart } from './prefetch-charts.mjs';

const NOW = Date.parse('2026-11-03T10:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const feed = (code, age = 0) => ({ feed: {
  country: code,
  updated: new Date(NOW - age).toUTCString(),
  results: Array.from({ length: 20 }, (_, i) => ({ id: String(i + 1), name: `Song ${i}`, artistName: 'Artist' })),
} });
const response = (payload, status = 200) => ({ ok: status === 200, status, json: async () => payload });
const country = (url) => url.includes('/api/v2/') ? url.split('/')[5] : path.basename(url, '.json');
const isApple = (url) => url.startsWith('https://rss.marketingtools.apple.com/');
const silent = { info() {}, warn() {} };

async function sandbox(t) {
  const outDir = await mkdtemp(path.join(tmpdir(), 'noir-charts-test-'));
  t.after(() => rm(outDir, { recursive: true, force: true }));
  return { outDir, now: NOW, sleep: async () => {}, log: silent, summaryPath: undefined };
}

test('writes all ten charts, with original Apple timestamps and a build summary', async (t) => {
  const opts = await sandbox(t);
  const summaryPath = path.join(opts.outDir, 'summary.md');
  const rows = await prefetchCharts({ ...opts, summaryPath, fetchImpl: async (url) => response(feed(country(url))) });
  assert.equal(rows.length, 10);
  for (const code of STOREFRONTS) {
    assert.deepEqual(JSON.parse(await readFile(path.join(opts.outDir, `${code}.json`), 'utf8')), feed(code));
  }
  assert.match(await readFile(summaryPath, 'utf8'), /\| dk \| Apple \|/);
});

test('retries a timeout and invalid JSON, then uses the successful Apple response', async (t) => {
  const opts = await sandbox(t);
  let attempts = 0;
  const rows = await prefetchCharts({ ...opts, fetchImpl: async (url) => {
    if (country(url) === 'dk') {
      attempts++;
      if (attempts === 1) throw new Error('timeout');
      if (attempts === 2) return { ok: true, json: async () => { throw new SyntaxError('HTML, not JSON'); } };
    }
    return response(feed(country(url)));
  } });
  assert.equal(attempts, 3);
  assert.equal(rows.find((row) => row.code === 'dk').source, 'Apple');
});

test('recovers when Apple only responds on the fifth attempt', async (t) => {
  const opts = await sandbox(t);
  let attempts = 0;
  const rows = await prefetchCharts({ ...opts, fetchImpl: async (url) => {
    if (country(url) === 'dk' && ++attempts < 5) throw new Error('timeout');
    return response(feed(country(url)));
  } });
  assert.equal(attempts, 5);
  assert.equal(rows.find((row) => row.code === 'dk').source, 'Apple');
});

test('a clean checkout can reuse a valid deployed chart after Apple fails', async (t) => {
  const opts = await sandbox(t);
  let dkAttempts = 0;
  const rows = await prefetchCharts({ ...opts, fetchImpl: async (url) => {
    if (country(url) === 'dk') {
      if (isApple(url)) { dkAttempts++; return response(null, 503); }
      return response(feed('dk', DAY));
    }
    return response(feed(country(url)));
  } });
  assert.equal(dkAttempts, 5);
  assert.equal(rows.find((row) => row.code === 'dk').source, 'deployed fallback');
  assert.deepEqual(JSON.parse(await readFile(path.join(opts.outDir, 'dk.json'), 'utf8')), feed('dk', DAY));
});

test('selects the newer fallback and can build offline with complete valid local snapshots', async (t) => {
  const opts = await sandbox(t);
  for (const code of STOREFRONTS) await writeFile(path.join(opts.outDir, `${code}.json`), JSON.stringify(feed(code, DAY)));
  const rows = await prefetchCharts({ ...opts, fetchImpl: async (url) => {
    if (isApple(url) || country(url) !== 'dk') throw new Error('offline');
    return response(feed('dk'));
  } });
  assert.equal(rows.find((row) => row.code === 'dk').source, 'deployed fallback');
  assert.ok(rows.filter((row) => row.code !== 'dk').every((row) => row.source === 'local fallback'));
});

test('one missing region blocks the entire set and leaves existing files unchanged', async (t) => {
  const opts = await sandbox(t);
  const original = JSON.stringify(feed('dk', DAY));
  await writeFile(path.join(opts.outDir, 'dk.json'), original);
  await assert.rejects(prefetchCharts({ ...opts, fetchImpl: async (url) => {
    if (country(url) === 'us') return response(null, 404);
    return response(feed(country(url)));
  } }), /Incomplete charts \(9\/10\).*us/);
  assert.deepEqual(await readdir(opts.outDir), ['dk.json']);
  assert.equal(await readFile(path.join(opts.outDir, 'dk.json'), 'utf8'), original);
});

test('total outage with stale local snapshots fails instead of shipping empty or expired charts', async (t) => {
  const opts = await sandbox(t);
  for (const code of STOREFRONTS) await writeFile(path.join(opts.outDir, `${code}.json`), JSON.stringify(feed(code, 8 * DAY)));
  await assert.rejects(prefetchCharts({ ...opts, fetchImpl: async () => { throw new Error('offline'); } }), /Incomplete charts \(0\/10\)/);
});

test('rejects wrong regions, incomplete/duplicate/malformed entries and invalid timestamps', () => {
  assert.throws(() => validateChart(feed('us'), 'dk', NOW), /country/);
  for (const age of [8 * DAY, -2 * DAY, NaN]) {
    assert.throws(() => validateChart(feed('dk', age), 'dk', NOW), /timestamp/);
  }
  for (const mutate of [
    (p) => p.feed.results.pop(),
    (p) => { p.feed.results[0].name = ' '; },
    (p) => { p.feed.results[0].artistName = ''; },
    (p) => { p.feed.results[1].id = p.feed.results[0].id; },
  ]) {
    const payload = feed('dk');
    mutate(payload);
    assert.throws(() => validateChart(payload, 'dk', NOW), /20 distinct/);
  }
});
