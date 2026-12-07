import { getGraphCache, setGraphCache } from './cache';
import type { GraphAlbumInfo } from './deezer';
import {
  getDeezerAlbumInfo,
  getDeezerAlbumTracks,
  getDeezerArtistAlbums,
  getDeezerArtistImage,
  getDeezerArtistRadio,
  getDeezerArtistTopTracks,
  getDeezerNewReleases,
  getDeezerRelatedArtists,
  getDeezerTrackImage,
  searchDeezerAlbums,
  searchDeezerArtists,
  type GraphAlbum,
} from './deezer';
import {
  getLastFmArtistBio,
  getLastFmArtistInfo,
  getLastFmArtistTags,
  getLastFmArtistTopTracks,
  getLastFmSimilarArtists,
  getLastFmSimilarTracks,
  getLastFmTagTopTracks,
  getLastFmTrackImage,
} from './lastfm';
import { getAppleAlbumInfo, getAppleAlbumTracks, getAppleArtistAlbums } from './apple';
import { getWikipediaArtistSummary } from './wikipedia';
import { normalizeName } from './normalize';

export type GraphArtist = {
  name: string;
  /** Deezer's own id for this artist (related list) — opens the profile without a name lookup. */
  deezerId?: number;
  mbid?: string;
  image?: string;
  listeners?: number;
  match?: number;
};

export type GraphTrack = {
  title: string;
  artist: string;
  /** All credited artists, main first, when there is more than one (features). */
  credits?: string[];
  mbid?: string;
  artistMbid?: string;
  image?: string;
  listeners?: number;
  /** Seconds, when known (Deezer). */
  durationSec?: number;
  /** The release the song is on, when the source says (Deezer top lists). */
  album?: { id: number; title: string };
};

export type GraphRelease = {
  title: string;
  artist: string;
  releaseDate: string;
  image?: string;
  deezerId?: number;
};

export type { GraphAlbum };
export type { GraphAlbumInfo } from './deezer';

export type ArtistBio = {
  text: string;
  source: 'lastfm' | 'wikipedia';
};

const DAY_MS = 24 * 60 * 60 * 1000;
const TTL = {
  similar: 7 * DAY_MS,
  tags: 30 * DAY_MS,
  releases: DAY_MS,
  info: 30 * DAY_MS,
  image: 30 * DAY_MS,
};

const EMPTY_TTL_MS = 10 * 60 * 1000;

const inFlight = new Map<string, Promise<unknown>>();
const loggedCacheFailures = new Set<string>();

function logCacheFailure(key: string, error: unknown) {
  if (loggedCacheFailures.has(key)) return;
  loggedCacheFailures.add(key);
  console.warn(`[musicGraph] Cache failed for ${key}`, error);
}

function requestCached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  fallback: T
): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;

  const request = (async () => {
    try {
      const cached = await getGraphCache<T>(key);
      if (cached !== null) return cached;
    } catch (error) {
      logCacheFailure(key, error);
    }

    const value = await loader();
    // Failures and a missing key also come back empty; don't pin those for days.
    const isEmpty = value === undefined || value === null || (Array.isArray(value) && value.length === 0);
    try {
      await setGraphCache(key, value, isEmpty ? EMPTY_TTL_MS : ttlMs);
    } catch (error) {
      logCacheFailure(key, error);
    }
    return value;
  })().catch(() => fallback);

  inFlight.set(key, request);
  void request.then(
    () => {
      if (inFlight.get(key) === request) inFlight.delete(key);
    },
    () => {
      if (inFlight.get(key) === request) inFlight.delete(key);
    }
  );
  return request;
}

function artistKey(artist: string) {
  return normalizeName(artist) || artist.trim().toLowerCase();
}

export function getSimilarArtists(
  artist: string,
  limit = 12,
  deezerId?: number
): Promise<GraphArtist[]> {
  const idPart = deezerId ? `:id:${deezerId}` : '';
  const key = `similar-artists-v3:${artistKey(artist)}${idPart}:${limit}`;
  return requestCached(key, TTL.similar, async () => {
    const deezerRelated = await getDeezerRelatedArtists(artist, limit, deezerId);
    // With a proven id, Last.fm (searched by name) would list a namesake's neighbours (Mas → ambient
    // acts). A small act then shows "Worked with" from its own songs instead.
    if (deezerRelated.length >= 3 || deezerId != null) {
      return deezerRelated;
    }
    const lastFmResult = await getLastFmSimilarArtists(artist, limit);
    return lastFmResult.length > 0 ? lastFmResult : deezerRelated;
  }, []);
}

export function getSimilarTracks(
  title: string,
  artist: string,
  limit = 30
): Promise<GraphTrack[]> {
  const key = `similar-tracks:${artistKey(artist)}:${artistKey(title)}:${limit}`;
  return requestCached(
    key,
    TTL.similar,
    () => getLastFmSimilarTracks(title, artist, limit),
    []
  );
}

export function getArtistTags(artist: string): Promise<string[]> {
  return requestCached(`artist-tags:${artistKey(artist)}`, TTL.tags, () => getLastFmArtistTags(artist), []);
}

export function getArtistTopTracks(artist: string, limit = 10): Promise<GraphTrack[]> {
  const key = `artist-top-tracks:${artistKey(artist)}:${limit}`;
  return requestCached(key, TTL.similar, async () => {
    const lastFmTracks = await getLastFmArtistTopTracks(artist, limit);
    return lastFmTracks.length > 0 ? lastFmTracks : getDeezerArtistTopTracks(artist, limit);
  }, []);
}

export function getArtistInfo(
  artist: string
): Promise<{ name: string; mbid?: string; image?: string; listeners?: number } | undefined> {
  return requestCached(`artist-info:${artistKey(artist)}`, TTL.info, () => getLastFmArtistInfo(artist), undefined);
}

export function getArtistBio(artist: string): Promise<ArtistBio | undefined> {
  return requestCached(
    `artist-bio-v2:${artistKey(artist)}`,
    TTL.info,
    async () => {
      const lastFmBio = await getLastFmArtistBio(artist);
      if (lastFmBio) {
        return { text: lastFmBio, source: 'lastfm' };
      }
      const wikiBio = await getWikipediaArtistSummary(artist);
      if (wikiBio) {
        return { text: wikiBio, source: 'wikipedia' };
      }
      return undefined;
    },
    undefined
  );
}

export function getArtistRadio(artist: string): Promise<GraphTrack[]> {
  return requestCached(`artist-radio:${artistKey(artist)}`, TTL.similar, () => getDeezerArtistRadio(artist), []);
}

export function getNewReleases(artist: string, days = 30): Promise<GraphRelease[]> {
  return requestCached(
    `new-releases:${artistKey(artist)}:${days}`,
    TTL.releases,
    () => getDeezerNewReleases(artist, days),
    []
  );
}

export function getArtistImage(artist: string, deezerId?: number): Promise<string | undefined> {
  const key =
    deezerId != null && Number.isFinite(deezerId)
      ? `artist-image-v2:deezer:${deezerId}`
      : `artist-image-v2:${artistKey(artist)}`;
  return requestCached(
    key,
    TTL.image,
    async () => {
      const fromDeezer = await getDeezerArtistImage(artist, deezerId);
      if (fromDeezer) return fromDeezer;
      const info = await getLastFmArtistInfo(artist);
      return info?.image;
    },
    undefined
  );
}

export function getTrackImage(title: string, artist: string): Promise<string | undefined> {
  const key = `track-image:${artistKey(artist)}:${artistKey(title)}`;
  return requestCached(
    key,
    TTL.image,
    async () => {
      const fromDeezer = await getDeezerTrackImage(title, artist);
      if (fromDeezer) return fromDeezer;
      const fromLastFm = await getLastFmTrackImage(title, artist);
      if (fromLastFm) return fromLastFm;
      const info = await getLastFmArtistInfo(artist);
      return info?.image;
    },
    undefined
  );
}

export function getTagTopTracks(tag: string, limit = 20): Promise<GraphTrack[]> {
  const key = `tag-top-tracks:${artistKey(tag)}:${limit}`;
  return requestCached(key, TTL.similar, () => getLastFmTagTopTracks(tag, limit), []);
}

export function getAlbumTracks(albumId: number, source?: 'apple'): Promise<GraphTrack[]> {
  if (source === 'apple') {
    return requestCached(`apple-album-tracks:${albumId}`, TTL.releases, () => getAppleAlbumTracks(albumId), []);
  }
  return requestCached(`album-tracks:${albumId}`, TTL.releases, () => getDeezerAlbumTracks(albumId), []);
}

/**
 * The Deezer artist with exactly this name, in Deezer's spelling ("Tv-2" → "TV-2"); undefined when
 * the name is no artist there (Last.fm "similar artists" include albums and songs). Cached like the
 * rest of the graph; a miss is kept only briefly, since a failed request looks the same.
 */
/** Album artist (with the catalog's id), release date and label, for the album page. */
export function getAlbumInfo(albumId: number, source?: 'apple'): Promise<GraphAlbumInfo | undefined> {
  if (source === 'apple') {
    return requestCached(`apple-album-info:${albumId}`, TTL.releases, () => getAppleAlbumInfo(albumId), undefined);
  }
  return requestCached(`album-info:${albumId}`, TTL.releases, () => getDeezerAlbumInfo(albumId), undefined);
}

export function getCanonicalArtist(name: string): Promise<{ name: string; image?: string } | undefined> {
  return requestCached(
    `canonical-artist:${artistKey(name)}`,
    TTL.info,
    async () => {
      const match = (await searchDeezerArtists(name, 5)).find((m) => m.exactName);
      return match ? { name: match.name, image: match.image } : undefined;
    },
    undefined
  );
}

export function searchAlbums(query: string, limit = 4): Promise<GraphAlbum[]> {
  return requestCached(`album-search:${artistKey(query)}:${limit}`, TTL.releases, () => searchDeezerAlbums(query, limit), []);
}

export function getArtistAlbums(
  artist: string,
  deezerId?: number,
  limit = 50,
  appleId?: number
): Promise<GraphAlbum[]> {
  // Decision 011: an Apple id lists only that artist's own releases, never a merged namesake's.
  if (appleId != null) {
    return requestCached(`apple-artist-albums-v1:${appleId}:${limit}`, TTL.releases, () => getAppleArtistAlbums(appleId, limit), []);
  }
  const idPart = deezerId ? `:id:${deezerId}` : '';
  const key = `artist-albums-v4:${artistKey(artist)}${idPart}:${limit}`;
  return requestCached(
    key,
    TTL.releases,
    () => getDeezerArtistAlbums(artist, deezerId, limit),
    []
  );
}

declare global {
  interface Window {
    __noirGraph?: {
      getSimilarArtists: typeof getSimilarArtists;
      getSimilarTracks: typeof getSimilarTracks;
      getArtistTags: typeof getArtistTags;
      getArtistTopTracks: typeof getArtistTopTracks;
      getArtistInfo: typeof getArtistInfo;
      getArtistBio: typeof getArtistBio;
      getArtistRadio: typeof getArtistRadio;
      getNewReleases: typeof getNewReleases;
      getArtistImage: typeof getArtistImage;
      getTrackImage: typeof getTrackImage;
      getTagTopTracks: typeof getTagTopTracks;
      getAlbumTracks: typeof getAlbumTracks;
    };
  }
}

if (typeof window !== 'undefined' && import.meta.env.DEV) {
  window.__noirGraph = {
    getSimilarArtists,
    getSimilarTracks,
    getArtistTags,
    getArtistTopTracks,
    getArtistInfo,
    getArtistBio,
    getArtistRadio,
    getNewReleases,
    getArtistImage,
    getTrackImage,
    getTagTopTracks,
    getAlbumTracks,
  };
}
