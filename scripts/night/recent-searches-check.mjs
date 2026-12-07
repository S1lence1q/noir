// Recent searches: open an artist and play a song from search, reopen the palette, remove one.
import { openWorld } from './world-app.mjs';
const { page, browser, shot } = await openWorld({ library: true, outDir: process.env.SHOTS || '/tmp' });
const palette = async (q) => {
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.keyboard.press('/');
  await page.waitForTimeout(300);
  if (q) { await page.keyboard.type(q); await page.waitForTimeout(1500); }
};
await palette('kundo');
await page.keyboard.press('Enter'); // artist card
await page.waitForTimeout(1500);
await palette('gilli lighter');
await page.keyboard.press('Enter'); // top result song
await page.waitForTimeout(1500);
await palette('');
await page.waitForTimeout(600);
const labels = await page.locator('.noir-search-palette-label').allTextContents();
const titles = await page.locator('.noir-search-palette-row').allTextContents();
console.log(labels, titles.map((t) => t.slice(0, 30)));
await shot('recent-searches');
await page.locator('.noir-search-palette-row').first().hover();
await page.getByRole('button', { name: 'Remove from recent searches' }).first().click();
await page.waitForTimeout(400);
console.log('after remove:', (await page.locator('.noir-search-palette-row').allTextContents()).map((t) => t.slice(0, 30)));
await shot('recent-removed');
await browser.close();
