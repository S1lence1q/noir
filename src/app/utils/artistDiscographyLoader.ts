import { fetchArtistDiscography } from './apiUtils';
import { getDiscographyCache, setDiscographyCache } from './discographyCache';
import {
  identityCacheKey,
  resolveArtistIdentity,
  type ArtistIdentity,
} from '../services/artistIdentity';
import {
  getArtistAlbums,
  getArtistTopTracks,
  getSimilarArtists,
  getTrackImage,
  type GraphTrack,
} from '../services/musicGraph';
import { getDeezerAlbumTracks, getDeezerArtistAlbums, getDeezerArtistTopTracks } from '../services/musicGraph/deezer';
import { getAppleArtistSongs } from '../services/musicGraph/apple';
import { graphTrackToSearchResult } from '../services/discover/discoverFeed';
import { normalizeName } from '../services/musicGraph/normalize';
import { displayArtistName } from './stringUtils';
import { hasRealArtwork } from './artwork';
import type { SearchResult } from '../types';

function trackKey(track: SearchResult): string {
  return `${normalizeName(track.artist)}::${normalizeName(track.title)}`;
}

function titlesLooselyMatch(a: string, b: string): boolean {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}

/** Prefer playable (videoId) rows when merging Popular + discography; keep any real cover. */
export function mergeArtistTrackLists(
  preferred: SearchResult[],
  incoming: SearchResult[]
): SearchResult[] {
  const map = new Map<string, SearchResult>();
  for (const track of preferred) {
    map.set(trackKey(track), track);
  }
  for (const track of incoming) {
    const key = trackKey(track);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, track);
      continue;
    }
    const preferredThumb = hasRealArtwork(existing.thumbnail)
      ? existing.thumbnail
      : hasRealArtwork(track.thumbnail)
        ? track.thumbnail
        : existing.thumbnail?.trim() || track.thumbnail?.trim() || '';
    if (!existing.videoId && track.videoId) {
      map.set(key, { ...existing, ...track, thumbnail: preferredThumb || track.thumbnail?.trim() || '' });
    } else if (!hasRealArtwork(existing.thumbnail) && hasRealArtwork(track.thumbnail)) {
      map.set(key, { ...existing, thumbnail: track.thumbnail });
    }
  }
  const preferredKeys = new Set(preferred.map(trackKey));
  const head = preferred.map((track) => map.get(trackKey(track))!).filter(Boolean);
  const tail = [...map.values()].filter((track) => !preferredKeys.has(trackKey(track)));
  return [...head, ...tail];
}

export type DiscographyPeek = {
  tracks: SearchResult[];
  stale: boolean;
  channelId?: string;
};

export const peekCachedDiscographyEntry = (
  identityOrName: string,
  options?: { allowStale?: boolean; artistName?: string }
): DiscographyPeek | null => {
  const entry = getDiscographyCache(identityOrName, {
    allowStale: options?.allowStale ?? true,
    artistName: options?.artistName,
  });
  if (!entry?.tracks?.length) return null;
  return {
    tracks: entry.tracks,
    stale: entry.stale,
    channelId: entry.channelId || undefined,
  };
};

export type LoadDiscographyOptions = {
  limit?: number;
  channelId?: string;
  channelType?: 'topic' | 'vevo' | 'official' | 'provided';
  identity?: Pick<ArtistIdentity, 'appleId' | 'mbid' | 'deezerId' | 'channelId' | 'canonicalName'>;
  /** When true, return stale cache immediately without fetching (caller refreshes). */
  skipFetchIfFresh?: boolean;
};

/** Returns cached tracks or fetches, writes cache, then returns tracks. */
export const loadArtistDiscographyWithCache = async (
  artistName: string,
  limitOrOptions: number | LoadDiscographyOptions = 120,
  channelIdHint?: string
): Promise<SearchResult[]> => {
  const options: LoadDiscographyOptions =
    typeof limitOrOptions === 'number'
      ? { limit: limitOrOptions, channelId: channelIdHint }
      : { ...limitOrOptions, channelId: limitOrOptions.channelId || channelIdHint };

  const limit = options.limit ?? 120;
  const identityKey = options.identity
    ? identityCacheKey(options.identity)
    : identityCacheKey({ canonicalName: artistName, channelId: options.channelId });

  const cached = peekCachedDiscographyEntry(identityKey, {
    allowStale: true,
    artistName,
  });
  if (cached && !cached.stale && options.skipFetchIfFresh !== false) {
    return cached.tracks;
  }

  // An Apple id keeps namesakes apart even where Deezer merges them (decision 011).
  const appleId = options.identity?.appleId;
  if (appleId != null) {
    const graph = await getAppleArtistSongs(appleId, displayArtistName(artistName), Math.min(limit, 100));
    const tracks = graph.map((track) => graphTrackToSearchResult(track, `apple:${appleId}`));
    if (tracks.length > 0) {
      setDiscographyCache(identityKey, tracks, options.identity?.channelId || '', 'provided', artistName);
      return tracks;
    }
    return cached?.tracks || [];
  }

  // With a proven Deezer id the whole list comes from that exact artist (decision 010, step 4).
  // A YouTube search by name mixes in namesakes and uploaders; YouTube only finds audio at play time.
  const deezerId = options.identity?.deezerId;
  if (deezerId != null) {
    const lookupName = displayArtistName(artistName);
    const graph = await loadDeezerIdPopular(lookupName, Math.min(limit, 100), deezerId);
    const tracks = graph.map((track) => graphTrackToSearchResult(track, `deezer:${deezerId}`));
    if (tracks.length > 0) {
      setDiscographyCache(identityKey, tracks, options.identity?.channelId || '', 'provided', artistName);
      return tracks;
    }
    return cached?.tracks || [];
  }

  const { tracks, topicResult } = await fetchArtistDiscography(artistName, limit, {
    channelId: options.channelId || options.identity?.channelId,
    channelType: options.channelType,
  });

  if (tracks.length > 0) {
    const resolvedChannelId =
      topicResult?.channelId || options.channelId || options.identity?.channelId || '';
    const resolvedType = (topicResult?.type ?? options.channelType ?? 'provided') as
      | 'topic'
      | 'vevo'
      | 'official'
      | 'provided';
    setDiscographyCache(identityKey, tracks, resolvedChannelId, resolvedType, artistName);
  }
  return tracks.length > 0 ? tracks : cached?.tracks || [];
};

/** Deezer's top tracks for one artist id; small artists have none, so use their newest album. */
async function loadDeezerIdPopular(name: string, limit: number, deezerId: number): Promise<GraphTrack[]> {
  try {
    const tops = await getDeezerArtistTopTracks(name, limit, deezerId);
    if (tops.length > 0) return tops;
    const albums = await getDeezerArtistAlbums(name, deezerId, 6);
    const collected: GraphTrack[] = [];
    for (const album of albums) {
      collected.push(...(await getDeezerAlbumTracks(album.id)));
      if (collected.length >= limit) break;
    }
    return collected.slice(0, limit);
  } catch {
    // fall back to Last.fm
  }
  return [];
}

/** Fast Popular list from Last.fm/Deezer — enrich missing art via Deezer covers. */
export async function loadArtistPopularTracks(
  artistName: string,
  limit = 10,
  deezerId?: number,
  appleId?: number
): Promise<SearchResult[]> {
  const lookupName = displayArtistName(artistName);
  if (appleId != null) {
    // Decision 011: Apple's song order for that exact artist; covers come with it.
    const songs = await getAppleArtistSongs(appleId, lookupName, limit).catch(() => []);
    if (songs.length > 0) {
      return songs.map((track) => graphTrackToSearchResult(track, `popular:apple:${appleId}`));
    }
  }
  // Last.fm answers by name, so namesakes get merged ("MAS" the Danish rapper vs an ambient act).
  // With a resolved Deezer id, Popular comes from that exact artist; Last.fm is the fallback.
  const byId = deezerId != null ? await loadDeezerIdPopular(lookupName, limit, deezerId) : [];
  const tracks = byId.length > 0 ? byId : await getArtistTopTracks(lookupName, limit);

  // Last.fm tops rarely ship real artwork; overlay Deezer album covers by title, then per-track search.
  let deezerTops: GraphTrack[] = [];
  if (tracks.some((track) => !hasRealArtwork(track.image))) {
    try {
      deezerTops = await getDeezerArtistTopTracks(lookupName, Math.max(limit, 25), deezerId);
    } catch {
      // optional
    }
  }

  const withArt = await Promise.all(
    tracks.map(async (track) => {
      if (hasRealArtwork(track.image)) return track;
      const exact = deezerTops.find(
        (candidate) =>
          hasRealArtwork(candidate.image) &&
          normalizeName(candidate.title) === (normalizeName(track.title) || track.title.toLowerCase())
      );
      const loose =
        exact ||
        deezerTops.find(
          (candidate) => hasRealArtwork(candidate.image) && titlesLooselyMatch(candidate.title, track.title)
        );
      if (loose?.image) {
        return { ...track, image: loose.image, durationSec: track.durationSec ?? loose.durationSec };
      }
      try {
        const image = await getTrackImage(track.title, track.artist || lookupName);
        return image ? { ...track, image } : track;
      } catch {
        return track;
      }
    })
  );

  return withArt.map((track) => {
    const result = graphTrackToSearchResult(track, `popular:${normalizeName(lookupName)}`);
    return {
      ...result,
      artist: displayArtistName(result.artist || lookupName),
    };
  });
}

const prefetchInFlight = new Set<string>();

/** Warm identity + Popular + discography cache without opening the profile. */
export async function prefetchArtistProfile(input: {
  name: string;
  channelId?: string;
  isTopic?: boolean;
  mbid?: string;
  deezerId?: number;
  evidenceTitles?: string[];
  hintTitles?: string[];
  byNameSearch?: boolean;
}): Promise<void> {
  const key = input.name.trim().toLowerCase();
  if (!key || prefetchInFlight.has(key)) return;
  prefetchInFlight.add(key);
  try {
    const identity = await resolveArtistIdentity({
      name: input.name,
      channelId: input.channelId,
      isTopic: input.isTopic,
      mbid: input.mbid,
      deezerId: input.deezerId,
      evidenceTitles: input.evidenceTitles,
      hintTitles: input.hintTitles,
      byNameSearch: input.byNameSearch,
      // Same question the profile asks on open, so the open reuses this answer (resolveArtistIdentity memo).
      skipChannelResolve: true,
    });
    const profileName = identity.canonicalName || input.name;
    await Promise.all([
      // What the page asks for on open (same keys as NoirArtistView): releases and Fans also like.
      getArtistAlbums(displayArtistName(profileName), identity.deezerId, 50, identity.appleId).catch(() => []),
      getSimilarArtists(displayArtistName(profileName), 10, identity.deezerId).catch(() => []),
      loadArtistPopularTracks(profileName, 10, identity.deezerId, identity.appleId),
      loadArtistDiscographyWithCache(identity.canonicalName || input.name, {
        limit: 40,
        channelId: identity.channelId || input.channelId,
        channelType: identity.channelType,
        identity,
      }),
    ]);
  } catch (error) {
    console.warn('[artist] Prefetch failed', error);
  } finally {
    prefetchInFlight.delete(key);
  }
}
