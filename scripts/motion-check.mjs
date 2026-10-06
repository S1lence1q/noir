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

    for (const name of wanted.length ? wanted : Object.keys(scenarios)) {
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
