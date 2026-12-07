// Spotify import end to end on a fresh device: build a zip like Spotify's, pick it in Settings,
// then look at Library, Home and play an imported liked song (resolves on the fake YouTube).
import { deflateRawSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { openWorld } from './world-app.mjs';

const out = process.env.SHOTS || '/tmp';
const now = Date.now();
const day = 86_400_000;
const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
const songs = [['Mas', 'Signaler'], ['Mas', 'Ik Tænk'], ['Kundo', '24'], ['Gilli', 'Lighter'], ['Noah Carter', 'Brune Øjne'], ['Trim', 'Gucci trøje']];
const files = {
  'Spotify Account Data/YourLibrary.json': { tracks: songs.map(([artist, track], i) => ({ artist, track, album: track, uri: `spotify:track:t${i}` })), artists: [{ name: 'Mas' }, { name: 'Kundo' }], albums: [{ artist: 'Mas', album: 'Mas LP' }, { artist: 'Kundo', album: 'Kundo LP (Deluxe Edition)' }, { artist: 'Nobody', album: 'Nothing' }] },
  'Spotify Account Data/Playlist1.json': { playlists: [{ name: 'Natkørsel', items: songs.slice(0, 4).map(([artistName, trackName], i) => ({ track: { trackName, artistName, albumName: trackName, trackUri: `spotify:track:t${i}` }, addedDate: '2026-11-0' + (i + 1) })) }] },
  'Spotify Extended Streaming History/Streaming_History_Audio_2026_0.json': Array.from({ length: 240 }, (_, i) => {
    const [a, t] = songs[(i * 7) % songs.length];
    return { ts: iso(now - (i % 40) * day - (i % 9) * 3600_000), ms_played: i % 5 === 0 ? 15000 : 190000, master_metadata_track_name: t, master_metadata_album_artist_name: a, spotify_track_uri: `spotify:track:t${songs.findIndex((s) => s[1] === t)}`, skipped: i % 5 === 0 };
  }),
};
function zip(entries) {
  const locals = []; const centrals = []; let offset = 0;
  for (const [name, json] of entries) {
    const raw = Buffer.from(JSON.stringify(json)); const data = deflateRawSync(raw); const n = Buffer.from(name);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(raw.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    locals.push(l, n, data); centrals.push(c, n); offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals); const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, e]);
}
const zipPath = `${out}/my_spotify_data.zip`;
writeFileSync(zipPath, zip(Object.entries(files)));

const { page, browser, shot, log } = await openWorld({ library: false, outDir: out });
await page.evaluate(() => window.dispatchEvent(new CustomEvent('noir-open-settings')));
await page.getByRole('button', { name: /settings/i }).first().click().catch(() => {});
await page.waitForTimeout(800);
const btn = page.getByRole('button', { name: 'Import from Spotify' });
await btn.scrollIntoViewIfNeeded();
await shot('settings-spotify');
await page.locator('input[type=file][multiple]').setInputFiles(zipPath);
const toast = await page.waitForSelector('text=/Imported|No Spotify/', { timeout: 5000 }).then((h) => h.textContent());
console.log('toast:', toast);
await shot('after-import');
await page.waitForTimeout(2500);
console.log('saved albums:', await page.evaluate(() => JSON.parse(localStorage.getItem('noir_saved_albums') || '[]').map((a) => `${a.title} (${a.tracks.length})`)));
console.log('queue left:', await page.evaluate(() => localStorage.getItem('noir_spotify_album_queue')));
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
await page.getByRole('button', { name: 'Home' }).first().click();
await page.waitForTimeout(2000);
await shot('home-after-import');
await page.getByRole('button', { name: /^Favorites/ }).first().click();
await page.waitForTimeout(1500);
await shot('favorites');
await page.getByText('Ik Tænk').first().dblclick();
await page.waitForTimeout(2500);
console.log('playing:', await page.evaluate(() => document.querySelector('[class*=compact], footer')?.textContent?.slice(0, 120)));
await shot('playing');
await page.getByRole('button', { name: 'Library' }).first().click();
await page.waitForTimeout(800);
await page.getByRole('tab', { name: /Your sound/ }).click().catch(() => page.getByText('Your sound').first().click());
await page.waitForTimeout(2000);
await shot('your-sound');
console.log('errors:', (log || []).filter((l) => /error|Maximum/i.test(l)).slice(0, 5));
await browser.close();
