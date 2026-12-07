import type { SearchResult } from '../types';
import { hasRealArtwork } from '../utils/artwork';
import { NOIR_STORAGE_KEYS, readJsonStorage, writeJsonStorage } from '../utils/noirStorage';
import { patchPlaylistTrackArtwork, readPlaylists } from '../utils/playlistStore';
import { FAVORITES_IMPORTED_EVENT, RECENTS_IMPORTED_EVENT } from './libraryBackup';
import { getTrackImage } from './musicGraph';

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
