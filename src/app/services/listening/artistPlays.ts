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

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_WEEKS = 12;
const MAX_WEEKS = 52;

export type ArtistTimeline = {
  /** Listens per week, oldest first; the last entry is the current week. */
  weeks: number[];
  /** Start of the first week shown. */
  from: number;
  /** The history is longer than the strip (only the last year is drawn). */
  clipped: boolean;
  plays: number;
  listenedMs: number;
  firstAt: number;
  topTrack: { title: string; plays: number } | null;
  peakWeek: number;
};

/**
 * Your history with one artist as weeks (the "You and X" strip on the artist page): from the
 * week of the first listen to now, at least 12 weeks so a new favourite still reads as time, at
 * most the last 52. Skips don't count, like `artistPlays`.
 */
export function artistTimeline(
  events: ReadonlyArray<ListeningEvent>,
  artist: string,
  now = Date.now()
): ArtistTimeline | null {
  const key = normalizeName(artist);
  if (!key) return null;
  const mine = events.filter(
    (e) =>
      e.outcome !== 'skipped' &&
      e.startedAt <= now &&
      (normalizeName(e.artist) === key || normalizeName(getPrimaryArtist(e.artist)) === key)
  );
  if (mine.length === 0) return null;
  const firstAt = Math.min(...mine.map((e) => e.startedAt));
  const spanWeeks = Math.floor((now - firstAt) / WEEK_MS) + 1;
  const count = Math.min(MAX_WEEKS, Math.max(MIN_WEEKS, spanWeeks));
  const from = now - count * WEEK_MS;
  const weeks = new Array<number>(count).fill(0);
  const titles = new Map<string, { title: string; plays: number }>();
  let listenedMs = 0;
  for (const e of mine) {
    listenedMs += e.listenedMs;
    const t = normalizeName(e.title) || e.title.toLowerCase();
    const entry = titles.get(t) ?? { title: e.title, plays: 0 };
    entry.plays++;
    titles.set(t, entry);
    if (e.startedAt <= from) continue;
    weeks[Math.min(count - 1, Math.floor((e.startedAt - from) / WEEK_MS))]++;
  }
  let peakWeek = 0;
  weeks.forEach((n, i) => {
    if (n >= weeks[peakWeek]) peakWeek = i;
  });
  const top = [...titles.values()].sort((a, b) => b.plays - a.plays)[0] ?? null;
  return {
    weeks,
    from,
    clipped: spanWeeks > MAX_WEEKS,
    plays: mine.length,
    listenedMs,
    firstAt,
    topTrack: top && top.plays >= 2 ? top : null,
    peakWeek,
  };
}
