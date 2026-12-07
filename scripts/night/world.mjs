// A small fake music world (Danish rap and a few global acts) for checking NOIR headless:
// Piped search, Deezer, Apple charts and artwork are answered from here, and `backup()` is a
// library export (favorites, playlists, follows, three weeks of listening) to import first.
import zlib from 'node:zlib';

const A = (id, name, songs, extra = {}) => ({ id, name, songs, fans: extra.fans ?? 20000, genre: extra.genre ?? 116, ...extra });
export const ARTISTS = [
  A(327806, 'Mas', ['Signaler', 'Ik Tænk', 'Bare Vent', 'JORDEN KALDER', 'Drømmer', 'Fat Det']),
  A(1344394, 'Josef', ['Kører Rundt', 'Ved Ikk', 'Sommer', 'Ude Nu']),
  A(5432, 'Thor Farlov', ['Hej', 'Hver Eneste Gang', 'Sorte Briller', 'Lige Nu', 'Fremad'], { fans: 90000 }),
  A(4103838, 'Kundo', ['24', 'Kys Mig', 'Natten', 'Ikke Mere'], { fans: 60000 }),
  A(9910, 'KESI', ['Følelsen', 'Mama', 'Uden Dig', 'Ubeskrevet'], { fans: 300000 }),
  A(70261752, 'Smøgmænd', ['Kommer Hjem', 'Fløjl', 'Ingen Grund']),
  A(297176, 'Trim', ['Gucci trøje', 'Hanah Montana', 'Ventetid']),
  A(13, 'Gilli', ['Tidligere', 'Lighter', 'Habibi', 'Sig Navnet'], { fans: 400000 }),
  A(27, 'Drake', ['Passionfruit', 'One Dance', 'Hotline Bling', 'God\'s Plan', 'Nice For What'], { fans: 30000000, genre: 116 }),
  A(4495513, 'Billie Eilish', ['Birds of a Feather', 'Lunch', 'Wildflower', 'Bad Guy'], { fans: 20000000, genre: 132 }),
  A(75798, 'Noah Carter', ['Brune Øjne', 'Hjem', 'Igen']),
  A(55, 'Medina', ['Kun For Mig', 'Vi To', 'Jalousi'], { fans: 500000, genre: 132 }),
];
const byId = new Map(ARTISTS.map((a) => [a.id, a]));
const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, ' ').trim();
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const vid = (artist, title) => (hash(`${artist}|${title}`).toString(36) + 'abcdefghijk').slice(0, 11);
const songId = (a, i) => a.id * 100 + i;
const albumId = (a, i) => a.id * 10 + i;
const cover = (key) => `https://cdn-images.dzcdn.net/images/cover/${hash(key).toString(16)}/1000x1000-000000-80-0-0.jpg`;
const portrait = (a) => `https://cdn-images.dzcdn.net/images/artist/${hash('p' + a.name).toString(16)}/1000x1000-000000-80-0-0.jpg`;
// Releases: every two songs a single, the last three an album.
const albumOf = (a, i) => (i < a.songs.length - 3 ? Math.floor(i / 2) : 9);
const albumsFor = (a) => {
  const ids = [...new Set(a.songs.map((_, i) => albumOf(a, i)))];
  return ids.map((n, k) => ({
    id: albumId(a, n), title: n === 9 ? `${a.name} LP` : a.songs[n * 2], record_type: n === 9 ? 'album' : 'single',
    release_date: `${2025 - k}-0${1 + (k % 8)}-15`, genre_id: a.genre, cover_xl: cover(`${a.name}${n}`),
  }));
};
const credit = (a, i) => (a.name === 'Mas' && i === 1 ? [{ id: 5432, name: 'Thor Farlov' }] : a.name === 'Josef' && i === 0 ? [{ id: 327806, name: 'Mas' }] : []);
const dzTrack = (a, i) => ({
  id: songId(a, i), title: a.songs[i], duration: 150 + (i * 37) % 90, rank: 900000 - i * 1000,
  artist: { id: a.id, name: a.name }, contributors: [{ id: a.id, name: a.name }, ...credit(a, i)],
  album: { id: albumId(a, albumOf(a, i)), title: a.songs[albumOf(a, i) * 2] || `${a.name} LP`, cover_xl: cover(`${a.name}${albumOf(a, i)}`) },
});
const allSongs = ARTISTS.flatMap((a) => a.songs.map((t, i) => ({ a, i, t })));

export function pipedSearch(q) {
  const words = fold(q).split(' ').filter((w) => w.length > 1 && !['official', 'audio'].includes(w));
  const scored = allSongs
    .map(({ a, i, t }) => ({ a, i, t, s: words.filter((w) => fold(`${a.name} ${t}`).split(' ').some((x) => x.startsWith(w) || w.startsWith(x))).length }))
    .filter((x) => x.s > 0)
    .sort((x, y) => y.s - x.s || x.i - y.i)
    .slice(0, 10);
  return scored.map(({ a, t }, k) => ({
    url: `/watch?v=${vid(a.name, t)}`, type: 'stream', title: k % 4 === 3 ? `${a.name} - ${t} (Official Video)` : t,
    uploaderName: k % 4 === 3 ? a.name : `${a.name} - Topic`, uploaderUrl: `/channel/UC${hash(a.name).toString(16)}`, duration: 160 + k * 7,
  }));
}

export function deezer(path) {
  const [p, qs] = path.split('?');
  const q = new URLSearchParams(qs || '').get('q') || '';
  let m;
  if (p === '/search/artist') return { data: ARTISTS.filter((a) => fold(a.name) === fold(q) || fold(a.name).startsWith(fold(q))).map((a) => ({ id: a.id, name: a.name, nb_fan: a.fans, picture_xl: portrait(a) })) };
  if (p === '/search/album') return { data: ARTISTS.flatMap((a) => albumsFor(a).map((al) => ({ ...al, artist: { name: a.name } }))).filter((al) => fold(`${al.artist.name} ${al.title}`).includes(fold(q).split(' ')[0])).slice(0, 8) };
  if (p === '/search' || p === '/search/track') {
    const w = fold(q).split(' ');
    return { data: allSongs.filter(({ a, t }) => w.every((x) => fold(`${a.name} ${t}`).includes(x))).map(({ a, i }) => dzTrack(a, i)) };
  }
  if ((m = p.match(/^\/artist\/(\d+)$/))) { const a = byId.get(+m[1]); return a ? { id: a.id, name: a.name, nb_fan: a.fans, picture_xl: portrait(a) } : {}; }
  if ((m = p.match(/^\/artist\/(\d+)\/top$/))) {
    // Like Deezer: the artist's own songs, then songs by others that credit them (features).
    const a = byId.get(+m[1]);
    const features = allSongs.map(({ a: o, i }) => dzTrack(o, i)).filter((t) => t.artist.id !== +m[1] && t.contributors.some((c) => c.id === +m[1]));
    return { data: a ? [...a.songs.map((_, i) => dzTrack(a, i)), ...features] : [] };
  }
  if ((m = p.match(/^\/artist\/(\d+)\/albums$/))) { const a = byId.get(+m[1]); return { data: a ? albumsFor(a) : [] }; }
  if ((m = p.match(/^\/artist\/(\d+)\/related$/))) { const a = byId.get(+m[1]); return { data: a && a.fans > 50000 ? ARTISTS.filter((x) => x.id !== a.id && x.genre === a.genre).slice(0, 6).map((x) => ({ id: x.id, name: x.name, nb_fan: x.fans, picture_xl: portrait(x) })) : [] }; }
  if ((m = p.match(/^\/artist\/(\d+)\/radio$/))) return { data: allSongs.slice(0, 25).map(({ a, i }) => dzTrack(a, i)) };
  if ((m = p.match(/^\/album\/(\d+)$/))) {
    const id = +m[1];
    for (const a of ARTISTS) for (const al of albumsFor(a)) if (al.id === id) return { ...al, label: 'Fake Records', artist: { id: a.id, name: a.name }, tracks: { data: a.songs.map((_, i) => dzTrack(a, i)).filter((t) => t.album.id === id) } };
    return {};
  }
  if ((m = p.match(/^\/album\/(\d+)\/tracks$/))) { const id = +m[1]; return { data: allSongs.map(({ a, i }) => dzTrack(a, i)).filter((t) => t.album.id === id) }; }
  if ((m = p.match(/^\/track\/(\d+)$/))) { const t = allSongs.map(({ a, i }) => dzTrack(a, i)).find((x) => x.id === +m[1]); return t || {}; }
  if (p.startsWith('/chart')) return { data: allSongs.slice(0, 20).map(({ a, i }) => dzTrack(a, i)) };
  return { data: [] };
}

export function appleChart(storefront) {
  const songs = [...allSongs].sort((x, y) => hash(storefront + x.t) - hash(storefront + y.t)).slice(0, 20);
  return {
    feed: {
      country: storefront, updated: new Date().toISOString(), title: 'Top Songs',
      results: songs.map(({ a, t }) => ({ id: String(hash(t)), name: t, artistName: a.name, artworkUrl100: cover(`${a.name}${t}`).replace('1000x1000', '100x100'), genres: [{ name: 'Hip-Hop/Rap' }], url: 'https://music.apple.com/x' })),
    },
  };
}

// Artwork: an 8×8 PNG in a colour from the URL, so covers differ like real ones.
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
export function artPng(url) {
  const h = hash(url);
  const hue = h % 360, s = 0.35 + ((h >> 9) % 40) / 100, l = 0.25 + ((h >> 17) % 35) / 100;
  const f = (n) => { const k = (n + hue / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  const [r, g, b] = [f(0), f(8), f(4)];
  const W = 8;
  const raw = Buffer.alloc((W * 3 + 1) * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const o = y * (W * 3 + 1) + 1 + x * 3; const d = (x + y) % 5 === 0 ? 18 : 0; raw[o] = Math.min(255, r + d); raw[o + 1] = Math.min(255, g + d); raw[o + 2] = Math.min(255, b + d); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(W, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const sr = (a, t) => ({ id: vid(a.name, t), videoId: vid(a.name, t), title: t, artist: a.name, thumbnail: cover(`${a.name}${t}`), duration: 180 });
export function backup(now = Date.now()) {
  const fav = allSongs.filter((_, k) => k % 2 === 0).slice(0, 18).map(({ a, t }, k) => ({ ...sr(a, t), favoritedAt: now - k * 86400000 }));
  const pl = (name, picks, id) => ({ id, name, color: 'ember', tracks: picks.map(({ a, t }, k) => ({ ...sr(a, t), addedAt: now - k * 3600000 })) });
  const events = [];
  let k = 0;
  for (let day = 21; day >= 0; day--) {
    const n = 6 + (hash('d' + day) % 14);
    for (let j = 0; j < n; j++) {
      const s = allSongs[(hash(`${day}-${j}`) % 18)];
      const startedAt = now - day * 86400000 - (hash(`h${day}${j}`) % 12) * 3600000 - 3600000;
      const skipped = hash(`s${day}${j}`) % 6 === 0;
      events.push({ id: `e${k++}`, songKey: `${fold(s.a.name)}::${fold(s.t)}`, title: s.t, artist: s.a.name, startedAt, listenedMs: skipped ? 12000 : 170000, durationMs: 180000, outcome: skipped ? 'skipped' : 'completed', source: 'search', thumbnail: cover(`${s.a.name}${s.t}`), videoId: vid(s.a.name, s.t) });
    }
  }
  return {
    app: 'noir', version: 1, exportedAt: new Date(now).toISOString(),
    favorites: fav,
    playlists: [pl('Night drive', allSongs.slice(3, 14), 'pl_night'), pl('Gym', allSongs.slice(14, 22), 'pl_gym')],
    albums: [],
    artists: [{ name: 'Mas', image: portrait(ARTISTS[0]), savedAt: now - 5 * 86400000 }, { name: 'Kundo', image: portrait(ARTISTS[3]), savedAt: now - 9 * 86400000 }],
    events,
    settings: {},
  };
}
