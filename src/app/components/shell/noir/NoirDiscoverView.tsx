import { useCallback, useEffect, useMemo, useState } from 'react';
import { NoirStateNotice } from './NoirStateNotice';
import { motion } from 'motion/react';
import { ChevronRight, Play } from 'lucide-react';
import { SearchResult } from '../../../types';
import type { Playlist } from '../../../types';
import { fetchAppleMusicChart, readProfileCountry, STOREFRONT_COUNTRIES } from '../../../utils/chartFeeds';
import { NoirMixCover } from './NoirMixCover';
import { NoirArtwork } from './NoirArtwork';
import { NoirHomeShelf } from './NoirHomeShelf';
import { ReleaseCard, openRelease, playRelease } from './NoirReleaseCard';
import { NoirTrackCard } from './NoirTrackCard';
import { COLOR_WORLDS, worldForCollection } from '../../../utils/ditherCover';
import { EASE_PREMIUM, prefersReducedMotion, stagger, MOTION } from '../../../utils/motionPresets';
import { strings } from '../../../constants/strings';
import { getListeningEvents } from '../../../services/listening/eventsStore';
import { topArtists } from '../../../services/listening/tasteProfile';
import {
  DiscoverArtistCard,
  DiscoverFeed,
  BecauseRow,
  dailyBecauseIndex,
  loadBecauseRows,
  loadDiscoverFeed,
} from '../../../services/discover/discoverFeed';
import { getPrimaryArtist } from '../../../utils/stringUtils';
import { recordChartSnapshot, topMoves, type ChartMove } from '../../../utils/chartMovement';
import { getArtistImage } from '../../../services/musicGraph';
import { normalizeName } from '../../../services/musicGraph/normalize';

export type NoirDiscoverViewProps = {
  onSelectSong: (song: SearchResult) => void;
  onAddToQueue: (song: SearchResult) => void;
  onPlayPlaylist: (tracks: SearchResult[], label?: string, startIndex?: number) => void;
  onPlayNext?: (song: SearchResult) => void;
  onToggleFavorite?: (song: SearchResult) => void;
  favorites?: SearchResult[];
  onSelectPlaylist: (playlist: Playlist) => void;
  onViewArtist?: (
    name: string,
    channelId?: string,
    thumbnail?: string,
    songTitle?: string,
    deezerId?: number
  ) => void;
};

function readCacheSync(country: string): SearchResult[] {
  try {
    const raw = localStorage.getItem(`noir_apple_chart_${country}_v2`);
    if (raw) {
      const entry = JSON.parse(raw);
      if (entry?.tracks?.length) return entry.tracks;
    }
  } catch {
    /* ignore */
  }
  return [];
}


/** Distinct artists in the last 30 days before Discover turns personal. */
const MIN_TASTE_ARTISTS = 2;

export function NoirDiscoverView({
  onSelectSong,
  onPlayPlaylist,
  onSelectPlaylist,
  onViewArtist,
}: NoirDiscoverViewProps) {
  const [activeCountry, setActiveCountry] = useState(
    () => readProfileCountry()
  );
  const [localHits, setLocalHits] = useState<SearchResult[]>(() => readCacheSync(activeCountry));
  const [globalHits, setGlobalHits] = useState<SearchResult[]>(() => readCacheSync('us'));
  const [chartsLoading, setChartsLoading] = useState(
    () => readCacheSync(activeCountry).length === 0 || readCacheSync('us').length === 0
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [feed, setFeed] = useState<DiscoverFeed | null>(null);
  /** True only while fetching personal shelves — not during cold-start IDB peek. */
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedReady, setFeedReady] = useState(false);

  const countryData =
    STOREFRONT_COUNTRIES.find((c) => c.code === activeCountry) || { name: 'Denmark', flag: '🇩🇰' };

  const localPlaylist: Playlist = {
    id: 'dk_hits',
    name: `Top Hits: ${countryData.name}`,
    description: `The most popular tracks in ${countryData.name} right now.`,
    tracks: localHits,
    thumbnail: localHits[0]?.thumbnail ?? '',
    accent: 'wine',
  };

  const globalPlaylist: Playlist = {
    id: 'global_hits',
    name: strings.discover.globalName,
    description: strings.discover.globalDesc,
    tracks: globalHits,
    thumbnail: globalHits[0]?.thumbnail ?? '',
    accent: 'navy',
  };

  useEffect(() => {
    const handleProfileUpdate = () => {
      setActiveCountry(readProfileCountry());
    };
    window.addEventListener('noir-profile-updated', handleProfileUpdate);
    return () => window.removeEventListener('noir-profile-updated', handleProfileUpdate);
  }, []);

  const loadCharts = useCallback(async () => {
    const hasCache = localHits.length > 0 && globalHits.length > 0;
    if (!hasCache) setChartsLoading(true);
    setLoadError(null);

    const [local, global] = await Promise.all([
      fetchAppleMusicChart(activeCountry),
      fetchAppleMusicChart('us'),
    ]);

    setLocalHits(local.tracks);
    setGlobalHits(global.tracks);
    recordChartSnapshot(`chart:${activeCountry}`, local.tracks);
    recordChartSnapshot('chart:us', global.tracks);

    if (local.tracks.length === 0 && global.tracks.length === 0) {
      setLoadError(local.error ?? global.error ?? strings.discover.chartsUnavailable);
    }

    setChartsLoading(false);
  }, [activeCountry, localHits.length, globalHits.length]);

  const [becauseRows, setBecauseRows] = useState<BecauseRow[]>([]);
  const [becauseReady, setBecauseReady] = useState(false);
  // …but never more than 5 s, so a slow chart can't hide them.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), 5000);
    return () => window.clearTimeout(timer);
  }, []);

  const loadFeed = useCallback(async () => {
    try {
      const events = await getListeningEvents();
      // One play of one artist is not a taste: until the last 30 days hold two artists (cold-start
      // picks count), Discover stays the world's page (charts, chart artists), like Spotify's.
      if (topArtists(events, 30).filter((a) => a.score > 0).length < MIN_TASTE_ARTISTS) {
        setBecauseRows([]);
        setBecauseReady(true);
        setFeed({ newReleases: [], newFromSimilar: [], artistsLike: [], tags: [] });
        setFeedLoading(false);
        setFeedReady(true);
        return;
      }
      void loadBecauseRows(events)
        .then((rows) => {
          // Home already shows today's pick; Discover has the rest.
          const homeIndex = dailyBecauseIndex(rows.length);
          // Two at most: a third identical shelf made the page monotone (review 2026-10-06).
          setBecauseRows(rows.filter((_, i) => i !== homeIndex).slice(0, 2));
        })
        .catch(() => undefined)
        .finally(() => setBecauseReady(true));
      if (topArtists(events, 30).length === 0) {
        setFeed({ newReleases: [], newFromSimilar: [], artistsLike: [], tags: [] });
        setFeedLoading(false);
        setFeedReady(true);
        return;
      }
      setFeedLoading(true);
      setFeed(await loadDiscoverFeed(events));
    } catch {
      setFeed({ newReleases: [], newFromSimilar: [], artistsLike: [], tags: [] });
      setBecauseReady(true);
    } finally {
      setFeedLoading(false);
      setFeedReady(true);
    }
  }, []);

  useEffect(() => {
    void loadCharts();
  }, [loadCharts]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const openTagShelf = (title: string, tracks: SearchResult[], id: string) => {
    onSelectPlaylist({
      id,
      name: title,
      description: strings.discover.browseTag(title),
      tracks,
      thumbnail: tracks[0]?.thumbnail ?? '',
      accent: 'sand',
    });
  };

  const chartsEmpty = loadError && localHits.length === 0 && globalHits.length === 0;
  const personalReady = feedReady && feed;
  const hasPersonal =
    !!personalReady &&
    (feed.newReleases.length > 0 ||
      feed.newFromSimilar.length > 0 ||
      feed.artistsLike.length > 0 ||
      feed.tags.length > 0);
  const coldStart = feedReady && !hasPersonal && !feedLoading;

  const chartArtists = useMemo(() => {
    if (!coldStart) return [];
    const source = localHits.length > 0 ? localHits : globalHits;
    const seen = new Set<string>();
    const artists: DiscoverArtistCard[] = [];
    for (const track of source) {
      const name = getPrimaryArtist(track.artist);
      const key = normalizeName(name);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      // No image: the card looks up the artist's portrait (a track cover is not a person, D1).
      artists.push({
        id: `chart-artist:${key}`,
        name,
        seedArtist: name,
        evidenceTitle: track.title,
      });
      if (artists.length >= 12) break;
    }
    return artists.length >= 3 ? artists : [];
  }, [coldStart, localHits, globalHits]);

  if (chartsEmpty && !hasPersonal && feedReady) {
    return (
      <NoirStateNotice
        title={strings.discover.trendingUnavailable}
        description={strings.discover.trendingDesc}
        onRetry={() => void loadCharts()}
      />
    );
  }

  // Personal shelves wait for charts and feed together.
  const settled = waited ? feedReady && becauseReady : !chartsLoading && feedReady && becauseReady;
  const reduced = prefersReducedMotion();
  const chartSlots: Array<{ key: string; playlist: Playlist | null }> = [
    { key: 'local', playlist: localHits.length > 0 ? localPlaylist : null },
    { key: 'global', playlist: globalHits.length > 0 ? globalPlaylist : null },
  ];

  // Real movement since the last day's snapshot (none yet → Climbing hides, Spotlight is #1).
  const chartOf = (id: string) => (id === 'chart:us' ? globalPlaylist : localPlaylist);
  const moves = topMoves([
    { id: `chart:${activeCountry}`, tracks: localHits },
    { id: 'chart:us', tracks: globalHits },
  ], 7);
  const spotlightMove: ChartMove | null = moves[0] ?? null;
  const spotlightChart = spotlightMove
    ? chartOf(spotlightMove.chartId)
    : localHits.length > 0
      ? localPlaylist
      : globalPlaylist;
  const spotlightTrack = spotlightMove?.track ?? localHits[0] ?? globalHits[0] ?? feed?.tags[0]?.tracks[0] ?? null;
  const spotlightPool = spotlightChart.tracks.length > 0 ? spotlightChart.tracks : feed?.tags[0]?.tracks ?? [];
  const spotlightIndex = Math.max(0, spotlightPool.findIndex((t) => t.id === spotlightTrack?.id));
  const spotlightMeta = spotlightMove
    ? `${spotlightMove.climbed ? strings.discover.climbed(spotlightMove.climbed) : strings.discover.newEntry} · ${spotlightChart.name}`
    : `${strings.discover.chartPosition(1)} · ${spotlightChart.name}`;
  const climbing = moves.slice(1, 7);
  const exploreArtists = feed?.artistsLike?.length ? feed.artistsLike : chartArtists;
  const tagShelves = feed?.tags ?? [];

  return (
    <div className="noir-settle-group flex flex-col pb-6">
      {coldStart && (
        <p className="mb-8 max-w-lg text-[14px] text-[color:var(--noir-text-secondary)]">
          {strings.discover.emptyTasteDesc}
        </p>
      )}

      {/* Top: the spotlight, with the charts beside it (that space was empty). */}
      <div className="noir-discover-top">
      {!spotlightTrack && (feedLoading || chartsLoading) && (
        <div className="noir-skeleton h-[276px] w-full rounded-[28px]" aria-hidden />
      )}
      {spotlightTrack && (
          <motion.section
            className="noir-discover-spotlight"
            // The chart's own colour: Denmark ember, global cobalt (same as the chart covers).
            data-dark={spotlightChart === localPlaylist ? undefined : true}
            style={{ background: COLOR_WORLDS[spotlightChart === localPlaylist ? 'ember' : 'cobalt'].field }}
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: EASE_PREMIUM }}
          >
            <button
              type="button"
              className="noir-discover-spotlight-cover noir-focus-ring"
              onClick={() => onPlayPlaylist(spotlightPool, spotlightChart.name, spotlightIndex)}
              aria-label={`${strings.discover.playSpotlight}: ${spotlightTrack.title}`}
            >
              <NoirArtwork
                source={spotlightTrack.thumbnail}
                world={worldForCollection(spotlightTrack.id || 'spotlight')}
                seed={spotlightTrack.id || spotlightTrack.title}
                size={220}
              />
            </button>
            <div className="noir-discover-spotlight-copy min-w-0">
              <p className="noir-discover-spotlight-eyebrow">{strings.discover.spotlight}</p>
              <h2 className="noir-discover-spotlight-title">{spotlightTrack.title}</h2>
              <p className="noir-discover-spotlight-artist">{spotlightTrack.artist}</p>
              <p className="mt-2 text-[13px] opacity-60">{spotlightMeta}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="noir-button-primary noir-focus-ring"
                  onClick={() => onPlayPlaylist(spotlightPool, spotlightChart.name, spotlightIndex)}
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  {strings.discover.playSpotlight}
                </button>
                {spotlightChart.tracks.length > 0 && (
                  <button
                    type="button"
                    className="noir-button-secondary noir-focus-ring"
                    onClick={() => onSelectPlaylist(spotlightChart)}
                  >
                    {strings.discover.openWorld}
                  </button>
                )}
              </div>
            </div>
          </motion.section>
        )}
        <section className="noir-discover-top-charts">
          <h3 className="noir-section-heading !mt-0">{strings.discover.charts}</h3>
          <div className="noir-discover-chart-stack">
            {chartSlots.map(({ key, playlist }) =>
              playlist ? (
                <ChartRow
                key={playlist.id}
                playlist={playlist}
                onOpen={() => onSelectPlaylist(playlist)}
                onPlay={() => onPlayPlaylist(playlist.tracks, playlist.name)}
                />
              ) : chartsLoading ? (
                <div key={key} className="noir-skeleton h-[96px] rounded-[var(--noir-radius-md)]" />
              ) : null
            )}
          </div>
        </section>
      </div>

      {/* Everything personal arrives together, below what is already on screen: nothing above it ever moves.
          Until then two shelf-shaped skeletons hold the place. */}
      {!settled ? (
        <div aria-hidden>
          {[0, 1].map((n) => (
            <section key={n}>
              <div className="noir-skeleton mb-4 mt-[var(--noir-section-gap)] h-5 w-36 rounded px-1" />
              <NoirHomeShelf>
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="noir-home-shelf-card">
                    <div className="noir-skeleton h-[168px] w-[168px] rounded-[var(--noir-radius-md)]" />
                    <div className="noir-skeleton mt-3 h-3 w-24 rounded" />
                  </div>
                ))}
              </NoirHomeShelf>
            </section>
          ))}
        </div>
      ) : (
        <>
      {/* Climbing: songs that rose or entered since the last day's snapshot — real movement only. */}
      {climbing.length > 0 && (
        <div className="noir-discover-front">
          <section>
            <h3 className="noir-section-heading !mt-0">{strings.discover.climbing}</h3>
            <ol className="noir-rank-list">
              {climbing.map((move, i) => {
                const chart = chartOf(move.chartId);
                return (
                  <motion.li
                    key={`${move.chartId}:${move.track.id}`}
                    initial={reduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...MOTION.reveal, delay: 0.04 + stagger(i) }}
                  >
                    <button
                      type="button"
                      className="noir-rank-row group noir-focus-ring"
                      onClick={() => onPlayPlaylist(chart.tracks, chart.name, move.position - 1)}
                    >
                      <span className="noir-rank-row-move" data-new={move.climbed === null || undefined}>
                        {move.climbed === null ? strings.discover.newEntry : strings.discover.climbed(move.climbed)}
                      </span>
                      <NoirArtwork
                        source={move.track.thumbnail}
                        world={worldForCollection(move.track.id)}
                        seed={move.track.id}
                        size={44}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="noir-song-title block truncate">{move.track.title}</span>
                        <span className="noir-song-meta block truncate">
                          {move.track.artist} · {strings.discover.chartPosition(move.position)} {chart.name.replace('Top Hits: ', '')}
                        </span>
                      </span>
                      <Play className="h-3.5 w-3.5 shrink-0 fill-current opacity-0 transition-opacity group-hover:opacity-70" />
                    </button>
                  </motion.li>
                );
              })}
            </ol>
          </section>
        </div>
      )}

      {/* Genres: compact rows with their symbol — navigation shouldn't shout louder than the music. */}
      {tagShelves.length > 0 && (
        <section>
          <h3 className="noir-section-heading">{strings.discover.genres}</h3>
          <div className="noir-genre-list">
            {tagShelves.map((shelf, i) => (
              <motion.button
                key={shelf.id}
                type="button"
                className="noir-genre-row group noir-focus-ring"
                onClick={() => openTagShelf(shelf.title, shelf.tracks, shelf.id)}
                initial={reduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...MOTION.reveal, delay: stagger(i, 0.04) }}
              >
                <NoirMixCover tag={shelf.title} size={72} radius={10} />
                <span className="min-w-0 flex-1">
                  <span className="noir-song-title block truncate text-[15px]">{shelf.title}</span>
                  <span className="noir-song-meta mt-0.5 block truncate">{strings.discover.songs(shelf.tracks.length)}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 opacity-0 transition-opacity group-hover:opacity-60" />
              </motion.button>
            ))}
          </div>
        </section>
      )}

      {/* Because · new from similar · Because: two kinds of shelf alternate, never three alike in a row. */}
      {becauseRows.slice(0, 1).map((row) => (
        <section key={row.id}>
          <h3 className="noir-section-heading">{strings.discover.because(row.seed)}</h3>
          <NoirHomeShelf>
            {row.tracks.map((track, i) => (
              <NoirTrackCard key={track.id} track={track} index={i} reduced={reduced} onPlay={() => onSelectSong(track)} />
            ))}
          </NoirHomeShelf>
        </section>
      ))}

      {feed && feed.newFromSimilar.length > 0 && (
        <section>
          <h3 className="noir-section-heading">{strings.discover.newFromSimilar}</h3>
          <NoirHomeShelf>
            {feed.newFromSimilar.map((release, i) => (
              <ReleaseCard
                key={release.id}
                release={release}
                index={i}
                reduced={reduced}
                onOpen={() => void openRelease(release, onSelectPlaylist)}
                onPlay={() => void playRelease(release, onPlayPlaylist)}
              />
            ))}
          </NoirHomeShelf>
        </section>
      )}

      {becauseRows.slice(1, 2).map((row) => (
        <section key={row.id}>
          <h3 className="noir-section-heading">{strings.discover.because(row.seed)}</h3>
          <NoirHomeShelf>
            {row.tracks.map((track, i) => (
              <NoirTrackCard key={track.id} track={track} index={i} reduced={reduced} onPlay={() => onSelectSong(track)} />
            ))}
          </NoirHomeShelf>
        </section>
      ))}

      {exploreArtists.length > 0 && (
        <section>
          <h3 className="noir-section-heading">
            {feed?.artistsLike?.length ? strings.discover.artistsLike : strings.discover.chartArtists}
          </h3>
          <NoirHomeShelf>
            {exploreArtists.map((artist, i) => (
              <ArtistCard
                key={artist.id}
                artist={artist}
                index={i}
                reduced={reduced}
                onOpen={() =>
                  onViewArtist?.(artist.name, undefined, artist.image, artist.evidenceTitle, artist.deezerId)
                }
              />
            ))}
          </NoirHomeShelf>
        </section>
      )}
        </>
      )}

    </div>
  );
}

function ArtistCard({
  artist,
  index,
  reduced,
  onOpen,
}: {
  artist: DiscoverArtistCard;
  index: number;
  reduced: boolean;
  onOpen: () => void;
}) {
  // A card without a picture looks up the artist's portrait; skeleton meanwhile, never a cover (D1, D3).
  const [image, setImage] = useState<string | undefined>(artist.image);
  const [looking, setLooking] = useState(!artist.image);
  useEffect(() => {
    if (artist.image) {
      setImage(artist.image);
      setLooking(false);
      return;
    }
    let cancelled = false;
    setLooking(true);
    const timeout = new Promise<undefined>((resolve) => window.setTimeout(() => resolve(undefined), 2500));
    void Promise.race([getArtistImage(artist.name, artist.deezerId).catch(() => undefined), timeout]).then((url) => {
      if (cancelled) return;
      setImage(url);
      setLooking(false);
    });
    return () => {
      cancelled = true;
    };
  }, [artist.name, artist.image, artist.deezerId]);
  return (
    <motion.button
      type="button"
      onClick={onOpen}
      className="noir-home-artist group noir-focus-ring"
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...MOTION.reveal, delay: 0.06 + stagger(index) }}
    >
      <span className="noir-home-artist-art">
        <NoirArtwork
          source={image}
          pending={looking}
          world={worldForCollection(artist.id)}
          seed={artist.id}
          size={108}
          radius={999}
        />
      </span>
      <span className="noir-song-title mt-3 block truncate text-center">{artist.name}</span>
    </motion.button>
  );
}

/** A chart as one compact row for the front page's right column. */
function ChartRow({ playlist, onOpen, onPlay }: { playlist: Playlist; onOpen: () => void; onPlay: () => void }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen();
      }}
      className="noir-chart-row group noir-focus-ring"
    >
      <NoirMixCover tag={playlist.id} size={72} radius={10} />
      <span className="min-w-0 flex-1">
        <span className="noir-song-title block truncate text-[15px]">{playlist.name}</span>
        <span className="noir-song-meta mt-0.5 block truncate">
          {strings.discover.songs(playlist.tracks.length)} · {strings.discover.updatedDaily}
        </span>
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onPlay();
        }}
        className="noir-play-round !h-10 !w-10 shrink-0 noir-focus-ring"
        aria-label={`${strings.discover.playChart}: ${playlist.name}`}
      >
        <Play className="ml-0.5 h-4 w-4 fill-current" />
      </button>
    </div>
  );
}

