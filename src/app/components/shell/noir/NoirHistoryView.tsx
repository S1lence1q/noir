import { useEffect, useMemo, useRef, useState } from 'react';
import type { SearchResult } from '../../../types';
import { strings } from '../../../constants/strings';
import { getListeningEvents, type ListeningEvent } from '../../../services/listening/eventsStore';
import { normalizeName } from '../../../services/musicGraph/normalize';
import { isTrackFavorite } from '../../../utils/favoriteUtils';
import { hasRealArtwork } from '../../../utils/artwork';
import { getTrackImage } from '../../../services/musicGraph';
import { NoirSongRow } from './NoirSongRow';
import { NoirHistoryHero } from './NoirHistoryHero';
import { NoirHistoryEmpty } from './NoirHistoryEmpty';
import { Play } from 'lucide-react';

type NoirHistoryViewProps = {
  favorites: SearchResult[];
  recentTracks: SearchResult[];
  onPlayPlaylist: (tracks: SearchResult[], label?: string, startIndex?: number) => void;
  onAddToQueue: (song: SearchResult) => void;
  onPlayNext?: (song: SearchResult) => void;
  onToggleFavorite: (song: SearchResult) => void;
};

/** A listen counts once it played this long (skips of a few seconds aren't history). */
const MIN_LISTEN_MS = 20_000;
const PAGE = 120;
const SKELETON_ROWS = 6;

const trackKey = (title: string, artist: string) => `${normalizeName(artist)}::${normalizeName(title)}`;

/** Covers looked up for listens saved without one: a few at a time, cached by the music graph. */
const LOOKUP_CONCURRENCY = 4;
/** Last.fm's "no image" star — not a cover. */
const LASTFM_PLACEHOLDER = '2a96cbd8b46e442fc41c2b86b821562f';

function dayLabel(ts: number, now = new Date()): string {
  const d = new Date(ts);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (diffDays === 0) return strings.library.historyToday;
  if (diffDays === 1) return strings.library.historyYesterday;
  if (diffDays < 7) return d.toLocaleDateString('en-GB', { weekday: 'long' });
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

/**
 * Library › History (D5): every listen, newest first, grouped by day. Rows play from that day
 * onward, like a playlist. Artwork: what the app already knows (recents, favorites), else the
 * cover saved with the listen, else a lookup by artist + title (skeleton until it answers, D3).
 */
export function NoirHistoryView({
  favorites,
  recentTracks,
  onPlayPlaylist,
  onAddToQueue,
  onPlayNext,
  onToggleFavorite,
}: NoirHistoryViewProps) {
  const [events, setEvents] = useState<ListeningEvent[] | null>(null);
  const [limit, setLimit] = useState(PAGE);
  /** Looked-up covers by track key; null = looked up, none found. */
  const [lookedUp, setLookedUp] = useState<Record<string, string | null>>({});
  const lookupStarted = useRef(new Set<string>());
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true; // StrictMode runs this twice
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void getListeningEvents()
      .then((all) => {
        if (cancelled) return;
        setEvents(
          all
            .filter((e) => e.source !== 'seed' && e.listenedMs >= MIN_LISTEN_MS && e.title && e.artist)
            .sort((a, b) => b.startedAt - a.startedAt)
        );
      })
      .catch(() => !cancelled && setEvents([]));
    return () => {
      cancelled = true;
    };
  }, []);

  // What the app already knows about a song (artwork, stream id) by artist + title.
  const known = useMemo(() => {
    const map = new Map<string, SearchResult>();
    for (const track of [...favorites, ...recentTracks]) map.set(trackKey(track.title, track.artist), track);
    return map;
  }, [favorites, recentTracks]);

  // The newest cover / stream saved with any listen of each song.
  const eventMedia = useMemo(() => {
    const map = new Map<string, { thumbnail?: string; videoId?: string }>();
    for (const e of events ?? []) {
      const key = trackKey(e.title, e.artist);
      const media = map.get(key) ?? {};
      if (!media.thumbnail && hasRealArtwork(e.thumbnail)) media.thumbnail = e.thumbnail;
      if (!media.videoId && e.videoId) media.videoId = e.videoId;
      map.set(key, media);
    }
    return map;
  }, [events]);

  const trackForEvent = (event: ListeningEvent): SearchResult => {
    const key = trackKey(event.title, event.artist);
    const match = known.get(key);
    if (match && hasRealArtwork(match.thumbnail)) return match;
    const media = eventMedia.get(key);
    const base: SearchResult = match ?? {
      // Stable song id (stream lookups are keyed on it); the row key is the listen.
      id: `history:${event.songKey}`,
      title: event.title,
      artist: event.artist,
      thumbnail: '',
      videoId: '',
    };
    return {
      ...base,
      thumbnail: media?.thumbnail || lookedUp[key] || base.thumbnail || '',
      videoId: base.videoId || media?.videoId || '',
    };
  };

  const days = useMemo(() => {
    if (!events) return [];
    const out: { label: string; tracks: SearchResult[]; keys: string[] }[] = [];
    const now = new Date();
    let previousKey = '';
    for (const event of events.slice(0, limit)) {
      const label = dayLabel(event.startedAt, now);
      // The same song again right after itself (repeat, resume after reload) is one line.
      const listenKey = `${label}|${trackKey(event.title, event.artist)}`;
      if (listenKey === previousKey) continue;
      previousKey = listenKey;
      const track = trackForEvent(event);
      const last = out[out.length - 1];
      if (last && last.label === label) {
        last.tracks.push(track);
        last.keys.push(event.id);
      } else out.push({ label, tracks: [track], keys: [event.id] });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, limit, known, eventMedia, lookedUp]);

  /** Songs on screen with no cover and no stream thumbnail, not looked up yet. */
  const needsLookup = (track: SearchResult) =>
    !hasRealArtwork(track.thumbnail) && !track.videoId && lookedUp[trackKey(track.title, track.artist)] === undefined;

  useEffect(() => {
    const queue: SearchResult[] = [];
    for (const day of days)
      for (const track of day.tracks) {
        const key = trackKey(track.title, track.artist);
        if (needsLookup(track) && !lookupStarted.current.has(key)) {
          lookupStarted.current.add(key);
          queue.push(track);
        }
      }
    if (queue.length === 0) return;
    // Not cancelled when `days` changes (every answer changes it); only when the page goes away.
    const worker = async () => {
      for (let track = queue.shift(); track; track = queue.shift()) {
        const key = trackKey(track.title, track.artist);
        let url: string | null = null;
        try {
          const found = await getTrackImage(track.title, track.artist);
          if (found && hasRealArtwork(found) && !found.includes(LASTFM_PLACEHOLDER)) url = found;
        } catch {
          /* none */
        }
        if (!mountedRef.current) return;
        setLookedUp((prev) => ({ ...prev, [key]: url }));
      }
    };
    for (let i = 0; i < LOOKUP_CONCURRENCY; i++) void worker();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days]);

  // The week's most played song (ties go to the newest). Nothing this week: the last one played.
  const hero = useMemo(() => {
    if (!events || events.length === 0) return null;
    const since = Date.now() - 7 * 86_400_000;
    const counts = new Map<string, { event: ListeningEvent; plays: number }>();
    let previous = '';
    // Newest first, like `events`: a song straight after itself is one play.
    for (const e of events) {
      if (e.startedAt < since) break;
      const key = trackKey(e.title, e.artist);
      const dayKey = `${new Date(e.startedAt).toDateString()}|${key}`;
      if (dayKey === previous) continue;
      previous = dayKey;
      const hit = counts.get(key);
      if (hit) hit.plays += 1;
      else counts.set(key, { event: e, plays: 1 });
    }
    let top: { event: ListeningEvent; plays: number } | null = null;
    for (const entry of counts.values()) if (!top || entry.plays > top.plays) top = entry;
    const event = top?.event ?? events[0];
    return { track: trackForEvent(event), plays: top?.plays ?? 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, known, eventMedia, lookedUp]);

  // The day as a queue, each song once (a day can hold the same song twice; the queue can't).
  const playFromDay = (tracks: SearchResult[], index: number) => {
    const seen = new Set<string>();
    const queue = tracks.filter((track) => !seen.has(track.id) && !!seen.add(track.id));
    const start = queue.findIndex((track) => track.id === tracks[index].id);
    onPlayPlaylist(queue, strings.library.historyStation, Math.max(0, start));
  };

  // The whole day again, in the order you heard it.
  const playDay = (tracks: SearchResult[]) => {
    const seen = new Set<string>();
    const queue = [...tracks].reverse().filter((track) => !seen.has(track.id) && !!seen.add(track.id));
    onPlayPlaylist(queue, strings.library.historyStation, 0);
  };

  if (events === null) {
    return (
      <div className="flex flex-col gap-3 pt-1" aria-hidden>
        <span className="noir-skeleton noir-history-hero-skeleton" />
        <span className="noir-skeleton-box !h-4 w-24" />
        {Array.from({ length: SKELETON_ROWS }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 px-3 py-2">
            <span className="noir-skeleton h-12 w-12 rounded-[var(--noir-radius-sm)]" />
            <span className="flex flex-1 flex-col gap-2">
              <span className="noir-skeleton-box w-1/3" />
              <span className="noir-skeleton-box w-1/5 !h-2.5" />
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (events.length === 0) return <NoirHistoryEmpty />;

  return (
    <div className="noir-history flex flex-col pb-6">
      {hero && (
        <NoirHistoryHero
          track={hero.track}
          plays={hero.plays}
          eyebrow={hero.plays > 0 ? strings.library.historyTopWeek : strings.library.historyLastPlayed}
          meta={hero.plays > 0 ? strings.library.historyTopWeekMeta(hero.track.artist, hero.plays) : hero.track.artist}
          onPlay={() => onPlayPlaylist([hero.track], strings.library.historyStation, 0)}
        />
      )}
      {days.map((day) => (
        <section key={day.label} className="noir-history-day">
          <h3 className="noir-history-day-label">
            {day.label}
            <span>{strings.library.historyPlays(day.tracks.length)}</span>
            <button
              type="button"
              className="noir-history-day-play noir-focus-ring"
              onClick={() => playDay(day.tracks)}
              aria-label={strings.library.historyPlayDay(day.label)}
              data-tip={strings.library.historyPlayDay(day.label)}
            >
              <Play className="h-3.5 w-3.5 fill-current" strokeWidth={0} />
            </button>
          </h3>
          <div className="flex flex-col gap-0.5">
            {day.tracks.map((track, i) => (
              <NoirSongRow
                key={day.keys[i]}
                track={track}
                isFavorite={isTrackFavorite(favorites, track)}
                artworkPending={needsLookup(track)}
                onPlay={() => playFromDay(day.tracks, i)}
                onAddToQueue={onAddToQueue}
                onPlayNext={onPlayNext}
                onToggleFavorite={onToggleFavorite}
              />
            ))}
          </div>
        </section>
      ))}
      {events.length > limit && (
        <button
          type="button"
          className="noir-button-secondary mx-auto mt-6 noir-focus-ring"
          onClick={() => setLimit((n) => n + PAGE)}
        >
          {strings.library.historyMore}
        </button>
      )}
    </div>
  );
}
