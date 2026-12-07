import type { SearchResult } from '../types';
import { ensureFavoritedAt, isTrackFavorite } from '../utils/favoriteUtils';
import {
  mergeSavedLibrary,
  readSavedAlbums,
  readSavedArtists,
  type SavedAlbum,
  type SavedArtist,
} from '../utils/libraryStore';
import { NOIR_STORAGE_KEYS, readJsonStorage, writeJsonStorage } from '../utils/noirStorage';
import { mergePlaylists, readPlaylists, type UserPlaylist } from '../utils/playlistStore';
import { foldText } from '../utils/api/searchMatch';
import type { SpotifyImport } from './spotifyImport';
import { getListeningEvents, mergeListeningEvents, type ListeningEvent } from './listening/eventsStore';

/**
 * One JSON file with everything that is yours: favorites, playlists, saved albums, followed
 * artists, listening history and preferences. Caches (lyrics, charts, mixes, stream ids) are
 * left out — they rebuild themselves.
 */
export const BACKUP_VERSION = 1;

/** localStorage keys that are preferences, not caches. */
const SETTINGS_KEYS = [
  'noir_crossfade_duration',
  'noir_crossfade_before_gapless',
  'noir_player_volume',
  'noir_player_premute_volume',
  'noir_autoplay',
  'noir_profile_country',
  'noir_graphics',
  'noir_accent_color',
  'noir_atmosphere',
  'noir_bg_style',
  'noir_texture_style',
  'noir_history_art',
  'noir_home_hero',
  'noir_hero_variant',
  'noir_nav_mode',
  'noir_nav_position',
  'noir_np_side_panel',
  'noir_peek_progress_style',
  'noir_volume_slider',
  'noir_zen_mode',
  'noir_3d_tilt',
  'noir_show_visualizer',
  'noir_show_settings_btn',
  'noir_enable_custom_lyrics',
  'noir_lyrics_timing_controls',
] as const;

export type LibraryBackup = {
  app: 'noir';
  version: number;
  exportedAt: string;
  favorites: SearchResult[];
  playlists: UserPlaylist[];
  albums: SavedAlbum[];
  artists: SavedArtist[];
  events: ListeningEvent[];
  settings: Record<string, string>;
};

export type ImportCounts = {
  songs: number;
  playlists: number;
  albums: number;
  artists: number;
  events: number;
};

export const FAVORITES_IMPORTED_EVENT = 'noir-favorites-imported';
export const RECENTS_IMPORTED_EVENT = 'noir-recents-imported';

/** A song stored on this device only has no stream anywhere else. */
const isDeviceLocal = (track: SearchResult) => track.id.startsWith('local_') || !!track.audioUrl?.startsWith('blob:');

export async function buildLibraryBackup(): Promise<LibraryBackup> {
  const settings: Record<string, string> = {};
  for (const key of SETTINGS_KEYS) {
    const value = localStorage.getItem(key);
    if (value !== null) settings[key] = value;
  }
  return {
    app: 'noir',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    favorites: readJsonStorage<SearchResult[]>(NOIR_STORAGE_KEYS.favorites, []).filter((t) => !isDeviceLocal(t)),
    playlists: readPlaylists().map((p) => ({ ...p, tracks: p.tracks.filter((t) => !isDeviceLocal(t)) })),
    albums: readSavedAlbums(),
    artists: readSavedArtists(),
    events: await getListeningEvents().catch(() => []),
    settings,
  };
}

export function backupFileName(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `noir-library-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

export async function downloadLibraryBackup(): Promise<void> {
  const backup = await buildLibraryBackup();
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = backupFileName();
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const list = <T>(value: unknown, keep: (item: unknown) => item is T): T[] =>
  Array.isArray(value) ? value.filter(keep) : [];

const isTrack = (v: unknown): v is SearchResult =>
  isRecord(v) && typeof v.id === 'string' && typeof v.title === 'string' && typeof v.artist === 'string';
const isPlaylist = (v: unknown): v is UserPlaylist =>
  isRecord(v) && typeof v.id === 'string' && typeof v.name === 'string' && Array.isArray(v.tracks);
const isAlbum = (v: unknown): v is SavedAlbum =>
  isRecord(v) && typeof v.id === 'string' && typeof v.title === 'string' && Array.isArray(v.tracks);
const isArtist = (v: unknown): v is SavedArtist => isRecord(v) && typeof v.name === 'string';
const isEvent = (v: unknown): v is ListeningEvent =>
  isRecord(v) && typeof v.id === 'string' && typeof v.startedAt === 'number' && typeof v.title === 'string';

/** Reads and checks a backup file; throws when it is not one of ours. */
export function parseLibraryBackup(text: string): LibraryBackup {
  const data: unknown = JSON.parse(text);
  if (!isRecord(data) || data.app !== 'noir' || typeof data.version !== 'number' || data.version > BACKUP_VERSION) {
    throw new Error('Not a NOIR library file');
  }
  const settings: Record<string, string> = {};
  if (isRecord(data.settings)) {
    for (const key of SETTINGS_KEYS) {
      const value = data.settings[key];
      if (typeof value === 'string') settings[key] = value;
    }
  }
  return {
    app: 'noir',
    version: data.version,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : '',
    favorites: list(data.favorites, isTrack),
    playlists: list(data.playlists, isPlaylist).map((p) => ({ ...p, tracks: list(p.tracks, isTrack) })),
    albums: list(data.albums, isAlbum),
    artists: list(data.artists, isArtist),
    events: list(data.events, isEvent),
    settings,
  };
}

/** Merges a backup into this device. Nothing that exists here is overwritten or removed. */
export async function importLibraryBackup(backup: LibraryBackup): Promise<ImportCounts> {
  const haveFavorites = readJsonStorage<SearchResult[]>(NOIR_STORAGE_KEYS.favorites, []);
  const freshFavorites = backup.favorites.filter((t, i, all) => !isTrackFavorite(haveFavorites, t) && all.findIndex((o) => o.id === t.id) === i);
  if (freshFavorites.length > 0) {
    writeJsonStorage(NOIR_STORAGE_KEYS.favorites, ensureFavoritedAt([...freshFavorites, ...haveFavorites]));
    window.dispatchEvent(new CustomEvent(FAVORITES_IMPORTED_EVENT));
  }

  const playlists = mergePlaylists(backup.playlists);
  const saved = mergeSavedLibrary(backup.artists, backup.albums);
  const events = await mergeListeningEvents(backup.events);

  // A fresh device has no "recently played" yet, so Home had no hero or Jump back in although the
  // history came along. Seed it from the newest plays that can stream (they carry a video id).
  const haveRecent = readJsonStorage<SearchResult[]>(NOIR_STORAGE_KEYS.recentlyPlayed, []);
  if (haveRecent.length === 0 && backup.events.length > 0) {
    const seen = new Set<string>();
    const recent: SearchResult[] = [];
    for (const e of [...backup.events].sort((a, b) => b.startedAt - a.startedAt)) {
      // Spotify plays have no stream yet; they resolve on YouTube the first time they play.
      const spotify = e.songKey.startsWith('spotify:');
      if ((!e.videoId && !spotify) || seen.has(e.songKey)) continue;
      seen.add(e.songKey);
      recent.push({ id: e.videoId || e.songKey, videoId: e.videoId || '', title: e.title, artist: e.artist, thumbnail: e.thumbnail || '' });
      if (recent.length >= 20) break;
    }
    if (recent.length > 0) {
      writeJsonStorage(NOIR_STORAGE_KEYS.recentlyPlayed, recent);
      window.dispatchEvent(new CustomEvent(RECENTS_IMPORTED_EVENT));
    }
  }

  // Preferences fill gaps only: a setting you already chose here stays.
  for (const [key, value] of Object.entries(backup.settings)) {
    if (localStorage.getItem(key) === null) localStorage.setItem(key, value);
  }

  return { songs: freshFavorites.length, playlists, albums: saved.albums, artists: saved.artists, events };
}

/**
 * Merges a Spotify data export (see `spotifyImport.ts`). A liked song you already have here
 * (same title and artist, any source) is not added twice.
 */
export async function importSpotifyExport(data: SpotifyImport): Promise<ImportCounts> {
  const key = (t: { title: string; artist: string }) => `${foldText(t.artist)}::${foldText(t.title)}`;
  const have = new Set(readJsonStorage<SearchResult[]>(NOIR_STORAGE_KEYS.favorites, []).map(key));
  return importLibraryBackup({
    app: 'noir',
    version: BACKUP_VERSION,
    exportedAt: '',
    favorites: data.favorites.filter((t) => !have.has(key(t))),
    playlists: data.playlists,
    albums: [],
    artists: data.artists,
    events: data.events,
    settings: {},
  });
}
