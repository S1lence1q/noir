// Drive the dev app in headless Chromium with every outside service answered from fixtures.
// The cloud sandbox cannot reach Piped, Deezer or Apple; this checks NOIR's own logic and UI.
// Usage: import { openApp } from './mock-app.mjs'; const { page, browser, log } = await openApp(fixtures)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

/**
 * fixtures: {
 *   piped: { [query]: items[] }            Piped /search items (url, title, uploaderName, duration…)
 *   deezer: (path) => json | undefined     /deezer/* (dev proxy) answers
 *   apple: (path, params) => results[] | undefined
 * }
 */
export async function openApp(fixtures = {}, { url = 'http://localhost:5173/', storage = {}, width = 1440, height = 900 } = {}) {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const log = [];
  const calls = [];
  await context.addInitScript((entries) => {
    for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
  }, storage);

  const t0 = Date.now();
  const delay = (ms) => (ms ? new Promise((r) => setTimeout(r, ms)) : null);
  await context.route('**/*', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const stamp = () => `${String(Date.now() - t0).padStart(6)}ms`;
    if (u.hostname === 'localhost') {
      if (u.pathname.startsWith('/deezer/')) {
        const path = u.pathname.replace(/^\/deezer/, '') + u.search;
        calls.push(`${stamp()} deezer ${path}`);
        await delay(fixtures.deezerDelayMs);
        const body = fixtures.deezer?.(path, u) ?? { data: [] };
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      }
      return route.continue();
    }
    if (u.hostname.includes('piped') || u.hostname.includes('invidious') || u.hostname.includes('nadeko')) {
      if (u.pathname === '/search') {
        const q = u.searchParams.get('q') || '';
        const filter = u.searchParams.get('filter');
        calls.push(`${stamp()} piped ${filter} ${q}`);
        const items = fixtures.piped?.[q.toLowerCase()] ?? fixtures.pipedFallback?.(q) ?? [];
        if (fixtures.pipedDelayMs) await new Promise((r) => setTimeout(r, fixtures.pipedDelayMs));
        return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ items, nextpage: null }) });
      }
      calls.push(`piped-other ${u.pathname}`);
      return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: '' });
    }
    if (u.hostname === 'itunes.apple.com') {
      const params = Object.fromEntries(u.searchParams);
      calls.push(`${stamp()} apple ${u.pathname} ${params.term || params.id || ''}`);
      await delay(fixtures.appleDelayMs);
      const results = fixtures.apple?.(u.pathname, params) ?? [];
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ results }) });
    }
    if (u.hostname === 'www.youtube.com' && u.pathname === '/iframe_api') {
      const { readFileSync } = await import('node:fs');
      return route.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(new URL('./fake-youtube.js', import.meta.url), 'utf8') });
    }
    if (req.resourceType() === 'image') return route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL });
    calls.push(`blocked ${u.hostname}${u.pathname}`);
    return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: '' });
  });

  const page = await context.newPage();
  page.on('console', async (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    let text = m.text();
    // React puts the component stack in a separate argument.
    if (/Maximum update depth|Cannot update a component/.test(text)) {
      try { text += ' ' + (await Promise.all(m.args().map((a) => a.jsonValue().catch(() => '')))).join(' '); } catch {}
    }
    if (m.type() === 'error' || /Maximum update depth/.test(text)) log.push(text);
  });
  page.on('pageerror', (e) => log.push(`pageerror ${e.message}`));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  return { browser, context, page, log, calls, t0, mark: (label) => calls.push(`${String(Date.now() - t0).padStart(6)}ms ---- ${label}`) };
}

/** A Piped search item. */
export const item = (id, uploaderName, title, duration = 180) => ({
  url: `/watch?v=${id.padEnd(11, 'x').slice(0, 11)}`,
  type: 'stream',
  title,
  uploaderName,
  uploaderUrl: `/channel/UC${uploaderName.replace(/\W/g, '')}`,
  duration,
});
