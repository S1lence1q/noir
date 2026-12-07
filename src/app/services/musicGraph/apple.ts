import { normalizeName } from './normalize';
import type { GraphTrack } from './index';
import type { GraphAlbum, GraphAlbumInfo } from './deezer';

/**
 * Apple's public catalog (iTunes Search/Lookup: free, no key, CORS open). Decision 011: Apple keeps
 * namesakes apart where Deezer merges them (Danish Trim vs the US, UK and Albanian Trims share one
 * Deezer id), so an Apple artist id proven by a song decides Popular and releases.
 * Apple allows ~20 calls a minute: every call is memoised, and nothing here runs per keystroke.
 */
const BASE = 'https://itunes.apple.com';
const COUNTRY = 'dk';
const TIMEOUT_MS = 6000;

type AppleArtistRow = { wrapperType: 'artist'; artistId: number; artistName: string; primaryGenreName?: string };
type AppleTrackRow = {
  wrapperType: 'track';
  kind?: string;
  artistId: number;
  artistName: string;
  trackName: string;
  collectionId?: number;
  collectionName?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
  trackNumber?: number;
  discNumber?: number;
};
type AppleCollectionRow = {
  wrapperType: 'collection';
  artistId: number;
  artistName: string;
  collectionId: number;
  collectionName: string;
  collectionType?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  trackCount?: number;
  primaryGenreName?: string;
  copyright?: string;
};
type AppleRow = AppleArtistRow | AppleTrackRow | AppleCollectionRow;

const memo = new Map<string, Promise<AppleRow[] | null>>();

// Apple allows about 20 calls a minute per IP; past that it answers 403 for a while. Keep under it:
// beyond 18 in the last minute a new question is skipped (callers treat null as "Apple can't say"
// and fall back to Deezer), so a burst of searches never locks the profile pages out.
const BUDGET_PER_MINUTE = 18;
const recentCalls: number[] = [];
function withinBudget(): boolean {
  const now = Date.now();
  while (recentCalls.length > 0 && now - recentCalls[0] > 60_000) recentCalls.shift();
  if (recentCalls.length >= BUDGET_PER_MINUTE) return false;
  recentCalls.push(now);
  return true;
}

function appleGet(path: string, params: Record<string, string>): Promise<AppleRow[] | null> {
  const url = `${BASE}/${path}?${new URLSearchParams({ ...params, country: COUNTRY })}`;
  const hit = memo.get(url);
  if (hit) return hit;
  if (!withinBudget()) {
    console.warn('[apple] over the per-minute budget, skipped', path);
    return Promise.resolve(null);
  }
  const request = (async () => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { results?: AppleRow[] };
      return body.results ?? [];
    } catch (error) {
      console.warn('[apple] request failed', path, error);
      memo.delete(url); // a failure is not an answer: allow a retry
      return null;
    } finally {
      window.clearTimeout(timeout);
    }
  })();
  memo.set(url, request);
  return request;
}

const isSong = (row: AppleRow): row is AppleTrackRow => row.wrapperType === 'track' && (row.kind ?? 'song') === 'song';

function cover(url?: string, size = 600): string | undefined {
  return url ? url.replace(/\/\d+x\d+bb\./, `/${size}x${size}bb.`) : undefined;
}

const splitNames = (value: string) => value.split(/\s*,\s*|\s+&\s+/).map((n) => n.trim()).filter(Boolean);

/** Names in a title's "(feat. …)" / "[feat. …]". */
function featNames(title: string): string[] {
  const feat = title.match(/[([]\s*(?:feat\.?|featuring|ft\.?|med)\s+([^)\]]+)[)\]]/i);
  return feat ? splitNames(feat[1]) : [];
}

/** "Thor Farlov, Kesi & MAS" + "(feat. Trim)" → every credited name, main first. */
function creditNames(artistName: string, title: string): string[] {
  return Array.from(new Set([...splitNames(artistName), ...featNames(title)]));
}

/** Song title folded for comparison: no brackets, versions or features. */
function foldTitle(title: string): string {
  return normalizeName(title.replace(/\s*[([{][^)\]}]*[)\]}]/g, ' ').replace(/\s+-\s+.*$/, ''));
}

function sameTitle(a: string, b: string): boolean {
  const x = foldTitle(a);
  const y = foldTitle(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 4 && (long.startsWith(`${short} `) || long.endsWith(` ${short}`));
}

function toTrack(row: AppleTrackRow, profileName?: string): GraphTrack {
  // A duo ("Kim Larsen & Kjukken") is one artist when it is the profile's own name.
  const own = !!profileName && normalizeName(row.artistName) === normalizeName(profileName);
  const credits = own
    ? Array.from(new Set([row.artistName, ...featNames(row.trackName)]))
    : creditNames(row.artistName, row.trackName);
  return {
    title: row.trackName,
    artist: own ? row.artistName : credits[0] || row.artistName,
    credits: credits.length > 1 ? credits : undefined,
    image: cover(row.artworkUrl100),
    durationSec: row.trackTimeMillis ? Math.round(row.trackTimeMillis / 1000) : undefined,
  };
}

export type AppleArtist = { id: number; name: string; genre?: string };

/** Apple artists whose name is exactly this one (namesakes included), in Apple's order. */
export async function searchAppleArtists(name: string, limit = 6): Promise<AppleArtist[]> {
  const wanted = normalizeName(name);
  if (!wanted) return [];
  const rows = await appleGet('search', { term: name, entity: 'musicArtist', limit: '25' });
  return (rows ?? [])
    .filter((row): row is AppleArtistRow => row.wrapperType === 'artist')
    .filter((row) => normalizeName(row.artistName) === wanted)
    .slice(0, limit)
    .map((row) => ({ id: row.artistId, name: row.artistName, genre: row.primaryGenreName }));
}

export type AppleProvenArtist = { id: number; name: string; viaTitle: string };

/**
 * The Apple artist behind one concrete song (decisions 010/011). Main artist: the track's own
 * artistId. Featured artist: Apple's track only carries the main id, so check the exact-name
 * namesakes' songs for the title instead.
 */
export async function findAppleArtistBySong(artist: string, title: string): Promise<AppleProvenArtist | null> {
  const wanted = normalizeName(artist);
  if (!wanted || !foldTitle(title)) return null;
  const rows = await appleGet('search', { term: `${artist} ${foldTitle(title)}`, entity: 'song', limit: '25' });
  if (!rows) return null;
  const sameSong = rows.filter(isSong).filter((row) => sameTitle(row.trackName, title));
  const main = sameSong.find((row) => normalizeName(row.artistName) === wanted);
  if (main) return { id: main.artistId, name: main.artistName, viaTitle: main.trackName };
  const credited = sameSong.some((row) =>
    creditNames(row.artistName, row.trackName).some((n) => normalizeName(n) === wanted)
  );
  if (!credited) return null;
  const namesakes = await searchAppleArtists(artist, 5);
  if (namesakes.length === 0) return null;
  const songs = await appleGet('lookup', {
    id: namesakes.map((a) => a.id).join(','),
    entity: 'song',
    limit: '50',
  });
  // Rows follow their artist row; remember whose list we are in.
  let owner: AppleArtist | undefined;
  for (const row of songs ?? []) {
    if (row.wrapperType === 'artist') owner = namesakes.find((a) => a.id === row.artistId);
    else if (owner && isSong(row) && sameTitle(row.trackName, title)) {
      return { id: owner.id, name: owner.name, viaTitle: row.trackName };
    }
  }
  return null;
}

/** First of a few songs that proves an Apple artist id. */
export async function proveAppleArtist(artist: string, titles: string[]): Promise<AppleProvenArtist | null> {
  const unique = titles
    .map((t) => t?.trim())
    .filter((t): t is string => !!t)
    .filter((t, i, all) => all.indexOf(t) === i)
    .slice(0, 4);
  for (const title of unique) {
    const proven = await findAppleArtistBySong(artist, title);
    if (proven) return proven;
  }
  return null;
}

/** One artist's songs in Apple's (roughly popularity) order, features included and credited. */
export async function getAppleArtistSongs(appleId: number, profileName: string, limit = 50): Promise<GraphTrack[]> {
  const rows = await appleGet('lookup', { id: String(appleId), entity: 'song', limit: String(Math.min(200, limit * 2)) });
  const seen = new Set<string>();
  const out: GraphTrack[] = [];
  for (const row of rows ?? []) {
    if (!isSong(row)) continue;
    const key = foldTitle(row.trackName);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(toTrack(row, profileName));
    if (out.length >= limit) break;
  }
  return out;
}

/** Does this Apple artist have at least one of these songs? (cross-check against another catalog) */
export async function appleArtistHasAnyOf(appleId: number, profileName: string, titles: string[]): Promise<boolean> {
  if (titles.length === 0) return false;
  const songs = await getAppleArtistSongs(appleId, profileName, 100);
  return songs.some((song) => titles.some((title) => sameTitle(song.title, title)));
}

/**
 * Per namesake: its Apple id and its best few songs, so the user can tell them apart. Apple also
 * keeps empty "ghost" artists that only exist as someone's feature credit: those are left out.
 */
export async function getAppleNamesakes(
  name: string,
  songsEach = 3
): Promise<Array<AppleArtist & { songs: string[]; image?: string }>> {
  const artists = await searchAppleArtists(name, 6);
  if (artists.length === 0) return [];
  const rows = await appleGet('lookup', {
    id: artists.map((a) => a.id).join(','),
    entity: 'song',
    // A few more than shown: an artist whose first rows are all features still has songs of its own.
    limit: String(Math.max(10, songsEach)),
  });
  const byId = new Map(
    artists.map((a) => [a.id, { ...a, songs: [] as string[], own: 0, image: undefined as string | undefined }])
  );
  let owner: number | undefined;
  for (const row of rows ?? []) {
    if (row.wrapperType === 'artist') owner = row.artistId;
    else if (owner != null && isSong(row)) {
      const entry = byId.get(owner);
      if (entry && row.artistId === owner) entry.own += 1;
      if (entry && entry.songs.length < songsEach) {
        entry.songs.push(row.trackName);
        entry.image ||= cover(row.artworkUrl100, 300);
      }
    }
  }
  return [...byId.values()].filter((entry) => entry.own > 0).map(({ own: _own, ...entry }) => entry);
}

function recordType(row: AppleCollectionRow): GraphAlbum['recordType'] {
  if (/\s-\sSingle$/i.test(row.collectionName)) return 'single';
  if (/\s-\sEP$/i.test(row.collectionName)) return 'ep';
  if (/compilation/i.test(row.collectionType ?? '')) return 'compile';
  if ((row.trackCount ?? 0) > 0 && (row.trackCount ?? 0) <= 3) return 'single';
  return 'album';
}

/** The artist's own releases (not other artists' singles they appear on), newest first. */
export async function getAppleArtistAlbums(appleId: number, limit = 50): Promise<GraphAlbum[]> {
  const rows = await appleGet('lookup', { id: String(appleId), entity: 'album', limit: '200' });
  return (rows ?? [])
    .filter((row): row is AppleCollectionRow => row.wrapperType === 'collection' && row.artistId === appleId)
    .map((row) => ({
      id: row.collectionId,
      source: 'apple' as const,
      title: row.collectionName.replace(/\s-\s(?:Single|EP)$/i, ''),
      artist: row.artistName,
      recordType: recordType(row),
      releaseDate: row.releaseDate?.slice(0, 10),
      year: row.releaseDate?.slice(0, 4),
      image: cover(row.artworkUrl100, 1000),
      genre: row.primaryGenreName,
    }))
    .sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''))
    .slice(0, limit);
}

/** An Apple album's songs in disc/track order. */
/** Same lookup as getAppleAlbumTracks (memoised by URL): one request answers both. */
export async function getAppleAlbumInfo(collectionId: number): Promise<GraphAlbumInfo | undefined> {
  const rows = await appleGet('lookup', { id: String(collectionId), entity: 'song', limit: '200' });
  const album = (rows ?? []).find((row): row is AppleCollectionRow => row.wrapperType === 'collection');
  if (!album) return undefined;
  return {
    artist: album.artistName,
    appleArtistId: album.artistId,
    releaseDate: album.releaseDate?.slice(0, 10),
    label: album.copyright?.trim() || undefined,
  };
}

export async function getAppleAlbumTracks(collectionId: number): Promise<GraphTrack[]> {
  const rows = await appleGet('lookup', { id: String(collectionId), entity: 'song', limit: '200' });
  const albumArtist = (rows ?? []).find((row): row is AppleCollectionRow => row.wrapperType === 'collection')?.artistName;
  return (rows ?? [])
    .filter(isSong)
    .sort((a, b) => (a.discNumber ?? 1) - (b.discNumber ?? 1) || (a.trackNumber ?? 0) - (b.trackNumber ?? 0))
    .map((row) => toTrack(row, albumArtist));
}
