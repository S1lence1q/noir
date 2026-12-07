// 3000 liked songs (a real Spotify library): how long does Favorites take to open and scroll?
import { openWorld } from './world-app.mjs';
const N = Number(process.env.N || 3000);
const { page, browser } = await openWorld({ library: false, outDir: process.env.SHOTS || '/tmp' });
await page.evaluate((n) => {
  const now = Date.now();
  const favs = Array.from({ length: n }, (_, i) => ({ id: `spotify:t${i}`, title: `Song ${i}`, artist: `Artist ${i % 300}`, thumbnail: '', videoId: '', favoritedAt: now - i * 1000 }));
  localStorage.setItem('noir_favorites', JSON.stringify(favs));
}, N);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
const t0 = Date.now();
await page.getByRole('button', { name: /^Favorites/ }).first().click();
await page.waitForFunction(() => document.querySelectorAll('.noir-track-row, [data-search-result-index]').length > 0, null, { timeout: 30000 });
const t1 = Date.now();
const rows = await page.evaluate(() => document.querySelectorAll('.noir-track-row, [data-search-result-index]').length);
const longTask = await page.evaluate(() => new Promise((res) => { const s = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => res(performance.now() - s))); }));
console.log(`N=${N} open→rows ${t1 - t0} ms, rows in DOM ${rows}, next frames ${Math.round(longTask)} ms`);
await page.mouse.move(800, 500);
const s0 = Date.now();
for (let k = 0; k < 10; k++) await page.mouse.wheel(0, 2000);
await page.waitForTimeout(100);
console.log(`10 wheel scrolls ${Date.now() - s0} ms`);
for (let k = 0; k < 80; k++) { await page.mouse.wheel(0, 4000); await page.waitForTimeout(40); }
await page.waitForTimeout(500);
console.log('rows after scrolling to the end:', await page.evaluate(() => document.querySelectorAll('.noir-track-row, [data-search-result-index]').length),
  'last title:', await page.evaluate(() => [...document.querySelectorAll('.noir-song-title')].pop()?.textContent));
await browser.close();
