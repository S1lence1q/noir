import { useEffect, useState } from 'react';
import type { SearchResult } from '../types';
import { getListeningEvents } from '../services/listening/eventsStore';
import { songKey } from './librarySearch';

/** Favorites and user playlists sort the same way; Custom (your own drag order) only exists on playlists. */
export type CollectionSort = 'custom' | 'recent' | 'title' | 'artist';

const byText = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' });

/** `addedAt` reads the date column; entries without one keep their stored order, newest last. */
export function sortCollection(
  tracks: SearchResult[],
  sort: CollectionSort,
  addedAt: (track: SearchResult) => number | undefined
): SearchResult[] {
  if (sort === 'custom') return tracks;
  const indexed = tracks.map((track, index) => ({ track, index }));
  if (sort === 'title') indexed.sort((a, b) => byText(a.track.title, b.track.title));
  else if (sort === 'artist')
    indexed.sort((a, b) => byText(a.track.artist, b.track.artist) || byText(a.track.title, b.track.title));
  else indexed.sort((a, b) => (addedAt(b.track) ?? 0) - (addedAt(a.track) ?? 0) || b.index - a.index);
  return indexed.map(({ track }) => track);
}

/**
 * Durations you already know from listening (most saved songs carry none: chart and mix entries
 * resolve their stream only at play time). Keyed by artist::title; loaded once per session.
 */
let known: Promise<Map<string, number>> | null = null;

function loadKnownDurations(): Promise<Map<string, number>> {
  known ??= getListeningEvents()
    .then((events) => {
      const map = new Map<string, number>();
      for (const event of events) {
        if (event.durationMs && event.durationMs > 0) map.set(songKey(event), Math.round(event.durationMs / 1000));
      }
      return map;
    })
    .catch(() => new Map());
  return known;
}

export function useKnownDurations(): Map<string, number> {
  const [map, setMap] = useState<Map<string, number>>(() => new Map());
  useEffect(() => {
    let active = true;
    void loadKnownDurations().then((next) => active && setMap(next));
    return () => {
      active = false;
    };
  }, []);
  return map;
}

/** The track with a duration filled in from listening, when it has none of its own. */
export function withKnownDuration(track: SearchResult, durations: Map<string, number>): SearchResult {
  if (track.duration) return track;
  const seconds = durations.get(songKey(track));
  return seconds ? { ...track, duration: seconds } : track;
}
