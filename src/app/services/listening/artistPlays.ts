import type { ListeningEvent } from './eventsStore';
import { normalizeName } from '../musicGraph/normalize';
import { getPrimaryArtist } from '../../utils/stringUtils';

export type ArtistPlays = { plays: number; since: number };

/** Your own history with one artist: listens (skips don't count) and the first one. Null when none. */
export function artistPlays(events: ReadonlyArray<ListeningEvent>, artist: string): ArtistPlays | null {
  const key = normalizeName(artist);
  if (!key) return null;
  let plays = 0;
  let since = Infinity;
  for (const event of events) {
    if (event.outcome === 'skipped') continue;
    if (normalizeName(event.artist) !== key && normalizeName(getPrimaryArtist(event.artist)) !== key) continue;
    plays += 1;
    since = Math.min(since, event.startedAt);
  }
  return plays > 0 ? { plays, since } : null;
}
