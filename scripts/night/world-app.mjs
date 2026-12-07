// openWorld(): the dev app with the fake world (world.mjs) behind every outside service, and the
// library backup imported. Shots: page.screenshot. Usage in a script:
//   const { page, browser, shot } = await openWorld({ library: true });
import { openApp } from './mock-app.mjs';
import { pipedSearch, deezer, appleChart, artPng, backup } from './world.mjs';

export async function openWorld({ library = true, width = 1440, height = 900, outDir = process.env.SHOTS || '/tmp', storage = {} } = {}) {
  const fixtures = {
    pipedFallback: (q) => pipedSearch(q),
    deezer: (path) => deezer(path),
    apple: () => [],
    deezerDelayMs: Number(process.env.DZ_DELAY || 0),
    pipedDelayMs: Number(process.env.PIPED_DELAY || 0),
  };
  const app = await openApp(fixtures, { storage: { noir_onboarded: '1', ...storage }, width, height });
  const { context, page } = app;
  await context.route(/\/api-apple\//, (route) => {
    const m = route.request().url().match(/\/api\/v2\/(\w\w)\//);
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(appleChart((m?.[1] || 'dk').toLowerCase())) });
  });
  await context.route(/^https:\/\/[^/]*(dzcdn\.net|mzstatic|ytimg|scdn|lastfm|weserv)/, (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: artPng(route.request().url()) })
  );
  if (library) {
    await page.waitForTimeout(1500);
    const counts = await page.evaluate(async (text) => {
      const m = await import('/src/app/services/libraryBackup.ts');
      return m.importLibraryBackup(m.parseLibraryBackup(text));
    }, JSON.stringify(backup()));
    app.imported = counts;
    await page.reload({ waitUntil: 'domcontentloaded' });
  }
  await page.waitForTimeout(2500);
  let n = 0;
  app.shot = async (name) => {
    const file = `${outDir}/${String(++n).padStart(2, '0')}-${name}.png`;
    await page.screenshot({ path: file });
    return file;
  };
  return app;
}
