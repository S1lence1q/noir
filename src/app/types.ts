import type { AccentColor } from './components/themeUtils';
import type { ColorWorld } from './utils/ditherCover';

export interface SearchResult {
  id: string;
  title: string;
  artist: string;
  /** All credited artists, main first, when there is more than one (features). `artist` stays the main one. */
  credits?: string[];
  thumbnail: string;
  videoId: string;
  channelId?: string;
  audioUrl?: string;
  duration?: number;
  /** Primary genre when the source knows it (Apple charts do). */
  genre?: string;
  /** Came from a pasted link: play exactly this video, never swap it for an audio version. */
  exact?: boolean;
  /** Epoch ms when the track was added to Favorites (Library / Spotify-style). */
  favoritedAt?: number;
  /** Epoch ms when the track was added to a user playlist (set from 2026-10-06; older entries have none). */
  addedAt?: number;
  /** The release it is on (Deezer id), when the source said: the artist page's "Appears on". */
  album?: { id: number; title: string };
}

export type ArtistConfidence = 'high' | 'medium' | 'low';

export interface VerifiedArtist {
  name: string;
  thumbnail: string;
  channelId?: string;
  /** MusicBrainz / Last.fm artist id when known. */
  mbid?: string;
  /** Deezer artist id when known. */
  deezerId?: number;
  confidence?: ArtistConfidence;
  disambiguation?: string;
  country?: string;
  tags?: string[];
  isTopic?: boolean;
  listeners?: number;
  /** Songs known to be by this artist (the one playing, a search hit); they prove the identity. */
  evidenceTitles?: string[];
  /** Weaker: titles credited to this name in search results. Used after the user's own songs. */
  hintTitles?: string[];
  /** Apple Music artist id, proven by a song or picked by the user (decision 011). */
  appleId?: number;
  /** Opened from typing the artist's bare name in search (see ResolveArtistInput). */
  byNameSearch?: boolean;
}
export interface LyricLine {
  time: number;
  text: string;
}

export interface Playlist {
  id: string;
  name: string;
  description: string;
  tracks: SearchResult[];
  thumbnail: string;
  accent: AccentColor | 'ember';
  /** Optional dither world (mixes). Falls back to hash of id. */
  coverWorld?: ColorWorld;
  /** Albums / releases: what kind of release this is, for the page kicker. */
  recordType?: 'album' | 'single' | 'ep' | 'compile';
  /** Albums: the catalog id, so the page can show who made it, when, and more by them. */
  album?: { id: number; source?: 'apple' };
}
