import type { ArtistConfidence } from '../../types';

export type ArtistIdentity = {
  canonicalName: string;
  mbid?: string;
  deezerId?: number;
  /** Apple Music artist id: decides Popular and releases when present (decision 011). */
  appleId?: number;
  channelId?: string;
  channelType?: 'topic' | 'vevo' | 'official' | 'provided';
  image?: string;
  disambiguation?: string;
  country?: string;
  tags?: string[];
  listeners?: number;
  confidence: ArtistConfidence;
  /** Present when confidence is low — user should pick one. */
  candidates?: ArtistIdentity[];
};

export type ResolveArtistInput = {
  name: string;
  channelId?: string;
  thumbnail?: string;
  isTopic?: boolean;
  mbid?: string;
  deezerId?: number;
  disambiguation?: string;
  country?: string;
  tags?: string[];
  /** Titles of songs known to be by this artist; one of them proves the Deezer id (decision 010). */
  evidenceTitles?: string[];
  /** Weaker evidence (search-result titles): tried after the user's own songs and pick. */
  hintTitles?: string[];
  appleId?: number;
  /** The card came from typing this artist's bare name: Apple's Danish catalog picks among namesakes. */
  byNameSearch?: boolean;
  /** Skip Topic-channel resolve (faster; use when prefetching Popular only). */
  skipChannelResolve?: boolean;
};

/** Stable cache / discography key preferring IDs over bare names. */
export function identityCacheKey(identity: {
  appleId?: number;
  mbid?: string;
  deezerId?: number;
  channelId?: string;
  canonicalName?: string;
  name?: string;
}): string {
  if (identity.appleId != null && Number.isFinite(identity.appleId)) return `apple:${identity.appleId}`;
  if (identity.mbid?.trim()) return `mbid:${identity.mbid.trim()}`;
  if (identity.deezerId != null && Number.isFinite(identity.deezerId)) {
    return `deezer:${identity.deezerId}`;
  }
  if (identity.channelId?.trim()) return `channel:${identity.channelId.trim()}`;
  const name = (identity.canonicalName || identity.name || '').trim().toLowerCase();
  return `name:${name}`;
}
