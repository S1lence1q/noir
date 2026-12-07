import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldText, sameName, coverage, rowCoverage, wordMatch } from '../src/app/utils/api/searchMatch.ts';

test('folds Danish letters and accents', () => {
  assert.equal(foldText('Brune Øjne'), 'brune ojne');
  assert.equal(foldText('Gucci trøje'), 'gucci troje');
  assert.equal(foldText('Smøgmænd'), 'smogmaend');
  assert.equal(foldText('Blå'), 'bla');
});

test('same artist name tolerates a typo but not a short-word swap', () => {
  assert.ok(sameName('hvil i bass', 'Hvil i bas'));
  assert.ok(sameName('hvil i bas', 'Hvil I Bas'));
  assert.ok(sameName('noah carter', 'Noah Carter'));
  assert.ok(sameName('michael wiliams', 'Michael Williams'));
  assert.ok(sameName('smogmaend', 'Smøgmænd'));
  assert.ok(sameName('esdeekid', 'EsDeeKid'));
  assert.ok(sameName('es dee kid', 'EsDeeKid'));
  assert.ok(!sameName('mas', 'Max'));
  assert.ok(!sameName('mas', 'Mass'));
  assert.ok(!sameName('tri', 'Trim'));
  assert.ok(!sameName('trim', 'Trim Gucci'));
});

test('word matching', () => {
  assert.equal(wordMatch('signaler', 'signaler'), 1);
  assert.ok(wordMatch('signalr', 'signaler') >= 0.8);
  assert.ok(wordMatch('gucc', 'gucci') >= 0.9);
  assert.equal(wordMatch('mas', 'max'), 0);
});

test('row coverage splits artist and song', () => {
  const r = rowCoverage('trim gucci trøje', 'Trim', 'Gucci trøje');
  assert.equal(r.all, 1);
  assert.ok(r.artist > 0 && r.title > 0);
  assert.equal(rowCoverage('noah carter brune ojne', 'Noah Carter', 'Brune Øjne').all, 1);
  assert.equal(rowCoverage('mas signaler', 'Mas', 'Signaler').all, 1);
  assert.ok(rowCoverage('mas signaler', 'MAS', 'Lo-fi beats to study').all < 0.6);
  assert.ok(coverage('hvil i bass', 'Hvil i bas') >= 0.9);
});

const { rankAndSortSearchResults } = await import('./lib/load-ts.mjs').then((m) =>
  m.loadTs(new URL('../src/app/utils/api/searchRanking.ts', import.meta.url).pathname)
);
const row = (artist, title, extra = {}) => ({ id: `${artist}|${title}`, videoId: 'x', thumbnail: '', artist, title, ...extra });
const titles = (list) => list.map((r) => `${r.artist} — ${r.title}`);

test('song query: the named song by the named artist comes first', () => {
  const ranked = rankAndSortSearchResults(
    [
      row('Trim', 'Hanah Montana (Official Video)'),
      row('Gucci Mane', 'Trap House'),
      row('Trim - Topic', 'Gucci trøje'),
      row('Rap Danmark', 'TRIM - GUCCI TRØJE (lyrics)'),
    ],
    'trim gucci troje'
  );
  assert.equal(titles(ranked)[0], 'Trim - Topic — Gucci trøje');
});

test('missing diacritics and typos still find the song', () => {
  const ranked = rankAndSortSearchResults(
    [row('Random Beats', 'Brown Eyes lofi'), row('Noah Carter', 'Brune Øjne'), row('Noah Carter - Topic', 'Hjem')],
    'noah carter brune ojne'
  );
  assert.equal(titles(ranked)[0], 'Noah Carter — Brune Øjne');
  const typo = rankAndSortSearchResults(
    [row('Mass Effect', 'Signal theme'), row('Mas - Topic', 'Ik Tænk'), row('Mas - Topic', 'Signaler')],
    'mas signalr'
  );
  assert.equal(titles(typo)[0], 'Mas - Topic — Signaler');
});

test('words inside other words are not penalised', () => {
  const ranked = rankAndSortSearchResults(
    [row('Oliver Tree', 'Life Goes On'), row('Oliver Tree - Topic', 'Alive'), row('Someone', 'Oliver Tree (live at Coachella)')],
    'oliver tree'
  );
  assert.deepEqual(titles(ranked).slice(0, 2).sort(), ['Oliver Tree - Topic — Alive', 'Oliver Tree — Life Goes On'].sort());
  assert.equal(titles(ranked).at(-1), 'Someone — Oliver Tree (live at Coachella)');
});

test('asking for a version keeps it', () => {
  const ranked = rankAndSortSearchResults(
    [row('Kundo - Topic', '24'), row('Kundo', '24 (Live)')],
    'kundo 24 live'
  );
  assert.equal(titles(ranked)[0], 'Kundo — 24 (Live)');
});

const { shouldShowArtistCard } = await import('./lib/load-ts.mjs').then((m) =>
  m.loadTs(new URL('../src/app/utils/api/artistHelpers.ts', import.meta.url).pathname)
);
test('artist card blocklist uses whole words', () => {
  assert.ok(shouldShowArtistCard('oliver tree'));
  assert.ok(shouldShowArtistCard('songhoy blues'));
  assert.ok(!shouldShowArtistCard('kundo live'));
  assert.ok(!shouldShowArtistCard('drake ft. future'));
});
