import { useEffect, useState } from 'react';
import type { SearchResult, VerifiedArtist } from '../types';
import type { GraphAlbum } from '../services/musicGraph';
import { readJsonStorage, writeJsonStorage } from './noirStorage';

/**
 * What you opened from search (Spotify's "Recent searches"): the artist card, a song you played, an
 * album you opened. Shown in the empty palette above Recently played, newest first, each with an ✕.
 * Followed artists and your own songs count too (Spotify's do); Favorites and playlists don't.
 */
export type RecentSearch =
  | { kind: 'artist'; key: string; at: number; artist: VerifiedArtist; followed?: boolean }
  | { kind: 'track'; key: string; at: number; track: SearchResult }
  | { kind: 'album'; key: string; at: number; album: GraphAlbum };

const KEY = 'noir_recent_searches';
const EVENT = 'noir-recent-searches-updated';
const MAX = 12;

export function readRecentSearches(): RecentSearch[] {
  const list = readJsonStorage<RecentSearch[]>(KEY, []);
  return Array.isArray(list) ? list.filter((r) => r && typeof r.key === 'string') : [];
}

function write(list: RecentSearch[]) {
  writeJsonStorage(KEY, list.slice(0, MAX));
  window.dispatchEvent(new CustomEvent(EVENT));
}

type Input =
  | { kind: 'artist'; artist: VerifiedArtist; followed?: boolean }
  | { kind: 'track'; track: SearchResult }
  | { kind: 'album'; album: GraphAlbum };

export function recentSearchKey(item: Input): string {
  if (item.kind === 'artist') return `artist:${item.artist.name.trim().toLowerCase()}`;
  if (item.kind === 'album') return `album:${item.album.source ?? 'dz'}:${item.album.id}`;
  return `track:${item.track.videoId || item.track.id}`;
}

export function addRecentSearch(item: Input) {
  const key = recentSearchKey(item);
  const entry = { ...item, key, at: Date.now() } as RecentSearch;
  write([entry, ...readRecentSearches().filter((r) => r.key !== key)]);
}

export function removeRecentSearch(key: string) {
  write(readRecentSearches().filter((r) => r.key !== key));
}

export function useRecentSearches(): RecentSearch[] {
  const [value, setValue] = useState(readRecentSearches);
  useEffect(() => {
    const sync = () => setValue(readRecentSearches());
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return value;
}
