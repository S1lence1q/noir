import type { SearchResult } from '../types';
import type { ListeningEvent, ListeningOutcome } from './listening/eventsStore';
import type { SavedArtist } from '../utils/libraryStore';
import type { UserPlaylist } from '../utils/playlistStore';

/**
 * Spotify's own "Download your data" export, read entirely in the browser: no server, no keys.
 * Accepts the zip as it arrives by mail, or the JSON files from inside it:
 *   YourLibrary.json            liked songs (→ Favorites) and followed artists
 *   Playlist1.json …            playlists with their songs
 *   StreamingHistory_music_*.json      last year of plays (account data)
 *   Streaming_History_Audio_*.json     full history (extended streaming history)
 * Songs come in as title + artist with no stream; NOIR finds them on YouTube the first time they
 * play, the same way chart songs do.
 */

export type SpotifyImport = {
  favorites: SearchResult[];
  playlists: UserPlaylist[];
  artists: SavedArtist[];
  /** Saved albums by name only: looked up on Deezer after the import (`importCovers.ts`). */
  albums: Array<{ artist: string; title: string }>;
  events: ListeningEvent[];
  /** Plays that were too short to count, too old to keep, or podcasts. */
  skipped: number;
};

export type SpotifyFile = { name: string; text: string };

/** Spotify counts a stream at 30 s; shorter plays are kept as skips so stats see the skip. */
const COUNTED_MS = 30_000;
/** Shorter than this is a flick past, not a listen: left out so history stays readable. */
const NOISE_MS = 5_000;
/** NOIR keeps two years of plays (eventsStore retention); older plays would be pruned at once. */
const RETENTION_MS = 2 * 365 * 24 * 60 * 60 * 1000;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

function spotifyTrackId(uri: string): string {
  const m = uri.match(/^spotify:track:([A-Za-z0-9]+)$/) || uri.match(/open\.spotify\.com\/track\/([A-Za-z0-9]+)/);
  return m ? m[1] : '';
}

/** Small stable hash so a re-import of the same file maps to the same ids (and merges to nothing). */
function hash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

const songKeyFor = (title: string, artist: string, uri: string) => {
  const id = spotifyTrackId(uri);
  return id ? `spotify:${id}` : `spotify:${hash(`${artist.toLowerCase()}::${title.toLowerCase()}`)}`;
};

function track(title: string, artist: string, uri: string, at?: number): SearchResult {
  return {
    id: songKeyFor(title, artist, uri),
    title,
    artist,
    thumbnail: '',
    videoId: '',
    ...(at ? { favoritedAt: at, addedAt: at } : {}),
  };
}

/** "2024-01-31 22:14" (account data, UTC) or ISO "2024-01-31T22:14:03Z" (extended). */
function parseTime(value: string): number {
  if (!value) return NaN;
  const iso = /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(value) ? `${value.replace(' ', 'T')}:00Z` : value;
  return Date.parse(iso);
}

function outcomeFor(ms: number, skipped: unknown): ListeningOutcome {
  if (skipped === true || ms < COUNTED_MS) return 'skipped';
  return 'completed';
}

function readLibrary(data: Record<string, unknown>, out: SpotifyImport, now: number) {
  const tracks = Array.isArray(data.tracks) ? data.tracks : [];
  // YourLibrary lists liked songs oldest first; give them ascending times ending now so
  // "Recently added" keeps Spotify's order (newest liked on top).
  tracks.forEach((t, i) => {
    if (!isRecord(t)) return;
    const title = str(t.track);
    const artist = str(t.artist);
    if (!title || !artist) return;
    out.favorites.push(track(title, artist, str(t.uri), now - (tracks.length - i) * 1000));
  });
  for (const a of Array.isArray(data.albums) ? data.albums : []) {
    if (!isRecord(a)) continue;
    const title = str(a.album);
    const artist = str(a.artist);
    if (title && artist) out.albums.push({ artist, title });
  }
  const artists = Array.isArray(data.artists) ? data.artists : [];
  for (const a of artists) {
    const name = isRecord(a) ? str(a.name) : '';
    if (name) out.artists.push({ name, savedAt: now });
  }
}

function readPlaylists(data: Record<string, unknown>, out: SpotifyImport) {
  const lists = Array.isArray(data.playlists) ? data.playlists : [];
  for (const p of lists) {
    if (!isRecord(p)) continue;
    const name = str(p.name);
    if (!name) continue;
    const tracks: SearchResult[] = [];
    for (const item of Array.isArray(p.items) ? p.items : []) {
      if (!isRecord(item) || !isRecord(item.track)) continue; // episodes, local files
      const t = item.track;
      const title = str(t.trackName);
      const artist = str(t.artistName);
      if (!title || !artist) continue;
      const at = Date.parse(str(item.addedDate));
      tracks.push(track(title, artist, str(t.trackUri), Number.isFinite(at) ? at : undefined));
    }
    if (tracks.length === 0) continue;
    out.playlists.push({ id: `spotify-${hash(name)}`, name, color: 'neutral', tracks });
  }
}

function readHistory(rows: unknown[], out: SpotifyImport, now: number) {
  for (const row of rows) {
    if (!isRecord(row)) continue;
    // Account data: endTime / artistName / trackName / msPlayed.
    // Extended: ts / master_metadata_* / ms_played / spotify_track_uri / skipped.
    const extended = 'ts' in row;
    const title = str(extended ? row.master_metadata_track_name : row.trackName);
    const artist = str(extended ? row.master_metadata_album_artist_name : row.artistName);
    const ms = Number(extended ? row.ms_played : row.msPlayed) || 0;
    const end = parseTime(str(extended ? row.ts : row.endTime));
    if (!title || !artist || !Number.isFinite(end)) {
      out.skipped++; // podcasts and audiobooks have no track name
      continue;
    }
    const startedAt = end - ms;
    if (ms < NOISE_MS || now - startedAt > RETENTION_MS) {
      out.skipped++;
      continue;
    }
    const songKey = songKeyFor(title, artist, str(row.spotify_track_uri));
    out.events.push({
      id: `spotify-${startedAt}-${hash(songKey)}`,
      songKey,
      title,
      artist,
      startedAt,
      listenedMs: ms,
      outcome: outcomeFor(ms, row.skipped),
      source: 'queue',
    });
  }
}

/** Reads every file it recognises; throws when none of them is a Spotify export. */
export function parseSpotifyExport(files: SpotifyFile[], now = Date.now()): SpotifyImport {
  const out: SpotifyImport = { favorites: [], playlists: [], artists: [], albums: [], events: [], skipped: 0 };
  let recognised = 0;
  for (const file of files) {
    const base = file.name.split('/').pop() || file.name;
    if (!/\.json$/i.test(base)) continue;
    let data: unknown;
    try {
      data = JSON.parse(file.text);
    } catch {
      continue;
    }
    if (/^YourLibrary\.json$/i.test(base) && isRecord(data)) {
      readLibrary(data, out, now);
      recognised++;
    } else if (/^Playlist\d*\.json$/i.test(base) && isRecord(data)) {
      readPlaylists(data, out);
      recognised++;
    } else if (/^(StreamingHistory|Streaming_History_Audio)/i.test(base) && Array.isArray(data)) {
      readHistory(data, out, now);
      recognised++;
    }
  }
  if (recognised === 0) throw new Error('Not a Spotify data export');

  // The same song can appear twice in Liked Songs (re-likes); history files can overlap.
  out.favorites = out.favorites.filter((t, i, all) => all.findIndex((o) => o.id === t.id) === i);
  const seen = new Set<string>();
  out.events = out.events.filter((e) => (seen.has(e.id) ? false : (seen.add(e.id), true)));
  return out;
}

/* ── Zip ──────────────────────────────────────────────────────────────────────────────────────
 * Spotify mails a .zip. Browsers inflate raw deflate natively (DecompressionStream), so reading
 * the central directory is all that is needed; no library. */

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** JSON files inside a zip (any folder depth). Other entries are ignored. */
export async function readZipJsonFiles(buffer: ArrayBuffer): Promise<SpotifyFile[]> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  // End of central directory: signature 0x06054b50, searched from the end (comment ≤ 64 KB).
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a zip file');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const files: SpotifyFile[] = [];
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const compressedSize = view.getUint32(p + 20, true);
    const nameLength = view.getUint16(p + 28, true);
    const extraLength = view.getUint16(p + 30, true);
    const commentLength = view.getUint16(p + 32, true);
    const localOffset = view.getUint32(p + 42, true);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLength));
    p += 46 + nameLength + extraLength + commentLength;
    if (!/\.json$/i.test(name) || name.includes('__MACOSX')) continue;
    const localName = view.getUint16(localOffset + 26, true);
    const localExtra = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localName + localExtra;
    const raw = bytes.subarray(start, start + compressedSize);
    if (method !== 0 && method !== 8) continue;
    const content = method === 0 ? raw : await inflateRaw(raw);
    files.push({ name, text: decoder.decode(content) });
  }
  return files;
}

/** Files picked in the browser → the text of every JSON in them (zips opened). */
export async function readSpotifyFiles(picked: File[]): Promise<SpotifyFile[]> {
  const out: SpotifyFile[] = [];
  for (const file of picked) {
    if (/\.zip$/i.test(file.name)) out.push(...(await readZipJsonFiles(await file.arrayBuffer())));
    else out.push({ name: file.name, text: await file.text() });
  }
  return out;
}
