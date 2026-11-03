/** Build complete Apple chart snapshots; never deploy a partial collection. */
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

const OUT_DIR = fileURLToPath(new URL('../public/charts/', import.meta.url));
const APPLE_BASE = 'https://rss.marketingtools.apple.com';
const DEPLOYED_BASE = 'https://noir.arkivet.xyz/charts/';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const ATTEMPTS = 5;
export const STOREFRONTS = ['dk', 'us', 'gb', 'se', 'no', 'de', 'fr', 'jp', 'ca', 'au'];

export function validateChart(payload, code, now = Date.now()) {
  const feed = payload?.feed;
  const updated = Date.parse(feed?.updated);
  if (feed?.country !== code) throw new Error('wrong or missing country');
  if (!Number.isFinite(updated) || updated > now + 24 * 60 * 60 * 1000 || now - updated > MAX_AGE_MS) {
    throw new Error('feed timestamp missing, invalid or older than 7 days');
  }
  if (!Array.isArray(feed.results) || feed.results.length !== 20 ||
      feed.results.some((track) => !track?.id || !track.name?.trim() || !track.artistName?.trim()) ||
      new Set(feed.results.map((track) => track.id)).size !== 20) {
    throw new Error('expected 20 distinct playable chart entries');
  }
  return payload;
}

export async function prefetchCharts({
  outDir = OUT_DIR,
  fetchImpl = fetch,
  sleep = delay,
  now = Date.now(),
  log = console,
  summaryPath = process.env.GITHUB_STEP_SUMMARY,
} = {}) {
  async function request(url, code) {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'NOIR-chart-prefetch/2.0' },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return validateChart(await response.json(), code, now);
  }

  async function loadStorefront(code) {
    const url = `${APPLE_BASE}/api/v2/${code}/music/most-played/20/songs.json`;
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      try {
        return { code, payload: await request(url, code), source: 'Apple' };
      } catch (error) {
        log.warn(`[charts] ${code}: Apple attempt ${attempt}/${ATTEMPTS} failed: ${error.message}`);
        if (attempt < ATTEMPTS) await sleep(attempt * 1000);
      }
    }

    // Local snapshots help offline builds; Pages persists across clean CI checkouts.
    // Keep Apple's original timestamp: using a fallback must never reset its age.
    const fallbacks = [];
    try {
      fallbacks.push({ code, payload: validateChart(JSON.parse(await readFile(path.join(outDir, `${code}.json`), 'utf8')), code, now), source: 'local fallback' });
    } catch (error) {
      log.warn(`[charts] ${code}: local fallback unavailable: ${error.message}`);
    }
    try {
      fallbacks.push({ code, payload: await request(`${DEPLOYED_BASE}${code}.json`, code), source: 'deployed fallback' });
    } catch (error) {
      log.warn(`[charts] ${code}: deployed fallback unavailable: ${error.message}`);
    }
    fallbacks.sort((a, b) => Date.parse(b.payload.feed.updated) - Date.parse(a.payload.feed.updated));
    if (!fallbacks.length) throw new Error(`${code}: no valid chart after retries or fallback`);
    const fallback = fallbacks[0];
    log.warn(`[charts] ${code}: using ${fallback.source} from ${fallback.payload.feed.updated}`);
    return fallback;
  }

  // Three concurrent requests avoid hammering Apple; each attempt has its own timeout.
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (next < STOREFRONTS.length) {
      const code = STOREFRONTS[next++];
      try {
        results.push({ status: 'fulfilled', value: await loadStorefront(code) });
      } catch (reason) {
        results.push({ status: 'rejected', code, reason });
      }
    }
  }));

  const ready = results.filter((result) => result.status === 'fulfilled').map((result) => result.value);
  const failed = results.filter((result) => result.status === 'rejected');
  const rows = ready.sort((a, b) => STOREFRONTS.indexOf(a.code) - STOREFRONTS.indexOf(b.code));
  if (summaryPath) {
    await appendFile(summaryPath, [
      '## Chart snapshots', '', '| Region | Source | Apple updated |', '| --- | --- | --- |',
      ...rows.map(({ code, source, payload }) => `| ${code} | ${source} | ${payload.feed.updated} |`),
      ...failed.map(({ code }) => `| ${code} | **Missing — deployment blocked** | — |`), '',
    ].join('\n') + '\n');
  }
  if (failed.length) {
    throw new Error(`Incomplete charts (${ready.length}/${STOREFRONTS.length}); build blocked: ${failed.map(({ reason }) => reason.message).join('; ')}`);
  }

  // Validate the entire set before changing files, including on an existing checkout.
  await mkdir(outDir, { recursive: true });
  for (const { code, payload, source } of rows) {
    await writeFile(path.join(outDir, `${code}.json`), JSON.stringify(payload), 'utf8');
    log.info(`[charts] ${code}: ${payload.feed.results.length} tracks (${source}; ${payload.feed.updated})`);
  }
  log.info(`[charts] Complete: ${rows.length}/${STOREFRONTS.length} storefronts → public/charts/`);
  return rows;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    await prefetchCharts();
  } catch (error) {
    console.error(`[charts] ${error.message}`);
    process.exitCode = 1;
  }
}
