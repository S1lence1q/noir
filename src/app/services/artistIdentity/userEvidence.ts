import { getListeningEvents } from '../listening/eventsStore';
import { normalizeName } from '../musicGraph/normalize';
import { NOIR_STORAGE_KEYS, readJsonStorage } from '../../utils/noirStorage';
import type { Playlist, SearchResult } from '../../types';

/**
 * The user's own songs credited to this name (history, Favorites, playlists), most played first.
 * Decision 010 rule 3: what you listen to says which namesake you mean.
 */
export async function userTitlesForArtist(name: string, limit = 4): Promise<string[]> {
  const wanted = normalizeName(name);
  if (!wanted) return [];
  const counts = new Map<string, number>();
  const credited = (artist?: string, credits?: string[]) =>
    normalizeName(artist ?? '') === wanted || !!credits?.some((c) => normalizeName(c) === wanted);
  const add = (title: string | undefined, weight: number) => {
    const t = title?.trim();
    if (t) counts.set(t, (counts.get(t) ?? 0) + weight);
  };

  try {
    for (const event of await getListeningEvents()) {
      if (credited(event.artist)) add(event.title, 1);
    }
  } catch {
    // no history store: favourites and playlists still count
  }
  const favorites = readJsonStorage<SearchResult[]>(NOIR_STORAGE_KEYS.favorites, []);
  for (const track of favorites) if (credited(track.artist, track.credits)) add(track.title, 5);
  const playlists = readJsonStorage<Playlist[]>(NOIR_STORAGE_KEYS.playlists, []);
  for (const list of playlists) {
    for (const track of list.tracks ?? []) if (credited(track.artist, track.credits)) add(track.title, 3);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([title]) => title);
}

type ArtistPick = { appleId?: number; deezerId?: number; name: string };
const PICKS_KEY = 'noir_artist_picks_v1';

/** "Not this artist?" choice for a name: used whenever no song says otherwise. */
export function getArtistPick(name: string): ArtistPick | null {
  const picks = readJsonStorage<Record<string, ArtistPick>>(PICKS_KEY, {});
  return picks[normalizeName(name)] ?? null;
}

export function setArtistPick(name: string, pick: ArtistPick): void {
  try {
    const picks = readJsonStorage<Record<string, ArtistPick>>(PICKS_KEY, {});
    picks[normalizeName(name)] = pick;
    localStorage.setItem(PICKS_KEY, JSON.stringify(picks));
  } catch {
    // storage full: the pick holds for this visit only
  }
}
