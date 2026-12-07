import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { parseSpotifyExport, readZipJsonFiles } from '../src/app/services/spotifyImport.ts';

const NOW = Date.parse('2026-12-07T12:00:00Z');

const library = {
  tracks: [
    { artist: 'Mas', album: 'Signaler', track: 'Signaler', uri: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC' },
    { artist: 'Hvil i bas', album: 'X', track: 'Brune Øjne', uri: 'spotify:track:1a2b3c' },
    { artist: 'Mas', album: 'Signaler', track: 'Signaler', uri: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC' },
  ],
  albums: [{ artist: 'Mas', album: 'Signaler', uri: 'spotify:album:x' }],
  artists: [{ name: 'Mas', uri: 'spotify:artist:y' }],
  shows: [],
};
const playlists = {
  playlists: [
    {
      name: 'Nat',
      lastModifiedDate: '2026-01-01',
      items: [
        { track: { trackName: 'Signaler', artistName: 'Mas', albumName: 'Signaler', trackUri: 'spotify:track:4uLU6hMCjMI75M1A2tKUQC' }, episode: null, addedDate: '2026-02-03' },
        { track: null, episode: { episodeName: 'Pod' }, addedDate: '2026-02-04' },
      ],
    },
    { name: 'Empty', items: [] },
  ],
};
const history = [
  { endTime: '2026-11-01 22:14', artistName: 'Mas', trackName: 'Signaler', msPlayed: 180000 },
  { endTime: '2026-11-01 22:15', artistName: 'Mas', trackName: 'Signaler', msPlayed: 12000 },
  { endTime: '2026-11-01 22:16', artistName: 'Mas', trackName: 'Signaler', msPlayed: 1000 },
  { endTime: '2021-01-01 10:00', artistName: 'Old', trackName: 'Gone', msPlayed: 200000 },
];
const extended = [
  { ts: '2026-10-01T08:00:00Z', ms_played: 200000, master_metadata_track_name: 'Brune Øjne', master_metadata_album_artist_name: 'Hvil i bas', spotify_track_uri: 'spotify:track:1a2b3c', skipped: false },
  { ts: '2026-10-01T09:00:00Z', ms_played: 200000, master_metadata_track_name: null, master_metadata_album_artist_name: null, episode_name: 'Pod' },
];

const files = [
  { name: 'Spotify Account Data/YourLibrary.json', text: JSON.stringify(library) },
  { name: 'Spotify Account Data/Playlist1.json', text: JSON.stringify(playlists) },
  { name: 'Spotify Account Data/StreamingHistory_music_0.json', text: JSON.stringify(history) },
  { name: 'Spotify Extended Streaming History/Streaming_History_Audio_2026_0.json', text: JSON.stringify(extended) },
  { name: 'Spotify Account Data/Userdata.json', text: '{"username":"x"}' },
];

test('liked songs, follows, playlists and plays come through', () => {
  const out = parseSpotifyExport(files, NOW);
  assert.deepEqual(out.favorites.map((t) => t.title), ['Signaler', 'Brune Øjne']);
  assert.equal(out.favorites[0].id, 'spotify:4uLU6hMCjMI75M1A2tKUQC');
  assert.equal(out.favorites[0].videoId, '');
  assert.ok(out.favorites[1].favoritedAt > out.favorites[0].favoritedAt, 'newest liked is newest');
  assert.deepEqual(out.artists.map((a) => a.name), ['Mas']);
  assert.deepEqual(out.albums, [{ artist: 'Mas', title: 'Signaler' }]);
  assert.equal(out.playlists.length, 1, 'empty playlist and episodes left out');
  assert.equal(out.playlists[0].tracks.length, 1);
  assert.equal(out.events.length, 3, 'one full play, one skip, one extended play');
  const [full, skip] = out.events;
  assert.equal(full.outcome, 'completed');
  assert.equal(full.startedAt, Date.parse('2026-11-01T22:14:00Z') - 180000);
  assert.equal(skip.outcome, 'skipped');
  assert.equal(out.events[2].songKey, 'spotify:1a2b3c');
  assert.equal(out.skipped, 3, 'flick, too old, podcast');
});

test('a re-import gives the same ids', () => {
  const a = parseSpotifyExport(files, NOW);
  const b = parseSpotifyExport(files, NOW);
  assert.deepEqual(a.events.map((e) => e.id), b.events.map((e) => e.id));
  assert.deepEqual(a.playlists.map((p) => p.id), b.playlists.map((p) => p.id));
});

test('a file that is not Spotify throws', () => {
  assert.throws(() => parseSpotifyExport([{ name: 'noir-library.json', text: '{"app":"noir"}' }], NOW));
});

function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, text, store } of entries) {
    const raw = Buffer.from(text);
    const data = store ? raw : deflateRawSync(raw);
    const nameBuf = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(store ? 0 : 8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(store ? 0 : 8, 10);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  const buf = Buffer.concat([...locals, cd, end]);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length);
}

test('reads the zip Spotify mails (deflated and stored entries)', async () => {
  const buffer = zip([
    { ...files[0] },
    { ...files[2], store: true },
    { name: 'Spotify Account Data/ReadMeFirst.pdf', text: '%PDF' },
  ]);
  const read = await readZipJsonFiles(buffer);
  assert.deepEqual(read.map((f) => f.name), [files[0].name, files[2].name]);
  const out = parseSpotifyExport(read, NOW);
  assert.equal(out.favorites.length, 2);
  assert.equal(out.events.length, 2);
});
