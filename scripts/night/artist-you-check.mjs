// Artist page with three weeks of library plays: the "You and X" strip at the bottom.
import { openWorld } from './world-app.mjs';
const { page, browser, shot } = await openWorld({ library: true, outDir: process.env.SHOTS || '/tmp' });
await page.keyboard.press('/');
await page.keyboard.type(process.env.ARTIST || 'mas');
await page.waitForTimeout(1500);
await page.keyboard.press('Enter');
await page.waitForTimeout(3000);
const sec = page.getByText(/^You and /);
console.log('section:', await sec.count());
if (await sec.count()) {
  await sec.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 200);
  await page.waitForTimeout(900);
}
await shot('artist-you');
await browser.close();
