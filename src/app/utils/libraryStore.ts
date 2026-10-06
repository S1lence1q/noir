import { useEffect, useState } from 'react';
import type { Playlist, SearchResult } from '../types';
import { readJsonStorage, writeJsonStorage } from './noirStorage';

/**
 * Library beyond playlists: artists you follow and albums you saved. Local-first like everything
 * else. An album is saved with its tracks, so it reopens instantly and offline.
 */
export type SavedArtist = { name: string; image?: string; savedAt: number };
export type SavedAlbum = {
  id: string;
  title: string;
  /** "Artist · year" line from the album page. */
  description: string;
  image: string;
  recordType?: Playlist['recordType'];
  tracks: SearchResult[];
  savedAt: number;
};

const ARTISTS_KEY = 'noir_saved_artists';
const ALBUMS_KEY = 'noir_saved_albums';
const EVENT = 'noir-library-updated';

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function readSavedArtists(): SavedArtist[] {
  return readJsonStorage<SavedArtist[]>(ARTISTS_KEY, []);
}

export function readSavedAlbums(): SavedAlbum[] {
  return readJsonStorage<SavedAlbum[]>(ALBUMS_KEY, []);
}

function write(key: string, value: unknown) {
  writeJsonStorage(key, value);
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** Import: adds artists / albums that are not saved yet (artists by name, albums by id). Returns the counts added. */
export function mergeSavedLibrary(artists: SavedArtist[], albums: SavedAlbum[]): { artists: number; albums: number } {
  const haveArtists = readSavedArtists();
  const freshArtists = artists.filter((a) => !haveArtists.some((h) => sameName(h.name, a.name)));
  const haveAlbums = readSavedAlbums();
  const freshAlbums = albums.filter((a) => !haveAlbums.some((h) => h.id === a.id));
  if (freshArtists.length > 0) write(ARTISTS_KEY, [...haveArtists, ...freshArtists]);
  if (freshAlbums.length > 0) write(ALBUMS_KEY, [...haveAlbums, ...freshAlbums]);
  return { artists: freshArtists.length, albums: freshAlbums.length };
}

export function isFollowing(name: string): boolean {
  return readSavedArtists().some((a) => sameName(a.name, name));
}

/** Follow or unfollow; returns whether the artist is now followed and an undo. */
export function toggleFollowArtist(name: string, image?: string): { following: boolean; undo: () => void } {
  const before = readSavedArtists();
  const following = !before.some((a) => sameName(a.name, name));
  write(
    ARTISTS_KEY,
    following ? [{ name, image, savedAt: Date.now() }, ...before] : before.filter((a) => !sameName(a.name, name))
  );
  return { following, undo: () => write(ARTISTS_KEY, before) };
}

export function isAlbumSaved(id: string): boolean {
  return readSavedAlbums().some((a) => a.id === id);
}

/** Save or remove an album page; returns whether it is now saved and an undo. */
export function toggleSaveAlbum(album: Playlist): { saved: boolean; undo: () => void } {
  const before = readSavedAlbums();
  const saved = !before.some((a) => a.id === album.id);
  write(
    ALBUMS_KEY,
    saved
      ? [
          {
            id: album.id,
            title: album.name,
            description: album.description,
            image: album.thumbnail || album.tracks[0]?.thumbnail || '',
            recordType: album.recordType,
            tracks: album.tracks,
            savedAt: Date.now(),
          },
          ...before,
        ]
      : before.filter((a) => a.id !== album.id)
  );
  return { saved, undo: () => write(ALBUMS_KEY, before) };
}

/** A saved album as the page it came from. */
export function savedAlbumAsPlaylist(album: SavedAlbum): Playlist {
  return {
    id: album.id,
    name: album.title,
    description: album.description,
    tracks: album.tracks,
    thumbnail: album.image,
    accent: 'ember',
    recordType: album.recordType,
  };
}

function useStored<T>(read: () => T): T {
  const [value, setValue] = useState<T>(read);
  useEffect(() => {
    const sync = () => setValue(read());
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [read]);
  return value;
}

export const useSavedArtists = () => useStored(readSavedArtists);
export const useSavedAlbums = () => useStored(readSavedAlbums);
