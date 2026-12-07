// One play of one artist must not turn Discover into that artist's page; a real library does.
import { openWorld } from './world-app.mjs';
for (const library of [false, true]) {
  const { page, browser } = await openWorld({ library, outDir: process.env.SHOTS || '/tmp' });
  if (!library) {
    await page.evaluate(async () => {
      const m = await import('/src/app/services/listening/eventsStore.ts');
      await m.mergeListeningEvents([{ id: 'one', songKey: 'x', title: 'One Dance', artist: 'Drake', startedAt: Date.now() - 60000, listenedMs: 180000, outcome: 'completed', source: 'search' }]);
    });
  }
  await page.getByRole('button', { name: 'Discover' }).first().click();
  await page.waitForTimeout(4000);
  const heads = await page.locator('h2, h3').allTextContents();
  console.log(library ? 'library:' : 'one play:', heads.filter(Boolean).slice(0, 12));
  await browser.close();
}
