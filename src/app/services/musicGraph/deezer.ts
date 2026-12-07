import type { GraphArtist, GraphRelease, GraphTrack } from './index';
import { cleanName, normalizeName } from './normalize';
import { deezerCdnHash } from '../../utils/artwork';

const loggedFailures = new Set<string>();

type DeezerArtist = {
  id: number;
  name?: string;
  nb_fan?: number;
  picture_xl?: string;
  picture_big?: string;
  picture_medium?: string;
};

type DeezerTrack = {
  id?: number;
  title?: string;
  artist?: { id?: number; name?: string };
  album?: { id?: number; title?: string; cover_xl?: string; cover_big?: string };
  /** Every credited artist (main first). Only some endpoints send it, e.g. /artist/{id}/top. */
  contributors?: Array<{ id?: number; name?: string }>;
  rank?: number;
  duration?: number;
};

function logFailure(path: string, error: unknown) {
  const key = path.split('?')[0];
  if (loggedFailures.has(key)) return;
  loggedFailures.add(key);
  console.warn(`[musicGraph] Deezer ${key} failed`, error);
}

/**
 * Deezer has no usable CORS for SPA hosts. Dev uses the Vite `/deezer` proxy;
 * production uses Deezer's JSONP (`output=jsonp`) so GitHub Pages works without a backend.
 */
function deezerJsonp<T>(path: string, timeoutMs = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const callback = `__noirDz_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
    const script = document.createElement('script');
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('Deezer JSONP timeout'));
    }, timeoutMs);

    const cleanup = () => {
      window.clearTimeout(timer);
      script.remove();
      try {
        delete (window as unknown as Record<string, unknown>)[callback];
      } catch {
        (window as unknown as Record<string, unknown>)[callback] = undefined;
      }
    };

    (window as unknown as Record<string, unknown>)[callback] = (data: T) => {
      cleanup();
      resolve(data);
    };

    script.onerror = () => {
      cleanup();
      reject(new Error('Deezer JSONP network error'));
    };

    const normalized = path.startsWith('/') ? path : `/${path}`;
    const sep = normalized.includes('?') ? '&' : '?';
    script.src = `https://api.deezer.com${normalized}${sep}output=jsonp&callback=${callback}`;
    document.head.appendChild(script);
  });
}

// One request per path at a time, and its answer kept for two minutes: opening a profile asked for
// /search/artist three times and /artist/{id} four times (identity, portrait, Popular, releases).
const GET_TTL_MS = 2 * 60 * 1000;
const getMemo = new Map<string, { at: number; value: Promise<unknown> }>();

function deezerGet<T>(path: string): Promise<T | null> {
  const hit = getMemo.get(path);
  if (hit && Date.now() - hit.at < GET_TTL_MS) return hit.value as Promise<T | null>;
  const value = deezerGetOnce<T>(path);
  getMemo.set(path, { at: Date.now(), value });
  // A failure is not an answer: the next caller asks again.
  void value.then((v) => {
    if (v == null && getMemo.get(path)?.value === value) getMemo.delete(path);
  });
  if (getMemo.size > 300) {
    const oldest = getMemo.keys().next().value;
    if (oldest !== undefined) getMemo.delete(oldest);
  }
  return value;
}

async function deezerGetOnce<T>(path: string): Promise<T | null> {
  try {
    if (import.meta.env.DEV) {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 5000);
      const response = await fetch(`/deezer${path}`, { signal: controller.signal });
      window.clearTimeout(timeout);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as T;
    }
    return await deezerJsonp<T>(path);
  } catch (error) {
    logFailure(path, error);
    return null;
  }
}

/** One track by Deezer id (for pasted Deezer links). */
export async function getDeezerTrackById(
  id: number
): Promise<{ title: string; artist: string; image?: string } | null> {
  const track = await deezerGet<DeezerTrack>(`/track/${id}`);
  if (!track?.title || !track.artist?.name) return null;
  return {
    title: track.title,
    artist: track.artist.name,
    image: track.album?.cover_xl || track.album?.cover_big,
  };
}

export type DeezerArtistMatch = {
  id: number;
  name: string;
  image?: string;
  fans?: number;
  exactName: boolean;
};

const KNOWN_BAD_PORTRAITS = new Set([
  'bda3b1eafdfb279826a590c67a3a629c', // Wrong artist photo on Deezer artist 4103838 (Kundo)
]);

function rankDeezerArtists(artist: string, artists: DeezerArtist[]): DeezerArtistMatch[] {
  const normalized = normalizeName(artist);
  return artists
    .filter((candidate): candidate is DeezerArtist & { name: string } => !!candidate.name)
    .map((candidate) => {
      const rawImage = candidate.picture_xl || candidate.picture_big || candidate.picture_medium;
      const hash = deezerCdnHash(rawImage);
      const isBad = !!(hash && KNOWN_BAD_PORTRAITS.has(hash));
      return {
        id: candidate.id,
        name: candidate.name,
        image: isBad ? undefined : rawImage,
        fans: candidate.nb_fan,
        exactName: normalizeName(candidate.name) === normalized,
      };
    })
    .sort((a, b) => Number(b.exactName) - Number(a.exactName) || (b.fans ?? 0) - (a.fans ?? 0));
}

/** Ranked Deezer artist matches for identity / disambiguation. */
export async function searchDeezerArtists(artist: string, limit = 5): Promise<DeezerArtistMatch[]> {
  const response = await deezerGet<{ data?: DeezerArtist[] }>(
    `/search/artist?q=${encodeURIComponent(normalizeName(artist) || cleanName(artist))}&limit=25`
  );
  return rankDeezerArtists(artist, response?.data ?? []).slice(0, Math.max(1, limit));
}

/** Song title folded for comparison: no brackets, versions, features or "Artist - " prefix. */
function normalizeSongTitle(title: string, artist?: string): string {
  const value = title
    .replace(/\s*[([{][^)\]}]*[)\]}]/g, ' ')
    .replace(/\s+-\s+(?:\d{4}\s+)?(?:remaster(?:ed)?|live|radio edit|single version|edit|mono|stereo)\b.*$/i, '');
  const folded = normalizeName(value);
  const artistFolded = artist ? normalizeName(artist) : '';
  if (artistFolded && folded.startsWith(`${artistFolded} `)) {
    return folded.slice(artistFolded.length + 1).trim();
  }
  return folded;
}

function titlesMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.length >= 4 && (long.startsWith(`${short} `) || long.endsWith(` ${short}`));
}

export type DeezerProvenArtist = { id: number; name: string; viaTitle: string };

type DeezerTrackDetail = DeezerTrack & { contributors?: { id?: number; name?: string }[] };

const provenCache = new Map<string, DeezerProvenArtist | null>();

/**
 * The Deezer artist behind one concrete song (decision 010): search "artist title", keep tracks
 * whose title matches, and take the artist id whose name matches — the main artist or a credited
 * contributor (features). Name alone never decides; the song does.
 */
export async function findDeezerArtistBySong(
  artist: string,
  title: string
): Promise<DeezerProvenArtist | null> {
  const wanted = normalizeName(artist);
  const wantedTitle = normalizeSongTitle(title, artist);
  if (!wanted || !wantedTitle) return null;
  const key = `${wanted}|${wantedTitle}`;
  if (provenCache.has(key)) return provenCache.get(key) ?? null;

  const response = await deezerGet<{ data?: DeezerTrack[] }>(
    `/search?q=${encodeURIComponent(`${cleanName(artist)} ${wantedTitle}`)}&limit=15`
  );
  if (!response) return null; // network failure: don't cache, try again next time
  const sameSong = (response.data ?? []).filter(
    (track) => track.title && titlesMatch(normalizeSongTitle(track.title), wantedTitle)
  );

  let proven: DeezerProvenArtist | null = null;
  const main = sameSong.find(
    (track) => track.artist?.id != null && normalizeName(track.artist.name ?? '') === wanted
  );
  if (main?.artist?.id != null) {
    proven = { id: main.artist.id, name: main.artist.name ?? artist, viaTitle: main.title ?? title };
  } else {
    // Featured artist: the credit lives in the track's contributors, not in search results.
    for (const track of sameSong.slice(0, 3)) {
      if (track.id == null) continue;
      const detail = await deezerGet<DeezerTrackDetail>(`/track/${track.id}`);
      const credit = detail?.contributors?.find(
        (person) => person.id != null && normalizeName(person.name ?? '') === wanted
      );
      if (credit?.id != null) {
        proven = { id: credit.id, name: credit.name ?? artist, viaTitle: track.title ?? title };
        break;
      }
    }
  }
  provenCache.set(key, proven);
  return proven;
}

/** First song (of a few) that proves an artist id. */
export async function proveDeezerArtist(
  artist: string,
  titles: string[]
): Promise<DeezerProvenArtist | null> {
  const unique = titles
    .map((title) => title?.trim())
    .filter((title): title is string => !!title)
    .filter((title, index, all) => all.indexOf(title) === index)
    .slice(0, 3);
  for (const title of unique) {
    const proven = await findDeezerArtistBySong(artist, title);
    if (proven) return proven;
  }
  return null;
}

async function findArtist(artist: string, deezerId?: number): Promise<DeezerArtist | null> {
  if (deezerId != null && Number.isFinite(deezerId)) {
    const byId = await deezerGet<DeezerArtist>(`/artist/${deezerId}`);
    if (byId?.name) return byId;
  }
  const ranked = await searchDeezerArtists(artist, 5);
  // Never return a fuzzy top hit — wrong portraits (e.g. "Kundo" → unrelated artist).
  const exact = ranked.find((m) => m.exactName);
  if (!exact) return null;
  return {
    id: exact.id,
    name: exact.name,
    nb_fan: exact.fans,
    picture_xl: exact.image,
    picture_big: exact.image,
    picture_medium: exact.image,
  };
}

/**
 * Deezer often reuses a single's cover as picture_* (e.g. Millé "All Good" on Danish Mille).
 * If the "artist" photo hash matches a top-track album cover, prefer another popular cover.
 */
async function resolvePortraitAgainstTopTracks(artist: DeezerArtist): Promise<string | undefined> {
  const rawPortrait = artist.picture_xl || artist.picture_big || artist.picture_medium;
  const rawHash = deezerCdnHash(rawPortrait);
  const isBadPortrait = !!(rawHash && KNOWN_BAD_PORTRAITS.has(rawHash));
  const portrait = isBadPortrait ? undefined : rawPortrait;
  const portraitHash = isBadPortrait ? undefined : rawHash;
  const response = await deezerGet<{ data?: DeezerTrack[] }>(
    `/artist/${artist.id}/top?limit=12`
  );
  const tops = response?.data ?? [];
  const covers = tops
    .map((track) => track.album?.cover_xl || track.album?.cover_big)
    .filter((url): url is string => !!url);
  const coverHashes = new Set(
    covers.map((url) => deezerCdnHash(url)).filter((hash): hash is string => !!hash)
  );

  if (portrait && portraitHash && coverHashes.has(portraitHash)) {
    for (const cover of covers) {
      const hash = deezerCdnHash(cover);
      if (hash && hash !== portraitHash) return cover;
    }
  }
  return portrait || covers[0];
}

export async function getDeezerArtistPortraitById(deezerId: number): Promise<string | undefined> {
  // The top list is only needed to vet the portrait; ask for both at once (the memo shares it).
  void deezerGet(`/artist/${deezerId}/top?limit=12`);
  const artist = await deezerGet<DeezerArtist>(`/artist/${deezerId}`);
  if (!artist?.name && !artist?.picture_xl && !artist?.picture_big) return undefined;
  return resolvePortraitAgainstTopTracks({ ...artist, id: deezerId });
}

function mapTrack(track: DeezerTrack, fallbackArtist: string): GraphTrack | null {
  if (!track.title) return null;
  const artist = track.artist?.name || fallbackArtist;
  // A feature ("Hver Eneste Gang" by Thor Farlov with Mas) is the main artist's song: credit everyone.
  const credits = Array.from(
    new Set([artist, ...(track.contributors ?? []).map((c) => c.name?.trim() || '')].filter(Boolean))
  );
  return {
    title: track.title,
    artist,
    credits: credits.length > 1 ? credits : undefined,
    image: track.album?.cover_xl || track.album?.cover_big,
    durationSec: track.duration && track.duration > 0 ? track.duration : undefined,
    ...(track.album?.id && track.album.title ? { album: { id: track.album.id, title: track.album.title } } : {}),
  };
}

export async function getDeezerArtistTopTracks(
  artist: string,
  limit: number,
  deezerId?: number
): Promise<GraphTrack[]> {
  const match = await findArtist(artist, deezerId);
  if (!match) return [];
  // Asked side by side with the top list (the profile's release grid shares the same request).
  const splitPromise = deezerId != null ? loadAlbumSplit(match, artist, true).catch(() => null) : null;
  const response = await deezerGet<{ data?: DeezerTrack[] }>(
    `/artist/${match.id}/top?limit=${Math.min(100, Math.max(1, limit))}`
  );
  let tracks = response?.data ?? [];
  if (splitPromise) {
    // A merged id (Michael Williams 603678) puts a namesake's hit in its top list ("Right Here
    // Waiting"). A song on a release this id lists but that isn't the artist's own goes; features
    // on other artists' releases aren't in the list at all, so they stay.
    const split = await splitPromise;
    if (split && split.own.length < split.all.length) {
      const own = new Set(split.own.map((a) => a.id));
      const namesakes = new Set(split.all.filter((a) => !own.has(a.id)).map((a) => a.id));
      tracks = tracks.filter((track) => !(track.album?.id && namesakes.has(track.album.id)));
    }
  }
  return tracks
    .map((track) => mapTrack(track, cleanName(artist)))
    .filter((track): track is GraphTrack => !!track)
    .slice(0, limit);
}

export async function getDeezerRelatedArtists(
  artist: string,
  limit: number,
  deezerId?: number
): Promise<GraphArtist[]> {
  const match = await findArtist(artist, deezerId);
  if (!match) return [];
  const response = await deezerGet<{ data?: DeezerArtist[] }>(`/artist/${match.id}/related`);
  return (response?.data ?? [])
    .filter((item) => !!item.name)
    .slice(0, limit)
    .map((item) => ({
      name: item.name!,
      deezerId: item.id,
      image: item.picture_xl || item.picture_big || item.picture_medium,
      listeners: item.nb_fan,
    }));
}

export async function getDeezerArtistRadio(artist: string): Promise<GraphTrack[]> {
  const match = await findArtist(artist);
  if (!match) return [];
  const response = await deezerGet<{ data?: DeezerTrack[] }>(`/artist/${match.id}/radio`);
  return (response?.data ?? [])
    .map((track) => mapTrack(track, cleanName(artist)))
    .filter((track): track is GraphTrack => !!track);
}

export async function getDeezerNewReleases(artist: string, days: number): Promise<GraphRelease[]> {
  const match = await findArtist(artist);
  if (!match) return [];
  const response = await deezerGet<{
    data?: Array<{
      id?: number;
      title?: string;
      release_date?: string;
      cover_xl?: string;
      cover_big?: string;
    }>;
  }>(`/artist/${match.id}/albums?limit=100`);

  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  return (response?.data ?? [])
    .filter((album) => album.title && album.release_date && new Date(album.release_date) >= cutoff)
    .sort((a, b) => (b.release_date || '').localeCompare(a.release_date || ''))
    .map((album) => ({
      title: album.title!,
      artist: match.name || cleanName(artist),
      releaseDate: album.release_date!,
      image: album.cover_xl || album.cover_big,
      deezerId: album.id,
    }));
}

const DEEZER_GENRE_NAMES: Record<number, string> = {
  132: 'Pop',
  116: 'Hip-Hop',
  152: 'Rock',
  113: 'Electronic',
  85: 'Alternative',
  165: 'R&B',
  129: 'Jazz',
  464: 'Metal',
  144: 'Reggae',
  169: 'Soul & Funk',
  98: 'Classical',
  153: 'Blues',
  173: 'Soundtrack',
  2: 'African',
  16: 'Asian',
  75: 'Brazilian',
  81: 'Indian',
  197: 'Latin',
};

export type GraphAlbum = {
  id: number;
  /** Which catalog the id belongs to; Deezer when absent (decision 011). */
  source?: 'apple';
  title: string;
  artist: string;
  /** Unknown for a release only seen through one of its songs (Appears on). */
  recordType?: 'album' | 'single' | 'ep' | 'compile';
  releaseDate?: string;
  year?: string;
  image?: string;
  genreId?: number;
  genre?: string;
};

type AlbumSplit = { all: GraphAlbum[]; own: GraphAlbum[] };
const albumSplits = new Map<string, Promise<AlbumSplit>>();

export async function getDeezerArtistAlbums(
  artist: string,
  deezerId?: number,
  limit = 25
): Promise<GraphAlbum[]> {
  const match = await findArtist(artist, deezerId);
  if (!match) return [];
  const split = await loadAlbumSplit(match, artist, deezerId != null);
  return split.own.slice(0, Math.max(1, limit));
}

/** One fetch of an artist's releases, and which of them are really theirs (merged ids, see below). */
function loadAlbumSplit(match: { id: number; name?: string }, artist: string, knownId: boolean): Promise<AlbumSplit> {
  const key = `${match.id}:${knownId ? 'id' : 'name'}`;
  let request = albumSplits.get(key);
  if (!request) {
    request = fetchAlbumSplit(match, artist, knownId);
    albumSplits.set(key, request);
    request.catch(() => albumSplits.delete(key));
  }
  return request;
}

async function fetchAlbumSplit(match: { id: number; name?: string }, artist: string, knownId: boolean): Promise<AlbumSplit> {
  const response = await deezerGet<{
    data?: Array<{
      id: number;
      title?: string;
      release_date?: string;
      record_type?: string;
      cover_xl?: string;
      cover_big?: string;
      cover_medium?: string;
      genre_id?: number;
    }>;
  }>(`/artist/${match.id}/albums?limit=100`);

  const albums: GraphAlbum[] = (response?.data ?? [])
    .filter((a): a is typeof a & { id: number; title: string } => !!a.id && !!a.title)
    .map((a) => ({
      id: a.id,
      title: a.title,
      artist: match.name || cleanName(artist),
      recordType: (a.record_type as any) || 'album',
      releaseDate: a.release_date,
      year: a.release_date ? a.release_date.slice(0, 4) : undefined,
      image: a.cover_xl || a.cover_big || a.cover_medium,
      genreId: a.genre_id,
      genre: a.genre_id ? DEEZER_GENRE_NAMES[a.genre_id] : undefined,
    }))
    .sort((a, b) => {
      const dateA = a.releaseDate || a.year || '';
      const dateB = b.releaseDate || b.year || '';
      return dateB.localeCompare(dateA);
    });
  // Only a known id can be checked against its own songs; a name match stays as Deezer lists it.
  const own = knownId ? await dropMergedNamesakes(match.id, albums) : albums;
  return { all: albums, own };
}

const albumLabels = new Map<number, Promise<string>>();
function getDeezerAlbumLabel(albumId: number): Promise<string> {
  let request = albumLabels.get(albumId);
  if (!request) {
    request = deezerGet<{ label?: string }>(`/album/${albumId}`).then((album) =>
      (album?.label ?? '').trim().toLowerCase()
    );
    albumLabels.set(albumId, request);
  }
  return request;
}

/**
 * Deezer sometimes files several real artists under one id (Michael Williams 603678: a Danish
 * rapper's "Jack" EP next to a namesake's ambient and pop releases). The artist's own top songs
 * name the releases that are really theirs ("anchors"). The list counts as merged only when
 * almost nothing else shares the anchors' genre AND the newest other releases are all on other
 * labels; then only the anchors and same-genre releases on an anchor label stay. Conservative on
 * purpose: Thor Farlov (one label, mixed genres) and TopGunn (label changes) are left untouched.
 */
async function dropMergedNamesakes(artistId: number, albums: GraphAlbum[]): Promise<GraphAlbum[]> {
  if (albums.length < 6) return albums;
  const top = await deezerGet<{ data?: DeezerTrack[] }>(`/artist/${artistId}/top?limit=10`);
  const counts = new Map<number, number>();
  for (const track of top?.data ?? []) {
    const albumId = track.album?.id;
    if (albumId) counts.set(albumId, (counts.get(albumId) ?? 0) + 1);
  }
  if (counts.size === 0) return albums;
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const anchors = new Set(ranked.filter(([, n]) => n >= 2).map(([id]) => id));
  if (anchors.size === 0) anchors.add(ranked[0][0]);

  const anchorGenres = new Set(
    albums
      .filter((a) => anchors.has(a.id) && a.genreId != null && a.genreId > 0)
      .map((a) => a.genreId!)
  );
  const sameGenre = (a: GraphAlbum) => anchors.has(a.id) || (a.genreId != null && anchorGenres.has(a.genreId));
  const matching = albums.filter(sameGenre);
  if (matching.length / albums.length >= 0.25) return albums;

  const anchorLabels = new Set(
    (await Promise.all([...anchors].map(getDeezerAlbumLabel))).filter((label) => label.length > 0)
  );
  if (anchorLabels.size === 0) return albums;
  const otherLabels = await Promise.all(
    albums.filter((a) => !sameGenre(a)).slice(0, 4).map((a) => getDeezerAlbumLabel(a.id))
  );
  if (otherLabels.some((label) => !label || anchorLabels.has(label))) return albums;

  const kept: GraphAlbum[] = [];
  for (const album of matching) {
    if (anchors.has(album.id) || anchorLabels.has(await getDeezerAlbumLabel(album.id))) kept.push(album);
  }
  return kept.length > 0 ? kept : albums;
}

/** Albums matching a free-text query (search palette). Deezer's album search has no date. */
export async function searchDeezerAlbums(query: string, limit = 4): Promise<GraphAlbum[]> {
  const response = await deezerGet<{
    data?: Array<{
      id: number;
      title?: string;
      record_type?: string;
      cover_xl?: string;
      cover_big?: string;
      cover_medium?: string;
      artist?: { name?: string };
    }>;
  }>(`/search/album?q=${encodeURIComponent(query.trim())}&limit=${Math.max(limit * 2, 8)}`);
  const seen = new Set<string>();
  return (response?.data ?? [])
    .filter((a): a is typeof a & { id: number; title: string } => !!a.id && !!a.title && !!a.artist?.name)
    .map((a) => ({
      id: a.id,
      title: a.title,
      artist: a.artist?.name || '',
      recordType: ((a.record_type as GraphAlbum['recordType']) || 'album') as GraphAlbum['recordType'],
      image: a.cover_xl || a.cover_big || a.cover_medium,
    }))
    .filter((a) => {
      // Deezer lists the same record once per edition; one row is enough.
      const key = `${normalizeName(a.artist)}::${normalizeName(a.title)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}

/** Who made an album and when: the album's own record, so the artist id is proven by it (decision 010). */
export type GraphAlbumInfo = {
  artist: string;
  deezerArtistId?: number;
  appleArtistId?: number;
  releaseDate?: string;
  /** Label (Deezer) or the copyright line (Apple). */
  label?: string;
};

export async function getDeezerAlbumInfo(albumId: number): Promise<GraphAlbumInfo | undefined> {
  // Same path as getDeezerAlbumTracks: the shared Deezer GET answers both with one request.
  const album = await deezerGet<{
    artist?: { id?: number; name?: string };
    release_date?: string;
    label?: string;
  }>(`/album/${albumId}`);
  if (!album?.artist?.name) return undefined;
  return {
    artist: album.artist.name,
    deezerArtistId: album.artist.id,
    releaseDate: album.release_date,
    label: album.label?.trim() || undefined,
  };
}

export async function getDeezerAlbumTracks(albumId: number): Promise<GraphTrack[]> {
  const album = await deezerGet<{
    title?: string;
    artist?: { name?: string };
    cover_xl?: string;
    cover_big?: string;
    tracks?: {
      data?: Array<{ title?: string; duration?: number; artist?: { name?: string } }>;
    };
  }>(`/album/${albumId}`);
  if (!album) return [];

  const fallbackArtist = album.artist?.name || '';
  const cover = album.cover_xl || album.cover_big;
  return (album.tracks?.data ?? [])
    .filter((track) => !!track.title && !!(track.artist?.name || fallbackArtist))
    .map((track) => ({
      title: track.title!,
      artist: track.artist?.name || fallbackArtist,
      image: cover,
      durationSec: track.duration,
    }));
}

export async function getDeezerArtistImage(artist: string, deezerId?: number): Promise<string | undefined> {
  if (deezerId != null && Number.isFinite(deezerId)) {
    const byId = await getDeezerArtistPortraitById(deezerId);
    if (byId) return byId;
  }
  const match = await findArtist(artist, deezerId);
  if (!match) return undefined;
  return resolvePortraitAgainstTopTracks(match);
}

/** Album cover for a track — Last.fm tag charts rarely ship real artwork. */
export async function getDeezerTrackImage(title: string, artist: string): Promise<string | undefined> {
  const query = `${cleanName(artist)} ${cleanName(title)}`.trim();
  if (!query) return undefined;

  const response = await deezerGet<{ data?: DeezerTrack[] }>(
    `/search/track?q=${encodeURIComponent(query)}&limit=8`
  );
  const tracks = response?.data ?? [];
  if (tracks.length === 0) return undefined;

  const titleKey = normalizeName(title);
  const artistKey = normalizeName(artist);
  const ranked = [...tracks].sort((a, b) => {
    const aTitle = normalizeName(a.title || '') === titleKey ? 1 : 0;
    const bTitle = normalizeName(b.title || '') === titleKey ? 1 : 0;
    const aArtist = normalizeName(a.artist?.name || '') === artistKey ? 1 : 0;
    const bArtist = normalizeName(b.artist?.name || '') === artistKey ? 1 : 0;
    return bTitle + bArtist - (aTitle + aArtist) || (b.rank ?? 0) - (a.rank ?? 0);
  });

  const best = ranked[0];
  return best?.album?.cover_xl || best?.album?.cover_big;
}
