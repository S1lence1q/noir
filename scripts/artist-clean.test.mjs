import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// deezer.ts in dev mode reads `/deezer/...` through fetch: answer it from a fixture of a merged id.
async function loadDeezer() {
  const out = await build({
    entryPoints: [new URL('../src/app/services/musicGraph/deezer.ts', import.meta.url).pathname],
    bundle: true, format: 'esm', platform: 'node', write: false, logLevel: 'silent',
    define: { 'import.meta.env.DEV': 'true' },
  });
  const dir = mkdtempSync(join(tmpdir(), 'noir-dz-'));
  writeFileSync(join(dir, 'm.mjs'), out.outputFiles[0].text);
  return import(pathToFileURL(join(dir, 'm.mjs')).href);
}

// Michael Williams 603678 (shape as measured 2026-12-07): the Danish rapper's Jack EP and singles
// (Rap, WM Denmark) next to a singer-songwriter's albums (Pop, other labels).
const own = [
  { id: 1, title: 'Jack', release_date: '2024-05-01', record_type: 'ep', genre_id: 116 },
  { id: 2, title: 'Weezy', release_date: '2023-10-01', record_type: 'single', genre_id: 116 },
];
const namesake = [
  { id: 10, title: 'Barefootloose', release_date: '2025-02-01', record_type: 'album', genre_id: 132 },
  { id: 11, title: 'It Can Start With Me', release_date: '2024-11-01', record_type: 'single', genre_id: 132 },
  { id: 12, title: 'Right Here Waiting', release_date: '2022-01-01', record_type: 'single', genre_id: 132 },
  { id: 13, title: 'Quiet', release_date: '2021-01-01', record_type: 'album', genre_id: 132 },
  { id: 14, title: 'Morning', release_date: '2020-01-01', record_type: 'album', genre_id: 132 },
  { id: 15, title: 'Evening', release_date: '2019-01-01', record_type: 'album', genre_id: 132 },
  { id: 16, title: 'Night', release_date: '2018-01-01', record_type: 'album', genre_id: 132 },
  { id: 17, title: 'Dawn', release_date: '2017-01-01', record_type: 'album', genre_id: 132 },
];
const labels = { 1: 'WM Denmark', 2: 'WM Denmark', 10: 'Indie A', 11: 'Indie B', 12: 'Indie C', 13: 'Indie D', 14: 'x', 15: 'y' };
const top = [
  { id: 101, title: 'Security', artist: { id: 603678, name: 'Michael Williams' }, album: { id: 1 } },
  { id: 102, title: 'Weezy', artist: { id: 603678, name: 'Michael Williams' }, album: { id: 2 } },
  { id: 103, title: 'Right Here Waiting', artist: { id: 603678, name: 'Michael Williams' }, album: { id: 12 } },
  { id: 104, title: 'Jack', artist: { id: 603678, name: 'Michael Williams' }, album: { id: 1 } },
  { id: 105, title: 'Feature', artist: { id: 9, name: 'Someone' }, album: { id: 900 } },
];

globalThis.window = globalThis;
globalThis.fetch = async (url) => {
  const path = String(url).replace(/^\/deezer/, '');
  let body = {};
  if (path.startsWith('/artist/603678/albums')) body = { data: [...namesake.slice(0, 2), ...own, ...namesake.slice(2)] };
  else if (path.startsWith('/artist/603678/top')) body = { data: top };
  else if (path === '/artist/603678') body = { id: 603678, name: 'Michael Williams' };
  else if (path.startsWith('/album/')) body = { label: labels[Number(path.split('/')[2])] ?? '' };
  return { ok: true, json: async () => body };
};

test('a merged Deezer id: no namesake song in Popular, features stay', async () => {
  const dz = await loadDeezer();
  const tracks = await dz.getDeezerArtistTopTracks('Michael Williams', 10, 603678);
  const titles = tracks.map((t) => t.title);
  assert.ok(!titles.includes('Right Here Waiting'), titles.join(', '));
  assert.deepEqual(titles, ['Security', 'Weezy', 'Jack', 'Feature']);
  const albums = await dz.getDeezerArtistAlbums('Michael Williams', 603678, 10);
  assert.deepEqual(albums.map((a) => a.title), ['Jack', 'Weezy']);
});

test('worked with: credited artists on the artist\'s own songs', async () => {
  const { collaboratorsFromTracks } = await import('../src/app/utils/collaborators.ts');
  const t = (title, artist, credits) => ({ id: title, title, artist, credits, thumbnail: '', videoId: '' });
  const list = collaboratorsFromTracks('Mas', [
    t('Signaler', 'Mas'),
    t('Hver Eneste Gang', 'Thor Farlov', ['Thor Farlov', 'KESI', 'Mas']),
    t('Drømmer', 'Mas', ['Mas', 'Thor Farlov']),
    t('Other', 'Someone', ['Someone', 'Else']),
  ]);
  assert.deepEqual(list.map((c) => [c.name, c.songs.length]), [['Thor Farlov', 2], ['KESI', 1]]);
  const duo = collaboratorsFromTracks('Kim Larsen & Kjukken', [t('Song', 'Kim Larsen & Kjukken', ['Kim Larsen & Kjukken', 'Kim Larsen', 'Gnags'])]);
  assert.deepEqual(duo.map((c) => c.name), ['Gnags']);
});
