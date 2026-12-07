// Mas is credited on Josef's "Kører Rundt": Appears on shows Josef's release; open it.
import { openWorld } from './world-app.mjs';
const { page, browser, shot } = await openWorld({ library: true, outDir: process.env.SHOTS || '/tmp' });
await page.keyboard.press('/');
await page.keyboard.type('mas');
await page.waitForTimeout(1500);
await page.keyboard.press('Enter');
await page.waitForTimeout(3000);
const sec = page.getByText('Appears on', { exact: true });
console.log('appears on:', await sec.count());
if (await sec.count()) {
  await sec.scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 150);
  await page.waitForTimeout(800);
  await shot('appears-on');
  await page.getByText('Kører Rundt', { exact: true }).first().click();
  await page.waitForTimeout(2500);
  console.log('album page:', await page.locator('h1').allTextContents(), await page.locator('.noir-collection-hero-kicker').allTextContents());
  await shot('appears-on-album');
}
await browser.close();
