import type { SearchResult } from '../types';
import type { UserPlaylist } from './playlistStore';
import type { SavedAlbum, SavedArtist } from './libraryStore';

/**
 * The palette's "In your library" group: what you already have, matched locally while you type
 * (no network, no debounce). Every word you type must start a word of the item, in any order: "kun" and
 * "24 kundo" find Kundo's 24, "und" doesn't.
 */
export type LibraryHit =
  | { kind: 'favorites'; key: string }
  | { kind: 'playlist'; key: string; playlist: UserPlaylist }
  | { kind: 'album'; key: string; album: SavedAlbum }
  | { kind: 'artist'; key: string; artist: SavedArtist }
  | { kind: 'song'; key: string; track: SearchResult };

export type LibrarySources = {
  favorites: SearchResult[];
  playlists: UserPlaylist[];
  albums: SavedAlbum[];
  artists: SavedArtist[];
  recent: SearchResult[];
};

const MAX_COLLECTIONS = 3;
const MAX_SONGS = 3;

export function foldForSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ø/g, 'o')
    .replace(/æ/g, 'ae')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export const songKey = (t: Pick<SearchResult, 'title' | 'artist'>) => `${foldForSearch(t.artist)}::${foldForSearch(t.title)}`;

export function searchLibrary(raw: string, src: LibrarySources): LibraryHit[] {
  const q = foldForSearch(raw);
  if (q.length < 2) return [];
  const tokens = q.split(' ');
  const startsWord = (...texts: string[]) => {
    const words = ` ${texts.map(foldForSearch).join(' ')}`;
    return tokens.every((t) => words.includes(` ${t}`));
  };

  const collections: LibraryHit[] = [];
  if (src.favorites.length > 0 && startsWord('favorites')) collections.push({ kind: 'favorites', key: 'favorites' });
  for (const artist of src.artists) {
    if (startsWord(artist.name)) collections.push({ kind: 'artist', key: `artist:${foldForSearch(artist.name)}`, artist });
  }
  for (const playlist of src.playlists) {
    if (startsWord(playlist.name)) collections.push({ kind: 'playlist', key: `playlist:${playlist.id}`, playlist });
  }
  for (const album of src.albums) {
    if (startsWord(album.title, album.description)) {
      collections.push({ kind: 'album', key: album.id, album });
    }
  }

  // Songs: title matches before artist matches; favorites, then playlists, then what you played.
  const seen = new Set<string>();
  const byTitle: LibraryHit[] = [];
  const byArtist: LibraryHit[] = [];
  const pool = [...src.favorites, ...src.playlists.flatMap((p) => p.tracks), ...src.recent];
  for (const track of pool) {
    const key = songKey(track);
    if (seen.has(key)) continue;
    if (startsWord(track.title)) {
      seen.add(key);
      byTitle.push({ kind: 'song', key: `song:${key}`, track });
    } else if (startsWord(track.title, track.artist)) {
      seen.add(key);
      byArtist.push({ kind: 'song', key: `song:${key}`, track });
    }
  }

  return [...collections.slice(0, MAX_COLLECTIONS), ...[...byTitle, ...byArtist].slice(0, MAX_SONGS)];
}
