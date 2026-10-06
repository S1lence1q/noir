#!/usr/bin/env node
/**
 * Motion check in a headless Chrome that nothing can throttle (the Claude browser pane stops
 * animating when the app window is in the background). Zero dependencies: it talks to the
 * Chrome for Testing that Playwright caches, over the DevTools protocol.
 *
 *   npm run dev                                  (in another terminal)
 *   node scripts/motion-check.mjs [backup.json] [scenario ...]
 *
 * Scenarios: np-open, np-close, np-to-artist, artist-load, skeleton. Frames and a metrics log
 * land in motion-out/<scenario>/ (git-ignored). The backup is a NOIR "Export library" file; it is
 * merged in through the app's own importer so the run has a real library.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.NOIR_URL ?? 'http://localhost:5173';
const PORT = 9333;
const OUT = 'motion-out';
const W = 1440;
const H = 900;

const args = process.argv.slice(2);
const backupPath = args.find((a) => a.endsWith('.json'));
const wanted = args.filter((a) => !a.endsWith('.json'));

function findChrome() {
  const root = join(homedir(), 'Library/Caches/ms-playwright');
  if (!existsSync(root)) throw new Error('No Playwright Chromium cache found; run `npx playwright install chromium` once.');
  for (const dir of readdirSync(root).filter((d) => d.startsWith('chromium-'))) {
    const bin = join(root, dir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
    if (existsSync(bin)) return bin;
  }
  throw new Error('Chrome for Testing not found in the Playwright cache.');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch() {
  const profile = join(tmpdir(), `noir-motion-${Date.now()}`);
  const chrome = spawn(
    findChrome(),
    [
      '--headless=new',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profile}`,
      `--window-size=${W},${H}`,
      '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--no-first-run',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );
  for (let i = 0; i < 50; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = targets.find((t) => t.type === 'page');
      if (page) return { chrome, wsUrl: page.webSocketDebuggerUrl };
    } catch {
      /* not up yet */
    }
    await sleep(200);
  }
  throw new Error('Chrome did not start');
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const listeners = new Set();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    } else if (msg.method) {
      for (const fn of listeners) fn(msg);
    }
  };
  const ready = new Promise((resolve) => (ws.onopen = resolve));
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      pending.set(n, { resolve, reject });
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  return { ready, send, evaluate, on: (fn) => listeners.add(fn), off: (fn) => listeners.delete(fn), close: () => ws.close() };
}

/** Collects layout shifts from the very start of every load (Chrome's own layout-shift entries). */
const SHIFT_OBSERVER = `
window.__shifts = [];
new PerformanceObserver((list) => {
  for (const e of list.getEntries()) {
    if (e.hadRecentInput) continue;
    const label = (n) => n ? (n.tagName.toLowerCase() + (n.className && typeof n.className === 'string' ? '.' + n.className.trim().split(/\\s+/).slice(0, 2).join('.') : '')) : '?';
    window.__shifts.push({
      t: Math.round(e.startTime),
      value: +e.value.toFixed(4),
      nodes: e.sources.slice(0, 3).map((s) => ({ el: label(s.node), dy: Math.round(s.currentRect.y - s.previousRect.y), dh: Math.round(s.currentRect.height - s.previousRect.height), dx: Math.round(s.currentRect.x - s.previousRect.x) })),
    });
  }
}).observe({ type: 'layout-shift', buffered: true });
`;

/** In-page helpers, installed once per load. */
const HELPERS = `
window.__w = (ms) => new Promise((r) => setTimeout(r, ms));
window.__btn = (match) => [...document.querySelectorAll('button')].find((b) => {
  const t = (b.getAttribute('aria-label') || b.textContent || '').trim();
  return match instanceof RegExp ? match.test(t) : t === match;
});
/** Samples rect + opacity of selectors on every animation frame for ms; returns [{t, ...}]. */
window.__sample = (selectors, ms) => new Promise((resolve) => {
  const rows = []; const t0 = performance.now();
  const tick = () => {
    const t = Math.round(performance.now() - t0);
    const row = { t };
    for (const [name, sel] of Object.entries(selectors)) {
      const el = document.querySelector(sel);
      if (!el) { row[name] = null; continue; }
      const r = el.getBoundingClientRect();
      row[name] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), o: +getComputedStyle(el).opacity, bg: getComputedStyle(el).backgroundPositionX };
    }
    rows.push(row);
    if (t < ms) requestAnimationFrame(tick); else resolve(rows);
  };
  requestAnimationFrame(tick);
});
`;

async function main() {
  const { chrome, wsUrl } = await launch();
  const cdp = connect(wsUrl);
  await cdp.ready;
  const results = {};
  try {
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: SHIFT_OBSERVER });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });

    const load = async () => {
      await cdp.send('Page.navigate', { url: APP });
      await sleep(2500);
      await cdp.evaluate(HELPERS);
    };

    await load();
    if (backupPath) {
      const text = readFileSync(backupPath, 'utf8');
      const counts = await cdp.evaluate(`(async () => {
        const m = await import('/src/app/services/libraryBackup.ts');
        return m.importLibraryBackup(m.parseLibraryBackup(${JSON.stringify(text)}));
      })()`);
      console.log('imported', JSON.stringify(counts));
      await load();
    }

    /** Records a screencast while `action` runs, and returns the page's own samples. */
    const record = async (name, action) => {
      const dir = join(OUT, name);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      let n = 0;
      const onFrame = (msg) => {
        if (msg.method !== 'Page.screencastFrame') return;
        const file = join(dir, `${String(n++).padStart(3, '0')}-${Date.now() % 100000}.jpg`);
        writeFileSync(file, Buffer.from(msg.params.data, 'base64'));
        cdp.send('Page.screencastFrameAck', { sessionId: msg.params.sessionId }).catch(() => {});
      };
      cdp.on(onFrame);
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, everyNthFrame: 1 });
      let metrics;
      try {
        metrics = await action();
      } finally {
        await cdp.send('Page.stopScreencast');
        cdp.off(onFrame);
      }
      writeFileSync(join(dir, 'metrics.json'), JSON.stringify(metrics, null, 1));
      results[name] = { frames: n, metrics };
      console.log(`${name}: ${n} frames → ${dir}`);
    };

    const startPlaying = async () => {
      // Favorites → first row: sets the current song (the stream itself may not resolve headless).
      await cdp.evaluate(`(async () => { __btn('Library').click(); await __w(900);
        const fav = [...document.querySelectorAll('*')].find((e) => e.children.length < 6 && /^Favorites\\s*\\d*$/.test(e.textContent.trim()) && e.closest('button,a,[role=button]'));
        fav.closest('button,a,[role=button]').click(); await __w(1200);
        __btn(/^Play$/i)?.click(); await __w(2500); })()`);
    };
    const openNowPlaying = () =>
      cdp.evaluate(`(async () => { __btn(/now playing/i)?.click(); await __w(1600); return !!document.querySelector('.noir-now-playing-title'); })()`);
    const closeNowPlaying = () =>
      cdp.evaluate(`(async () => { __btn(/close/i)?.click(); await __w(900); })()`);

    // Discover builds its feed from the library; wait (up to 25 s) for "Artists you might like".
    const openDiscover = () =>
      cdp.evaluate(`(async () => {
        window.__artistCard = () => {
          const h = [...document.querySelectorAll('h2,h3')].find((e) => e.textContent === 'Artists you might like');
          return h?.closest('section')?.querySelector('button,a');
        };
        __btn('Discover').click();
        for (let i = 0; i < 50 && !__artistCard(); i++) await __w(500);
        return !!__artistCard();
      })()`);

    /** What a scenario needs on screen before its recording starts. */
    const setups = {
      'np-open': startPlaying,
      'np-close': async () => {
        await startPlaying();
        await openNowPlaying();
      },
      'np-to-artist': async () => {
        await startPlaying();
        await openNowPlaying();
      },
      'cold-start': () =>
        cdp.evaluate(`(async () => { localStorage.clear(); const dbs = await indexedDB.databases(); await Promise.all(dbs.map((d) => new Promise((r) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = () => r(); }))); })()`),
      'artist-load': openDiscover,
      skeleton: openDiscover,
    };

    const scenarios = {
      'np-open': async () => {
        return cdp.evaluate(`(async () => { const s = __sample({ title: '.noir-now-playing-title', art: '.noir-now-playing-art-slot', bar: '.noir-compact-art-wrap' }, 1400);
          __btn(/now playing/i)?.click(); return s; })()`);
      },
      'np-close': async () => {
        return cdp.evaluate(`(async () => { const s = __sample({ art: '.noir-now-playing-art-slot', bar: '.noir-compact-art-wrap', canvas: '.noir-canvas > div:nth-of-type(2)' }, 1200);
          __btn(/^Close/i)?.click(); return s; })()`);
      },
      'np-to-artist': async () => {
        return cdp.evaluate(`(async () => { const s = __sample({ overlay: '.absolute.inset-0.z-40', np: '.noir-now-playing-title', hero: '.noir-artist-hero' }, 1400);
          document.querySelector('button.noir-now-playing-artist')?.click(); return s; })()`);
      },
      // First run on an empty profile: records the screen settling in (frames only, read them by eye).
      'cold-start': async () => {
        await cdp.send('Page.navigate', { url: APP });
        await sleep(6000);
        return 'frames only';
      },
      'artist-load': async () => {
        return cdp.evaluate(`(async () => {
          const card = __artistCard(); if (!card) return 'no artist card';
          const s = __sample({ hero: '.noir-artist-hero', skeleton: '[aria-busy=true]', shimmer: '.noir-skeleton-box' }, 3500);
          card.click(); return s; })()`);
      },
      // Same page load, read for the skeleton shimmer: background-position must travel and opacity must hold.
      skeleton: async () => {
        return cdp.evaluate(`(async () => {
          const card = __artistCard(); if (!card) return 'no artist card';
          const s = __sample({ shimmer: '.noir-skeleton-box' }, 1500);
          card.click(); return s; })()`);
      },
    };

    // Ad hoc: NOIR_EVAL='js' NOIR_TAB=Discover node scripts/motion-check.mjs backup.json eval  → prints the result after 12 s.
    if (wanted.includes('eval')) {
      await cdp.send('Page.navigate', { url: APP });
      await sleep(1500);
      await cdp.evaluate(HELPERS);
      if (process.env.NOIR_TAB) await cdp.evaluate(`__btn(${JSON.stringify(process.env.NOIR_TAB)})?.click()`);
      await sleep(Number(process.env.NOIR_WAIT ?? 12000));
      console.log(JSON.stringify(await cdp.evaluate(process.env.NOIR_EVAL ?? 'document.title'), null, 1));
    }

    /**
     * Where every heading sits, every 100 ms: shows which block arrives late and what it pushes.
     * `go` is the in-page script that gets to the place (it runs once, then sampling starts).
     */
    const HEADINGS = `[...document.querySelectorAll('h1,h2,h3,.noir-search-palette-label')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.textContent.trim().slice(0, 24) + '@' + Math.round(e.getBoundingClientRect().y))`;
    const timelines = {
      'timeline-discover': { go: `__btn('Discover')?.click()` },
      'timeline-home': { go: `__btn('Home')?.click()` },
      'timeline-library': { go: `__btn('Library')?.click()` },
      // A brand-new profile: the first-run screen and what it does as it settles.
      'timeline-cold': { fresh: true, go: `__btn('Home')?.click()` },
      'timeline-search': {
        go: `(async () => { __btn('Search')?.click(); await __w(700);
          const input = document.querySelector('.noir-search-palette input[type=text], input[placeholder^="Search"]');
          const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
          set.call(input, 'kim larsen'); input.dispatchEvent(new Event('input', { bubbles: true })); })()`,
        extra: `document.querySelectorAll('.noir-search-palette-row, [role=option]').length + ' rows'`,
      },
      'timeline-artist': {
        go: `(async () => { __btn('Home')?.click(); await __w(2500);
          const h = [...document.querySelectorAll('h2,h3')].find((e) => /Artists you play/.test(e.textContent));
          h?.closest('section')?.querySelector('button,a')?.click(); })()`,
        extra: `[...document.querySelectorAll('.noir-collection-list, .noir-artist-hero, .noir-artist-latest')].map((e) => e.className.split(' ')[0].replace('noir-','') + ':' + Math.round(e.getBoundingClientRect().height) + 'h/' + e.children.length).join(' ')`,
      },
      'timeline-mix': {
        go: `(async () => { __btn('Home')?.click(); await __w(2500);
          document.querySelector('.noir-home-fan-card')?.click(); })()`,
        extra: `document.querySelectorAll('.noir-song-row').length + ' rows'`,
      },
    };
    for (const name of wanted.filter((n) => n in timelines)) {
      if (timelines[name].fresh) {
        await cdp.evaluate(`(async () => { localStorage.clear(); const dbs = await indexedDB.databases(); await Promise.all(dbs.map((d) => new Promise((r) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = () => r(); }))); })()`);
      }
      await cdp.send('Page.navigate', { url: APP });
      await sleep(1500);
      await cdp.evaluate(HELPERS);
      const rows = await cdp.evaluate(`(async () => {
        ${timelines[name].go.trim().startsWith('(async') ? 'await ' : ''}${timelines[name].go};
        const out = []; const t0 = performance.now(); let prev = '';
        while (performance.now() - t0 < 14000) {
          const hs = ${HEADINGS};
          const sk = document.querySelectorAll('.noir-skeleton, .noir-skeleton-box, [aria-busy=true]').length;
          const line = hs.join(' | ') + ' [sk ' + sk + '] ' + (${timelines[name].extra ?? "''"});
          if (line !== prev) out.push(Math.round(performance.now() - t0) + 'ms  ' + line);
          prev = line; await __w(100);
        }
        return out; })()`);
      mkdirSync(join(OUT, name), { recursive: true });
      writeFileSync(join(OUT, name, 'metrics.json'), JSON.stringify(rows, null, 1));
      console.log(`${name}:`);
      for (const r of rows.length > 24 ? [...rows.slice(0, 8), '  …', ...rows.slice(-10)] : rows) console.log('  ' + r);
    }

    const timelinesGo = (name) => `(async () => { ${timelines[name].go.trim().startsWith('(async') ? 'await ' : ''}${timelines[name].go}; })()`;

    /** Layout-shift scenarios: load a place from cold and list everything that moved after first paint. */
    const shiftScenarios = {
      'shifts-cold': { fresh: true, tab: 'Home', wait: 9000 },
      'shifts-home': { tab: 'Home', wait: 9000 },
      'shifts-discover': { tab: 'Discover', wait: 14000 },
      'shifts-library': { tab: 'Library', wait: 6000 },
      'shifts-artist': { tab: 'Home', wait: 14000, go: timelinesGo('timeline-artist') },
      'shifts-mix': { tab: 'Home', wait: 8000, go: timelinesGo('timeline-mix') },
    };
    for (const name of wanted.filter((n) => shiftScenarios[n])) {
      const sc = shiftScenarios[name];
      if (sc.fresh) {
        await cdp.evaluate(`(async () => { localStorage.clear(); const dbs = await indexedDB.databases(); await Promise.all(dbs.map((d) => new Promise((r) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = () => r(); }))); })()`);
      }
      await cdp.send('Page.navigate', { url: APP });
      await sleep(1800);
      await cdp.evaluate(HELPERS);
      if (sc.tab) await cdp.evaluate(`__btn(${JSON.stringify(sc.tab)})?.click()`);
      if (sc.go) await cdp.evaluate(sc.go);
      await sleep(sc.wait);
      const shifts = await cdp.evaluate('window.__shifts');
      const total = shifts.reduce((a, b) => a + b.value, 0);
      mkdirSync(join(OUT, name), { recursive: true });
      writeFileSync(join(OUT, name, 'metrics.json'), JSON.stringify({ total: +total.toFixed(4), shifts }, null, 1));
      console.log(`${name}: ${shifts.length} shifts, total ${total.toFixed(3)}`);
      for (const sh of shifts.filter((x) => x.value >= 0.002)) console.log(`  t=${sh.t}ms value=${sh.value} ${sh.nodes.map((n) => `${n.el} dy=${n.dy} dh=${n.dh}`).join(' | ')}`);
    }

    for (const name of wanted.length ? wanted.filter((n) => !shiftScenarios[n] && !(n in timelines) && n !== 'eval') : Object.keys(scenarios)) {
      if (!scenarios[name]) throw new Error(`Unknown scenario ${name}`);
      await load();
      await setups[name]?.();
      await record(name, scenarios[name]);
    }
    writeFileSync(join(OUT, 'summary.json'), JSON.stringify(Object.fromEntries(Object.entries(results).map(([k, v]) => [k, { frames: v.frames }])), null, 1));
  } finally {
    cdp.close();
    chrome.kill();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
