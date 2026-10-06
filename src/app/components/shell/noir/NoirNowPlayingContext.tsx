import { createContext, useContext, type ReactNode } from 'react';
import type { SearchResult } from '../../../types';
import { getPlaybackSongKey } from '../../../utils/playbackSongKey';

type NowPlaying = {
  activeSongKey: string | null;
  activeTrack: SearchResult | null;
  /** The player is running (not paused). */
  running: boolean;
  queueSource: string | null;
};

const NowPlayingContext = createContext<NowPlaying>({
  activeSongKey: null,
  activeTrack: null,
  running: false,
  queueSource: null,
});

export function NoirNowPlayingProvider({ value, children }: { value: NowPlaying; children: ReactNode }) {
  return <NowPlayingContext.Provider value={value}>{children}</NowPlayingContext.Provider>;
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function isActiveTrack(
  track: SearchResult,
  key: string | null,
  active: SearchResult | null
): boolean {
  if (key && getPlaybackSongKey(track) === key) return true;
  if (!active) return false;
  if (active.id && active.id === track.id) return true;
  return !!active.title && sameName(active.title, track.title) && sameName(active.artist, track.artist);
}

/** Whether a song row is the loaded song, and whether the player is running. */
export function useTrackMark(track: SearchResult): { active: boolean; running: boolean } {
  const { activeSongKey, activeTrack, running } = useContext(NowPlayingContext);
  const active = isActiveTrack(track, activeSongKey, activeTrack);
  return { active, running: active && running };
}

/**
 * Whether a collection (Favorites, a playlist, an artist's Popular) is the one playing:
 * the queue came from it and a song is loaded. `matchArtist` narrows Popular to this artist.
 */
export function useCollectionMark(
  source: string,
  matchArtist?: string
): { active: boolean; running: boolean; toggle: () => void } {
  const { activeTrack, running, queueSource } = useContext(NowPlayingContext);
  const active =
    !!activeTrack &&
    !!queueSource &&
    sameName(queueSource, source) &&
    (!matchArtist || activeTrack.artist.toLowerCase().includes(matchArtist.trim().toLowerCase()));
  return {
    active,
    running: active && running,
    toggle: () => window.dispatchEvent(new Event('noir-toggle-play')),
  };
}
