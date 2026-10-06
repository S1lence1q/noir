import type { SearchResult } from '../../types';
import { getDeezerTrackById } from '../../services/musicGraph/deezer';
import { robustFetch } from './httpClient';
import { extractYouTubeVideoId, resolveUrlToSearchResult } from './videoMetadata';

/**
 * What a pasted link means (decision 007):
 * - `track`: a song we can name (YouTube plays exactly that video; Apple Music and Deezer give title +
 *   artist and play through the normal stream lookup).
 * - `search`: the link only names the song (Spotify gives no artist without a login): search for it.
 * - `unsupported`: not a song link.
 */
export type LinkResolution =
  | { kind: 'track'; track: SearchResult }
  | { kind: 'search'; query: string }
  | { kind: 'unsupported'; reason: UnsupportedReason };

/** `album`: a collection or artist, not one song. `short-link`: a redirect a browser can't read. */
export type UnsupportedReason = 'not-a-song' | 'album' | 'short-link';
const unsupported = (reason: UnsupportedReason): LinkResolution => ({ kind: 'unsupported', reason });
const isCollectionPath = (path: string) => /\/(album|playlist|artist|show|episode|podcast|station)\b/.test(path);

const host = (url: URL, ...names: string[]) => names.some((n) => url.hostname === n || url.hostname.endsWith(`.${n}`));

async function appleTrack(url: URL): Promise<SearchResult | null> {
  // …/album/<slug>/<albumId>?i=<trackId>   or   …/song/<slug>/<trackId>
  const country = url.pathname.split('/').filter(Boolean)[0]?.toLowerCase() ?? 'us';
  const song = url.pathname.match(/\/song\/[^/]+\/(\d+)/)?.[1];
  const id = url.searchParams.get('i') ?? song;
  if (!id || !/^\d+$/.test(id)) return null;
  const response = await robustFetch(
    `https://itunes.apple.com/lookup?${new URLSearchParams({ id, country: /^[a-z]{2}$/.test(country) ? country : 'us' })}`
  );
  const data = (await response.json()) as {
    results?: { wrapperType?: string; trackName?: string; artistName?: string; artworkUrl100?: string }[];
  };
  const hit = data.results?.find((r) => r.wrapperType === 'track' && r.trackName && r.artistName);
  if (!hit?.trackName || !hit.artistName) return null;
  return {
    id: `link:apple:${id}`,
    title: hit.trackName,
    artist: hit.artistName,
    thumbnail: hit.artworkUrl100?.replace('100x100bb', '600x600bb') ?? '',
    videoId: '',
  };
}

async function deezerTrack(url: URL): Promise<SearchResult | null> {
  const id = url.pathname.match(/\/track\/(\d+)/)?.[1];
  if (!id) return null;
  const track = await getDeezerTrackById(Number(id));
  if (!track) return null;
  return { id: `link:deezer:${id}`, title: track.title, artist: track.artist, thumbnail: track.image ?? '', videoId: '' };
}

async function spotifyTitle(url: URL): Promise<string | null> {
  if (!/^\/(?:intl-[a-z]+\/)?track\/[A-Za-z0-9]+/.test(url.pathname)) return null;
  const clean = `https://open.spotify.com${url.pathname.replace(/^\/intl-[a-z]+/, '')}`;
  const response = await robustFetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(clean)}`);
  const data = (await response.json()) as { title?: string };
  return data.title?.trim() || null;
}

export async function resolveLink(raw: string): Promise<LinkResolution> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return unsupported('not-a-song');
  }

  if (extractYouTubeVideoId(url.href)) {
    return { kind: 'track', track: await resolveUrlToSearchResult(url.href) };
  }
  if (host(url, 'link.deezer.com', 'deezer.page.link', 'spotify.link', 'spoti.fi')) return unsupported('short-link');
  if (host(url, 'music.apple.com')) {
    const track = await appleTrack(url);
    if (track) return { kind: 'track', track };
    return unsupported(isCollectionPath(url.pathname) ? 'album' : 'not-a-song');
  }
  if (host(url, 'deezer.com')) {
    const track = await deezerTrack(url);
    if (track) return { kind: 'track', track };
    return unsupported(isCollectionPath(url.pathname) ? 'album' : 'not-a-song');
  }
  if (host(url, 'spotify.com')) {
    const title = await spotifyTitle(url);
    if (title) return { kind: 'search', query: title };
    return unsupported(isCollectionPath(url.pathname) ? 'album' : 'not-a-song');
  }
  return unsupported('not-a-song');
}
