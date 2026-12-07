import { SearchResult } from '../../types';
import { fetchFromFirstSuccessfulInstance, robustFetch } from './httpClient';
import {
  isLikelyNonMusicStream,
  positiveSeconds,
  isOfficialMusicTrack,
  mapPipedSearchItems,
} from './musicStreamFilters';
import { INVIDIOUS_INSTANCES, PIPED_INSTANCES, PIPED_SEARCH_FILTERS } from './pipedInstances';
import { rankAndSortSearchResults } from './searchRanking';
import { decodeHTMLEntities } from './textHelpers';

const fetchPipedSearchOnInstance = async (
  instance: string,
  query: string,
  signal: AbortSignal
): Promise<SearchResult[]> => {
  let answered = false;
  for (const filter of PIPED_SEARCH_FILTERS) {
    const targetUrl = `${instance}/search?q=${encodeURIComponent(query)}&filter=${filter}`;
    const response = await robustFetch(targetUrl, signal, false);
    if (!response.ok) continue;
    const data = await response.json();
    answered = true;
    const items = data?.items && Array.isArray(data.items) ? data.items : [];
    const strictMusicFilter = filter !== 'music_songs';
    const mapped = mapPipedSearchItems(items, query, strictMusicFilter);
    if (mapped.length > 0) return mapped;
  }
  // The instance answered and found nothing: that is the answer ("No results"), not a failure to
  // retry on Invidious and again on Piped (which kept "No results" waiting for every fallback).
  if (answered) return [];
  throw new Error('Empty search items');
};

/** Paginated Piped video search — used for artist discography. */
export const fetchPaginatedPipedSearch = async (
  query: string,
  artistName: string,
  maxTracks: number,
  maxPages: number = 5
): Promise<SearchResult[]> => {
  let instance = PIPED_INSTANCES[0];
  try {
    instance = await fetchFromFirstSuccessfulInstance(
      PIPED_INSTANCES,
      async (inst, signal) => {
        const url = `${inst}/search?q=${encodeURIComponent(query)}&filter=videos`;
        const res = await robustFetch(url, signal, false);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return inst;
      },
      3500
    );
  } catch {
    // use default instance
  }

  const collected: SearchResult[] = [];
  let nextpage: string | null = null;
  let isFirstPage = true;

  for (let page = 0; page < maxPages && collected.length < maxTracks; page++) {
    try {
      const url = isFirstPage
        ? `${instance}/search?q=${encodeURIComponent(query)}&filter=videos`
        : nextpage
          ? `${instance}/nextpage/search?nextpage=${encodeURIComponent(nextpage)}`
          : null;

      if (!url) break;

      const response = await robustFetch(url, undefined, false);
      if (!response.ok) break;

      let data: { items?: unknown[]; nextpage?: string | null };
      try {
        data = await response.json();
      } catch {
        break;
      }

      const items = data?.items && Array.isArray(data.items) ? data.items : [];
      const mapped = mapPipedSearchItems(items, query, true).filter((t) =>
        isOfficialMusicTrack(t, artistName)
      );
      collected.push(...mapped);
      nextpage = data.nextpage || null;
      isFirstPage = false;
    } catch (pageErr) {
      console.warn(`Piped search page ${page + 1} failed for "${query}":`, pageErr);
      break;
    }
  }

  return collected;
};

let preferredPipedInstance: string | null = null;

const executeRawSearchAPI = async (
  query: string,
  limit: number = 8,
  throwOnFail = false
): Promise<SearchResult[]> => {
  if (!query.trim()) return [];

  // The instance that answered last time is asked alone first: today only one of the three
  // answers, and racing all three doubled every search's requests.
  if (preferredPipedInstance) {
    const instance = preferredPipedInstance;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const results = await fetchPipedSearchOnInstance(instance, query, controller.signal);
      return results.slice(0, limit);
    } catch {
      if (preferredPipedInstance === instance) preferredPipedInstance = null;
    } finally {
      clearTimeout(timer);
    }
  }

  try {
    const results = await fetchFromFirstSuccessfulInstance(
      PIPED_INSTANCES,
      async (instance, signal) => {
        const found = await fetchPipedSearchOnInstance(instance, query, signal);
        preferredPipedInstance = instance;
        return found;
      },
      4000
    );
    return results.slice(0, limit);
  } catch (pipedErr) {
    console.warn('All Piped instances failed search, trying Invidious:', pipedErr);
  }

  try {
    const results = await fetchFromFirstSuccessfulInstance(
      INVIDIOUS_INSTANCES,
      async (instance, signal) => {
        for (const searchType of ['music', 'video'] as const) {
          const targetUrl = `${instance}/api/v1/search?q=${encodeURIComponent(query)}&type=${searchType}`;
          const response = await robustFetch(targetUrl, signal, false);
          if (!response.ok) continue;
          const data = await response.json();
          if (!Array.isArray(data)) continue;

          const validVideos = data.filter((item: any) => {
            const videoId = item.videoId;
            const isPlayable = !item.type || item.type === 'video' || item.type === 'short';
            if (!videoId || videoId.length !== 11 || !isPlayable) return false;
            if (
              searchType === 'video' &&
              isLikelyNonMusicStream(item.title || '', item.lengthSeconds, query)
            ) {
              return false;
            }
            return true;
          });

          const mapped = validVideos.map((item: any) => ({
            id: item.videoId,
            title: decodeHTMLEntities(item.title),
            artist: decodeHTMLEntities(item.author || 'Unknown Artist'),
            thumbnail: `https://i.ytimg.com/vi/${item.videoId}/maxresdefault.jpg`,
            videoId: item.videoId,
            channelId: item.authorId,
            duration: positiveSeconds(item.lengthSeconds),
          }));

          if (mapped.length > 0) return mapped;
        }
        throw new Error('Empty search items');
      },
      4000
    );
    return results.slice(0, limit);
  } catch (invidiousErr) {
    console.warn('All Invidious instances failed search, trying single Piped fallback:', invidiousErr);
  }

  try {
    const mapped = await fetchPipedSearchOnInstance(
      PIPED_INSTANCES[0],
      query,
      new AbortController().signal
    );
    if (mapped.length > 0) return mapped.slice(0, limit);
  } catch (proxyErr) {
    console.error('All Piped/Invidious searches failed:', proxyErr);
    // Callers that can show an error state want to tell "nothing found" from "couldn't ask".
    if (throwOnFail) throw proxyErr;
  }

  return [];
};

// Results per query for five minutes, and one request per query in flight: typing "mas", deleting and
// typing it again, or the palette and the search page asking at once, cost one round trip.
const SEARCH_TTL_MS = 5 * 60 * 1000;
const SEARCH_MAX = 40;
const searchMemo = new Map<string, { at: number; results: SearchResult[] }>();
const searchInFlight = new Map<string, Promise<SearchResult[]>>();

export const executeSearchAPI = async (
  query: string,
  limit: number = 8,
  options?: { throwOnFail?: boolean }
): Promise<SearchResult[]> => {
  const key = `${query.trim().toLowerCase()}::${limit}`;
  const hit = searchMemo.get(key);
  if (hit && Date.now() - hit.at < SEARCH_TTL_MS) return hit.results;
  const pending = searchInFlight.get(key);
  if (pending) return pending;

  const run = (async () => {
    const rawResults = await executeRawSearchAPI(query, limit * 4, options?.throwOnFail);
    const ranked = rankAndSortSearchResults(rawResults, query);
    const results = ranked.filter((r) => !isLikelyNonMusicStream(r.title, undefined, query)).slice(0, limit);
    if (results.length > 0) {
      if (searchMemo.size >= SEARCH_MAX) {
        const oldest = searchMemo.keys().next().value;
        if (oldest !== undefined) searchMemo.delete(oldest);
      }
      searchMemo.set(key, { at: Date.now(), results });
    }
    return results;
  })();
  searchInFlight.set(key, run);
  try {
    return await run;
  } finally {
    searchInFlight.delete(key);
  }
};
