// Your sound with a year of plays (Spotify-style import of fake history): the Your year calendar.
import { openWorld } from './world-app.mjs';
const { page, browser, shot } = await openWorld({ library: true, outDir: process.env.SHOTS || '/tmp' });
// A year of listening: weekday evenings heavier, a summer gap, one huge day.
await page.evaluate(async () => {
  const m = await import('/src/app/services/listening/eventsStore.ts');
  const events = [];
  const now = Date.now();
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let d = 1; d < 365; d++) {
    const t = new Date(now - d * 86400000);
    if (t.getMonth() === 6 && t.getDate() < 20) continue; // July holiday
    if (rnd() < 0.25) continue;
    const n = Math.floor(rnd() * (t.getDay() === 5 || t.getDay() === 6 ? 25 : 10)) + (d === 40 ? 60 : 0);
    for (let k = 0; k < n; k++) events.push({ id: `y${d}-${k}`, songKey: `y${k % 7}`, title: `Song ${k % 7}`, artist: 'Mas', startedAt: t.getTime() - k * 200000, listenedMs: 180000, outcome: 'completed', source: 'queue' });
  }
  await m.mergeListeningEvents(events);
});
await page.getByRole('button', { name: 'Library' }).first().click();
await page.waitForTimeout(600);
await page.getByText('Your sound').first().click();
await page.waitForTimeout(2000);
const sec = page.getByRole('heading', { name: 'Your year' });
await sec.scrollIntoViewIfNeeded();
await page.mouse.wheel(0, 300);
await page.waitForTimeout(800);
await shot('your-year');
const box = await page.locator('.noir-year-canvas').boundingBox();
await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.5);
await page.waitForTimeout(300);
console.log('hover line:', await page.locator('.noir-year-detail').textContent());
await shot('your-year-hover');
if (process.env.REPLAY) {
  const cta = page.locator('.noir-stats-replay-cta');
  await cta.scrollIntoViewIfNeeded();
  console.log('replay cta:', (await cta.textContent()).replace(/\s+/g, ' '));
  await page.getByRole('button', { name: 'Open Replay' }).click();
  await page.waitForTimeout(1200);
  await shot('replay-year-intro');
  for (let k = 0; k < 4; k++) { await page.getByRole('button', { name: 'Next', exact: true }).click(); await page.waitForTimeout(700); console.log('card:', (await page.locator('.noir-replay').textContent()).replace(/\s+/g, ' ').slice(0, 140)); }
  await shot('replay-year-close');
}
await browser.close();
