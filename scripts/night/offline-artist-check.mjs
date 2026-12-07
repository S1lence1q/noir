// Open an artist (warms the cache), reload, cut Deezer, open it again: Discography must not vanish.
import { openWorld } from './world-app.mjs';
const { page, browser, context } = await openWorld({ library: true, outDir: process.env.SHOTS || '/tmp' });
const openMas = async () => {
  await page.keyboard.press('/');
  await page.keyboard.type('mas');
  await page.waitForTimeout(1500);
  await page.keyboard.press('Enter');
};
await openMas();
await page.waitForTimeout(3000);
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await context.route(/\/deezer\//, (r) => r.abort());
await openMas();
for (const t of [800, 2000, 4000, 6000]) {
  await page.waitForTimeout(t === 800 ? 800 : t - [800, 2000, 4000, 6000][[800, 2000, 4000, 6000].indexOf(t) - 1]);
  console.log(`${t}ms discography:`, await page.getByText('Discography', { exact: true }).count(), 'latest:', await page.getByText('Latest release', { exact: true }).count());
}
await browser.close();
