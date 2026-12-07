import type { SearchResult } from '../types';
import { hasRealArtwork } from '../utils/artwork';
import { NOIR_STORAGE_KEYS, readJsonStorage, writeJsonStorage } from '../utils/noirStorage';
import { patchPlaylistTrackArtwork, readPlaylists } from '../utils/playlistStore';
import { FAVORITES_IMPORTED_EVENT, RECENTS_IMPORTED_EVENT } from './libraryBackup';
import { getTrackImage, searchAlbums } from './musicGraph';
import { albumPage } from './discover/discoverFeed';
import { mergeSavedLibrary } from '../utils/libraryStore';
import { foldText, sameName } from '../utils/api/searchMatch';

/**
 * Songs imported from Spotify arrive as title + artist with no cover. Look the covers up in the
 * background (the same Deezer/Last.fm song lookup History uses) and write them into Favorites,
 * recently played and playlists, so Library and Home show real art instead of stand-ins.
 * Recently played and the newest favorites go first; a big library is capped so a few thousand
 * liked songs don't become a few thousand calls (the rest fill in when they play).
 */
const CAP = 240;
const CONCURRENCY = 3;
const FLUSH_EVERY = 8;

const key = (t: { title: string; artist: string }) => `${t.artist.toLowerCase()}::${t.title.toLowerCase()}`;
const needsCover = (t: SearchResult) => t.id.startsWith('spotify:') && !hasRealArtwork(t.thumbnail) && !t.videoId;

let running = false;

export async function fillImportedCovers(): Promise<void> {
  if (running) return;
  running = true;
  try {
    const recents = readJsonStorage<SearchResult[]>(NOIR_STORAGE_KEYS.recentlyPlayed, []);
    const favorites = [...readJsonStorage<SearchResult[]>(NOIR_STORAGE_KEYS.favorites, [])].sort(
      (a, b) => (b.favoritedAt ?? 0) - (a.favoritedAt ?? 0)
    );
    const inPlaylists = readPlaylists().flatMap((p) => p.tracks);
    const todo: SearchResult[] = [];
    const seen = new Set<string>();
    for (const t of [...recents, ...favorites, ...inPlaylists]) {
      if (!needsCover(t) || seen.has(key(t))) continue;
      seen.add(key(t));
      todo.push(t);
      if (todo.length >= CAP) break;
    }
    if (todo.length === 0) return;

    let found = new Map<string, string>();
    const flush = () => {
      if (found.size === 0) return;
      const covers = found;
      found = new Map();
      const patch = (t: SearchResult) => (needsCover(t) && covers.has(key(t)) ? { ...t, thumbnail: covers.get(key(t))! } : t);
      writeJsonStorage(NOIR_STORAGE_KEYS.favorites, readJsonStorage<SearchResult[]>(NOIR_STORAGE_KEYS.favorites, []).map(patch));
      writeJsonStorage(NOIR_STORAGE_KEYS.recentlyPlayed, readJsonStorage<SearchResult[]>(NOIR_STORAGE_KEYS.recentlyPlayed, []).map(patch));
      patchPlaylistTrackArtwork(patch);
      window.dispatchEvent(new CustomEvent(FAVORITES_IMPORTED_EVENT));
      window.dispatchEvent(new CustomEvent(RECENTS_IMPORTED_EVENT));
    };

    let done = 0;
    const worker = async () => {
      for (let t = todo.shift(); t; t = todo.shift()) {
        try {
          const url = await getTrackImage(t.title, t.artist);
          if (url && hasRealArtwork(url)) found.set(key(t), url);
        } catch {
          /* stays a stand-in */
        }
        if (++done % FLUSH_EVERY === 0) flush();
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    flush();
  } finally {
    running = false;
  }
}

/* ── Saved albums from a Spotify export ────────────────────────────────────────────────────────
 * Spotify lists saved albums by name. Each is looked up on Deezer (album search, then the same
 * album page NOIR opens) and saved when artist and title both match; a miss is dropped, never
 * guessed. The queue lives in localStorage so a reload picks it up again. */

const ALBUM_QUEUE_KEY = 'noir_spotify_album_queue';
const ALBUM_CAP = 80;
let albumsRunning = false;

export function queueSpotifyAlbums(albums: Array<{ artist: string; title: string }>) {
  if (albums.length === 0) return;
  const have = readJsonStorage<Array<{ artist: string; title: string }>>(ALBUM_QUEUE_KEY, []);
  const key = (a: { artist: string; title: string }) => `${foldText(a.artist)}::${foldText(a.title)}`;
  const seen = new Set(have.map(key));
  const next = [...have, ...albums.filter((a) => !seen.has(key(a)))].slice(0, ALBUM_CAP);
  writeJsonStorage(ALBUM_QUEUE_KEY, next);
}

/** Strip edition noise Spotify and Deezer disagree on: "(Deluxe)", "- Remastered 2011". */
const bareTitle = (title: string) =>
  foldText(title.replace(/\s*[([].*?(deluxe|edition|remaster|expanded|version|bonus).*?[)\]]/gi, '').replace(/\s+-\s+.*(remaster|edition|version).*$/i, ''));

export async function drainSpotifyAlbums(): Promise<number> {
  if (albumsRunning) return 0;
  albumsRunning = true;
  let saved = 0;
  try {
    for (;;) {
      const queue = readJsonStorage<Array<{ artist: string; title: string }>>(ALBUM_QUEUE_KEY, []);
      const next = queue[0];
      if (!next) break;
      try {
        const found = await searchAlbums(`${next.artist} ${next.title}`, 6);
        const match = found.find((a) => sameName(next.artist, a.artist) && bareTitle(a.title) === bareTitle(next.title));
        if (match) {
          const page = await albumPage(match);
          if (page.tracks.length > 0) {
            saved += mergeSavedLibrary([], [
              {
                id: page.id,
                title: page.name,
                description: page.description,
                image: page.thumbnail || page.tracks[0]?.thumbnail || '',
                recordType: page.recordType,
                tracks: page.tracks,
                savedAt: Date.now(),
              },
            ]).albums;
          }
        }
      } catch {
        // Network trouble: stop here and keep the queue for the next start.
        break;
      }
      writeJsonStorage(ALBUM_QUEUE_KEY, readJsonStorage<Array<{ artist: string; title: string }>>(ALBUM_QUEUE_KEY, []).slice(1));
    }
  } finally {
    albumsRunning = false;
  }
  return saved;
}
