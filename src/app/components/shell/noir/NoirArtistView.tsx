import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { getAppleNamesakes } from '../../../services/musicGraph/apple';
import { NoirStateNotice } from './NoirStateNotice';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Play, Plus, Radio, Shuffle } from 'lucide-react';
import { NoirPlayPauseIcon } from './NoirPlayPauseIcon';
import { useCollectionMark } from './NoirNowPlayingContext';
import { SearchResult, VerifiedArtist } from '../../../types';
import { NoirRankedSongRow } from './NoirRankedSongRow';
import { NoirDitherCover } from './NoirDitherCover';
import { NoirArtwork, preloadArtwork } from './NoirArtwork';
import { flyToLibrary } from '../../../utils/actionMotion';
import { NoirArtistDisambiguation } from './NoirArtistDisambiguation';
import { NoirHomeShelf } from './NoirHomeShelf';
import { isTrackFavorite } from '../../../utils/favoriteUtils';
import { worldForCollection } from '../../../utils/ditherCover';
import { EASE_PREMIUM, MOTION, prefersReducedMotion, stagger, withReducedMotion } from '../../../utils/motionPresets';
import { strings } from '../../../constants/strings';
import {
  getArtistAlbums,
  getArtistBio,
  getSimilarArtists,
  type ArtistBio,
  type GraphAlbum,
  type GraphArtist,
} from '../../../services/musicGraph';
import { heroField, heroInk, heroWorld } from './NoirHomeHero';
import { prefetchArtistProfile } from '../../../utils/artistDiscographyLoader';
import { toggleFollowArtist, useSavedArtists } from '../../../utils/libraryStore';
import { noirToast } from './NoirToast';
import type { ArtistIdentity } from '../../../services/artistIdentity';
import { getListeningEvents } from '../../../services/listening/eventsStore';
import { artistPlays, artistTimeline, type ArtistPlays, type ArtistTimeline } from '../../../services/listening/artistPlays';
import { formatListened } from '../../../services/listening/statsSummary';
import { NoirArtistTimeline } from './NoirArtistTimeline';
import { collaboratorsFromTracks } from '../../../utils/collaborators';
import { normalizeName } from '../../../services/musicGraph/normalize';

function sinceLabel(at: number): string {
  const d = new Date(at);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-GB', sameYear ? { month: 'long' } : { month: 'long', year: 'numeric' });
}

export type NoirArtistViewProps = {
  artist: VerifiedArtist;
  tracks: SearchResult[];
  isLoading: boolean;
  /** The identity lookup is still running: the portrait may still change, so it stays a skeleton (D3). */
  identityPending?: boolean;
  /** The profile fetch failed outright (not just empty). */
  loadFailed?: boolean;
  onRetry?: () => void;
  favorites?: SearchResult[];
  onSelectSong: (track: SearchResult) => void;
  onAddToQueue: (track: SearchResult) => void;
  onPlayNext?: (track: SearchResult) => void;
  onToggleFavorite?: (track: SearchResult) => void;
  onPlayAll?: () => void;
  onPlayFromIndex?: (index: number) => void;
  onStartRadio?: (track: SearchResult) => void;
  /** When set, show pick-one UI instead of Popular. */
  candidates?: ArtistIdentity[] | null;
  onPickCandidate?: (candidate: ArtistIdentity) => void;
  /** Opens the picker with Apple's namesakes (decision 011). */
  onShowNamesakes?: () => void;
  onSelectArtist?: (artist: VerifiedArtist) => void;
  onPlayAlbum?: (album: GraphAlbum) => void;
  onSelectAlbum?: (album: GraphAlbum) => void;
};

const POPULAR_COUNT = 5;
/** Upper bound on holding the above-the-fold reveal (D3); after this, show what we have. */
const REVEAL_MAX_WAIT_MS = 1200;

function normalizeTitle(title: string, artist: string): string {
  const escaped = artist.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return title
    .replace(new RegExp(`^${escaped}\\s*[-–—:]\\s*`, 'i'), '')
    .replace(/\s*[([](official|audio|video|lyrics?|visualizer)[^)\]]*[)\]]/gi, '')
    .trim()
    .toLowerCase();
}

/** Uploads often repeat a song as "Artist - Title"; keep the first occurrence and remember its original index. */
function dedupeTracks(tracks: SearchResult[], artist: string) {
  const seen = new Set<string>();
  const out: { track: SearchResult; index: number }[] = [];
  tracks.forEach((track, index) => {
    const key = normalizeTitle(track.title, artist);
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ track, index });
  });
  return out;
}

/** Titles too common to prove anything when a bio mentions them. */
const GENERIC_TITLES = new Set(['intro', 'outro', 'interlude', 'love', 'home', 'remix', 'live', 'skit', 'untitled']);

function plainWords(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function workTitleKey(title: string): string {
  return plainWords(title.replace(/[([].*?[)\]]/g, ' ').replace(/\s+(feat\.?|ft\.?|featuring)\s.*$/i, ''));
}

/**
 * Last.fm and Wikipedia are looked up by name, so a namesake's bio comes back for small artists
 * (decision 010 step 3). Show it only when it names one of this artist's own songs or releases.
 */
function bioNamesOwnWork(text: string, titles: string[]): boolean {
  const haystack = ` ${plainWords(text)} `;
  return titles.some((title) => {
    const key = workTitleKey(title);
    if (key.length < 4 || GENERIC_TITLES.has(key)) return false;
    return haystack.includes(` ${key} `);
  });
}

/** Deezer and Apple name the same genre differently ("Hip-Hop" / "Hip-Hop/Rap"): keep the first. */
function dedupeGenres(genres: string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const genre of genres) {
    const parts = genre
      .split('/')
      .map((part) => part.toLowerCase().replace(/[^a-z0-9]/g, ''))
      .filter(Boolean);
    if (parts.length === 0 || parts.some((part) => seen.has(part))) continue;
    parts.forEach((part) => seen.add(part));
    kept.push(genre);
  }
  return kept;
}

function formatCountry(country?: string): string | null {
  if (!country) return null;
  if (country.length === 2) {
    try {
      return new Intl.DisplayNames(['en'], { type: 'region' }).of(country.toUpperCase()) ?? country;
    } catch {
      return country;
    }
  }
  return country;
}

/** Exact shape of five ranked rows (72 px, rank · 48 px art · title/meta). One skeleton everywhere. */
function PopularSkeleton() {
  return (
    <div className="flex flex-col gap-0.5">
      {Array.from({ length: POPULAR_COUNT }).map((_, i) => (
        <div key={i} className="noir-artist-row-skeleton">
          <span className="noir-skeleton-box w-6" />
          <span className="noir-skeleton-box h-12 w-12 rounded-[6px]" />
          <span className="flex flex-1 flex-col gap-2">
            <span className="noir-skeleton-box h-3" style={{ width: `${[46, 38, 52, 34, 42][i]}%` }} />
            <span className="noir-skeleton-box h-2.5 w-[18%]" />
          </span>
        </div>
      ))}
      {/* The "Show all" link under the real list: most artists have more than five songs. */}
      <span className="mt-[10px] block h-5" aria-hidden />
    </div>
  );
}

export function NoirArtistView({
  artist,
  tracks,
  isLoading,
  identityPending = false,
  loadFailed = false,
  onRetry,
  favorites = [],
  onSelectSong,
  onAddToQueue,
  onPlayNext,
  onToggleFavorite,
  onPlayAll,
  onPlayFromIndex,
  onStartRadio,
  candidates = null,
  onPickCandidate,
  onShowNamesakes,
  onSelectArtist,
  onPlayAlbum,
  onSelectAlbum,
}: NoirArtistViewProps) {
  const popularMark = useCollectionMark(strings.artist.popular, artist.name);
  const containerRef = useRef<HTMLDivElement>(null);
  const reduced = prefersReducedMotion();
  const [showAll, setShowAll] = useState(false);
  const [similarArtists, setSimilarArtists] = useState<GraphArtist[]>([]);
  const [albums, setAlbums] = useState<GraphAlbum[]>([]);
  const [discogFilter, setDiscogFilter] = useState<'all' | 'albums' | 'singles'>('all');
  const [artistBio, setArtistBio] = useState<ArtistBio | null>(null);
  // Keyed by name only: identity resolution can add a deezerId a moment later — same artist, same page.
  const artistKey = artist.name.trim().toLowerCase();
  const [yourPlays, setYourPlays] = useState<{
    key: string;
    value: ArtistPlays | null;
    timeline: ArtistTimeline | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void getListeningEvents()
      .then(
        (events) =>
          active &&
          setYourPlays({
            key: artistKey,
            value: artistPlays(events, artist.name),
            timeline: artistTimeline(events, artist.name),
          })
      )
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [artistKey, artist.name]);
  // "You and X" only once there is something to draw: a handful of listens.
  const timeline = yourPlays?.key === artistKey && (yourPlays.timeline?.plays ?? 0) >= 5 ? yourPlays.timeline : null;
  const playsLine =
    yourPlays?.key === artistKey && yourPlays.value
      ? strings.artist.yourPlays(yourPlays.value.plays, sinceLabel(yourPlays.value.since))
      : '';
  // Only offer "Not this artist?" when Apple really has more than one artist by this name.
  const [namesakesFor, setNamesakesFor] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void getAppleNamesakes(artist.name)
      .then((found) => active && setNamesakesFor(found.length > 1 ? artistKey : null))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [artistKey, artist.name]);
  const hasNamesakes = namesakesFor === artistKey;
  const shownKeyRef = useRef<string | null>(null);
  const [revealedFor, setRevealedFor] = useState<string | null>(null);
  // D3 reveal gate: which artist the albums / portrait belong to, and whether we stopped waiting.
  const [albumsFor, setAlbumsFor] = useState<string | null>(null);
  const [portraitFor, setPortraitFor] = useState<string | null>(null);
  const [gaveUpFor, setGaveUpFor] = useState<string | null>(null);
  const [latestArtFor, setLatestArtFor] = useState<string | null>(null);
  const [bioExpanded, setBioExpanded] = useState(false);
  const bioRef = useRef<HTMLParagraphElement>(null);
  const [bioOverflows, setBioOverflows] = useState(false);
  // Full palette, spread by an avalanche hash (the plain hash put most artists on one colour).
  const world = heroWorld({ id: `artist:${artistKey}`, title: '', artist: artist.name, thumbnail: '', videoId: '' });
  const palette = { field: heroField(world), mark: heroInk(world) };
  const unique = useMemo(() => dedupeTracks(tracks, artist.name), [tracks, artist.name]);
  const visible = showAll ? unique : unique.slice(0, POPULAR_COUNT);
  // Who is credited on these songs: proven by the songs themselves, so small acts get a full page too.
  const workedWith = useMemo(
    () => (isLoading ? [] : collaboratorsFromTracks(artist.name, tracks, 12)),
    [artist.name, tracks, isLoading]
  );

  // Spotify's "Appears on": other artists' releases this artist is credited on. Proven by the
  // song's credits (decision 010); their own releases (the discography) are left out.
  const appearsOn = useMemo(() => {
    if (isLoading) return [];
    const self = normalizeName(artist.name);
    const own = new Set(albums.filter((a) => !a.source).map((a) => a.id));
    const seen = new Set<number>();
    const out: Array<{ album: GraphAlbum; song: SearchResult }> = [];
    for (const track of tracks) {
      if (!track.album || own.has(track.album.id) || seen.has(track.album.id)) continue;
      if (normalizeName(track.artist) === self) continue;
      if (!track.credits?.some((c) => normalizeName(c) === self)) continue;
      seen.add(track.album.id);
      out.push({
        album: { id: track.album.id, title: track.album.title, artist: track.artist, image: track.thumbnail },
        song: track,
      });
    }
    return out.slice(0, 12);
  }, [artist.name, tracks, albums, isLoading]);

  const latestRelease = useMemo(() => {
    if (albums.length === 0) return null;
    const sorted = [...albums].sort((a, b) => {
      const dateA = a.releaseDate || a.year || '';
      const dateB = b.releaseDate || b.year || '';
      return dateB.localeCompare(dateA);
    });
    return sorted[0] ?? null;
  }, [albums]);

  // The discography leaves out the release already shown as Latest release: one cover, once.
  const discography = useMemo(
    () => (latestRelease ? albums.filter((a) => a.id !== latestRelease.id) : albums),
    [albums, latestRelease]
  );
  const hasAlbums = useMemo(
    () => discography.some((a) => a.recordType === 'album' || a.recordType === 'compile'),
    [discography]
  );
  const hasSingles = useMemo(
    () => discography.some((a) => a.recordType === 'single' || a.recordType === 'ep'),
    [discography]
  );
  const showFilterTabs = hasAlbums && hasSingles;

  const filteredAlbums = useMemo(() => {
    if (!showFilterTabs || discogFilter === 'all') return discography;
    if (discogFilter === 'albums') {
      return discography.filter((a) => a.recordType === 'album' || a.recordType === 'compile');
    }
    return discography.filter((a) => a.recordType === 'single' || a.recordType === 'ep');
  }, [discography, discogFilter, showFilterTabs]);

  const latestTypeLabel = latestRelease
    ? latestRelease.recordType === 'single'
      ? strings.artist.single
      : latestRelease.recordType === 'ep'
        ? strings.artist.ep
        : strings.artist.album
    : '';

  const bioVerified = useMemo(
    () =>
      !!artistBio &&
      bioNamesOwnWork(artistBio.text, [...tracks.map((t) => t.title), ...albums.map((a) => a.title)]),
    [artistBio, tracks, albums]
  );

  const resolvedTags = useMemo(() => {
    if (artist.tags && artist.tags.length > 0) return dedupeGenres(artist.tags);
    return dedupeGenres(
      albums
        .map((a) => a.genre)
        .filter((g): g is string => typeof g === 'string' && g.length > 0)
    );
  }, [artist.tags, albums]);

  useEffect(() => {
    let active = true;
    const key = artistKey;
    const isNewArtist = shownKeyRef.current !== key;
    shownKeyRef.current = key;
    if (isNewArtist) {
      setShowAll(false);
      setDiscogFilter('all');
      const scroller = containerRef.current?.closest('.overflow-y-auto');
      if (scroller) scroller.scrollTop = 0;
      // Never show the previous artist's releases / fans while the new ones load.
      setAlbums([]);
      setSimilarArtists([]);
      setArtistBio(null);
      setBioExpanded(false);
    }
    // Same artist refined (e.g. deezerId arrived): refetch quietly, keep what's on screen.
    const giveUp = window.setTimeout(() => active && setGaveUpFor(key), REVEAL_MAX_WAIT_MS);
    getSimilarArtists(artist.name, 10, artist.deezerId)
      .then((results) => {
        if (!active) return;
        const normalizedArtistName = artist.name.trim().toLowerCase();
        const filtered = results.filter(
          (r) => r.name.trim().toLowerCase() !== normalizedArtistName
        );
        // A refetch for the same artist (an id arrived) that comes back empty is almost always a
        // failed request (offline): keep what is on screen instead of pulling it away.
        setSimilarArtists((prev) => (!isNewArtist && filtered.length === 0 ? prev : filtered));
      })
      .catch(() => {
        if (!active) return;
        if (isNewArtist) setSimilarArtists([]);
      });

    getArtistAlbums(artist.name, artist.deezerId, 50, artist.appleId)
      .then((res) => {
        if (!active) return;
        setAlbums((prev) => (!isNewArtist && res.length === 0 ? prev : res));
        setAlbumsFor(key);
      })
      .catch(() => {
        if (!active) return;
        if (isNewArtist) setAlbums([]);
        setAlbumsFor(key);
      });

    getArtistBio(artist.name)
      .then((bio) => {
        if (!active) return;
        setArtistBio(bio ?? null);
      })
      .catch(() => {
        if (!active) return;
        setArtistBio(null);
      });

    return () => {
      active = false;
      window.clearTimeout(giveUp);
    };
  }, [artist.name, artist.deezerId, artist.appleId]);

  // Portrait counts as ready once decoded, or confirmed missing after tracks resolved.
  useEffect(() => {
    const key = artistKey;
    const src = artist.thumbnail;
    if (!src) {
      if (!isLoading && !identityPending) setPortraitFor(key);
      return;
    }
    let active = true;
    void preloadArtwork(src).then(() => active && setPortraitFor(key));
    return () => {
      active = false;
    };
  }, [artistKey, artist.thumbnail, isLoading, identityPending]);

  // The latest release cover is above the fold too: decode it before the reveal.
  const latestImage = albumsFor === artistKey ? latestRelease?.image : undefined;
  useEffect(() => {
    if (albumsFor !== artistKey) return;
    const key = artistKey;
    if (!latestImage) {
      setLatestArtFor(key);
      return;
    }
    let active = true;
    void preloadArtwork(latestImage).then(() => active && setLatestArtFor(key));
    return () => {
      active = false;
    };
  }, [albumsFor, artistKey, latestImage]);

  const albumCount = albums.filter((a) => a.recordType === 'album' || a.recordType === 'compile').length;
  const singleCount = albums.filter((a) => a.recordType === 'single' || a.recordType === 'ep').length;

  // Clamp by lines (no mid-word slicing); only offer "Read more" when the clamp actually cuts.
  useEffect(() => {
    const el = bioRef.current;
    if (!el || bioExpanded) return;
    setBioOverflows(el.scrollHeight > el.clientHeight + 2);
  });

  const ready =
    gaveUpFor === artistKey ||
    (!isLoading &&
      !identityPending &&
      albumsFor === artistKey &&
      portraitFor === artistKey &&
      latestArtFor === artistKey);
  // Latched: once this artist's page is shown it never drops back to the skeleton,
  // even if a refetch flips isLoading again.
  useEffect(() => {
    if (ready && revealedFor !== artistKey) setRevealedFor(artistKey);
  }, [ready, revealedFor, artistKey]);
  const revealed = ready || revealedFor === artistKey;

  const shuffleAll = () => {
    if (unique.length === 0 || !onPlayFromIndex) return;
    const pick = unique[Math.floor(Math.random() * unique.length)];
    onPlayFromIndex(pick.index);
  };

  if (candidates && candidates.length > 1 && onPickCandidate) {
    return (
      <div className="flex w-full flex-col pb-6">
        <NoirArtistDisambiguation
          queryName={artist.name}
          candidates={candidates}
          onPick={onPickCandidate}
        />
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative flex w-full flex-col pb-6">
      <motion.section
        className="noir-artist-hero"
        style={{ background: palette.field, color: palette.mark, '--hero-field': palette.field, '--hero-ink': palette.mark } as CSSProperties}
        initial={reduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: EASE_PREMIUM }}
      >
        <motion.div
          className="noir-artist-hero-portrait"
          initial={reduced ? false : { opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.7, ease: EASE_PREMIUM, delay: 0.1 }}
        >
          <NoirArtwork
            source={artist.thumbnail || undefined}
            world={world}
            seed={`artist:${artist.name}`}
            size={320}
            radius={0}
            pending={isLoading || identityPending}
          />
        </motion.div>

        <div className="noir-artist-hero-text">
          <p className="noir-artist-hero-label">{strings.artist.label}</p>
          <h1
            className={`noir-artist-hero-name${artist.name.length > 16 ? ' is-long' : ''}`}
            data-tip={artist.name}
          >
            {artist.name}
          </h1>
          {/* Fixed-height line: skeleton until the page reveals, then the meta fades in — never swaps text. */}
          <p className="noir-artist-hero-meta">
            {!revealed ? (
              <span className="noir-artist-hero-meta-skeleton" aria-hidden />
            ) : (
              <motion.span
                initial={reduced ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={MOTION.panel}
              >
                {[resolvedTags.slice(0, 2).join(' · '), formatCountry(artist.country)].filter(Boolean).join(' · ')}
                {playsLine && (
                  <span className="noir-artist-hero-plays">
                    {resolvedTags.length > 0 || artist.country ? ' · ' : ''}
                    {playsLine}
                  </span>
                )}
                {hasNamesakes && onShowNamesakes && (
                  <>
                    {resolvedTags.length > 0 || artist.country || playsLine ? ' · ' : ''}
                    <button type="button" onClick={onShowNamesakes} className="noir-artist-hero-namesakes noir-focus-ring">
                      {strings.artist.notThisArtist}
                    </button>
                  </>
                )}
              </motion.span>
            )}
          </p>
          <div className="mt-6 flex items-center gap-2">
            <motion.button
              type="button"
              disabled={unique.length === 0}
              onClick={popularMark.active ? popularMark.toggle : onPlayAll}
              className="noir-artist-play noir-focus-ring"
              style={{ background: palette.mark, color: palette.field }}
              aria-label={popularMark.running ? strings.artist.pause : strings.artist.play}
              whileTap={{ scale: 0.94 }}
              transition={MOTION.tap}
            >
              <NoirPlayPauseIcon playing={popularMark.running} size={22} />
            </motion.button>
            <button
              type="button"
              disabled={unique.length === 0}
              onClick={shuffleAll}
              className="noir-artist-icon noir-focus-ring"
              aria-label={strings.artist.shuffle}
              data-tip={strings.artist.shuffle}
            >
              <Shuffle className="h-[18px] w-[18px]" strokeWidth={1.9} />
            </button>
            {onStartRadio && (
              <button
                type="button"
                disabled={unique.length === 0}
                onClick={() => {
                  const seed = unique[0]?.track;
                  if (seed) onStartRadio(seed);
                }}
                className="noir-artist-icon noir-focus-ring"
                aria-label={strings.artist.startRadio}
                data-tip={strings.artist.startRadio}
              >
                <Radio className="h-[18px] w-[18px]" strokeWidth={1.9} />
              </button>
            )}
            <FollowButton name={artist.name} image={artist.thumbnail || undefined} />
          </div>
        </div>
      </motion.section>

      {/* Skeleton and page cross-fade (popLayout: the skeleton lifts out and fades while the page arrives). */}
      <div className="relative mt-10">
      <AnimatePresence mode="popLayout" initial={false}>
      {!revealed ? (
        // Exact-shape skeleton of Popular + Latest release; both reveal together.
        <motion.div
          key="skeleton"
          className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_240px]"
          aria-busy="true"
          aria-label={strings.artist.loading}
          exit={{ opacity: 0, transition: MOTION.panel }}
        >
          <section className="min-w-0">
            <h2 className="noir-section-title mb-4">{strings.artist.popular}</h2>
            <PopularSkeleton />
          </section>
          <section className="hidden min-w-0 lg:block">
            <h2 className="noir-section-title mb-4">{strings.artist.latestRelease}</h2>
            <div>
              <span className="noir-skeleton-box block aspect-square w-full max-w-[232px]" />
              <span className="noir-skeleton-box mt-3 block h-3 w-[60%]" />
              <span className="noir-skeleton-box mt-2 block h-2.5 w-[35%]" />
            </div>
          </section>
        </motion.div>
      ) : (
        <motion.div
          key="page"
          className={`grid gap-10 ${latestRelease ? 'lg:grid-cols-[minmax(0,1fr)_240px]' : 'grid-cols-1'}`}
          initial={reduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={MOTION.panel}
        >
        <section className="min-w-0 flex flex-col">
          <h2 className="noir-section-title mb-4">{strings.artist.popular}</h2>
          {/* The list shows once it is the size it will stay (five rows, or everything there is): a first track alone would collapse the skeleton and regrow. */}
          {unique.length > 0 && (!isLoading || unique.length >= POPULAR_COUNT) ? (
            <>
              <div
                className="noir-collection-list gap-0.5"
                style={{ '--hero-field': palette.field } as CSSProperties}
              >
                <AnimatePresence initial={false} mode="popLayout">
                  {visible.map(({ track, index }, i) => (
                    <motion.div
                      key={track.id}
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.28, ease: EASE_PREMIUM, delay: i >= POPULAR_COUNT ? (i - POPULAR_COUNT) * 0.025 : 0 }}
                    >
                      <NoirRankedSongRow
                        rank={i + 1}
                        track={track}
                        calm
                        isFavorite={isTrackFavorite(favorites, track)}
                        onPlay={() => (onPlayFromIndex ? onPlayFromIndex(index) : onSelectSong(track))}
                        onAddToQueue={onAddToQueue}
                        onPlayNext={onPlayNext}
                        onToggleFavorite={onToggleFavorite}
                      />
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
              {unique.length > POPULAR_COUNT && (
                <button type="button" onClick={() => setShowAll((v) => !v)} className="noir-link mt-3 px-3 noir-focus-ring">
                  {showAll ? strings.artist.showLess : strings.artist.showAll}
                </button>
              )}
            </>
          ) : isLoading ? (
            <PopularSkeleton />
          ) : loadFailed ? (
            <NoirStateNotice
              compact
              title={strings.artistFailed.title}
              description={strings.artistFailed.description}
              onRetry={onRetry}
            />
          ) : (
            <p className="py-8 text-[14px] text-[color:var(--noir-text-secondary)]">{strings.artist.empty}</p>
          )}
        </section>
        {latestRelease && (
          <section className="flex min-w-0 flex-col">
            <h2 className="noir-section-title mb-4">{strings.artist.latestRelease}</h2>
            <motion.div
              role="button"
              tabIndex={0}
              onClick={() => onSelectAlbum?.(latestRelease)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectAlbum?.(latestRelease);
                }
              }}
              className="noir-artist-latest group noir-focus-ring"
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={MOTION.reveal}
            >
              <div className="noir-artist-latest-cover">
                <NoirArtwork
                  source={latestRelease.image}
                  world={worldForCollection(`album:${latestRelease.id}`)}
                  seed={`album:${latestRelease.id}`}
                  size={240}
                  className="!h-full !w-full"
                />
                {onPlayAlbum && (
                  <motion.button
                    type="button"
                    className="noir-discover-release-play noir-play-round !h-11 !w-11 noir-focus-ring"
                    aria-label={`${strings.artist.playAlbum}: ${latestRelease.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlayAlbum(latestRelease);
                    }}
                    whileTap={{ scale: 0.94 }}
                    transition={MOTION.tap}
                  >
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </motion.button>
                )}
              </div>
              <span className="noir-song-title mt-3 block truncate">{latestRelease.title}</span>
              <span className="noir-song-meta mt-0.5 block truncate">
                {latestTypeLabel}
                {latestRelease.year ? ` · ${latestRelease.year}` : ''}
              </span>
            </motion.div>
          </section>
        )}
      </motion.div>
      )}
      </AnimatePresence>
      </div>

      {revealed && discography.length > 0 && (
        <section className="mt-12">
          <div className="mb-4 flex flex-wrap items-baseline gap-x-8 gap-y-2">
            <h2 className="noir-section-title">{strings.artist.discography}</h2>
            {showFilterTabs && (
              <div className="flex items-center gap-5" role="tablist" aria-label={strings.artist.discography}>
                {(
                  [
                    ['all', strings.artist.filterAll],
                    ['albums', strings.artist.filterAlbums],
                    ['singles', strings.artist.filterSingles],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={discogFilter === id}
                    onClick={() => setDiscogFilter(id)}
                    data-active={discogFilter === id}
                    className="noir-filter-tab noir-focus-ring cursor-pointer"
                  >
                    {label}
                    {discogFilter === id && (
                      <motion.span
                        layoutId="noir-discog-tab"
                        className="noir-filter-tab-mark"
                        transition={reduced ? { duration: 0 } : MOTION.panel}
                      />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
          <NoirHomeShelf>
            {filteredAlbums.map((album, i) => (
              <motion.div
                key={album.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectAlbum?.(album)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectAlbum?.(album);
                  }
                }}
                className="noir-collection-card noir-home-shelf-card group noir-focus-ring cursor-pointer"
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...MOTION.reveal, delay: stagger(i, 0.025) }}
              >
                <span className="relative block">
                  <NoirArtwork
                    source={album.image}
                    world={worldForCollection(`album:${album.id}`)}
                    seed={`album:${album.id}`}
                    size={168}
                  />
                  {onPlayAlbum && (
                    <motion.button
                      type="button"
                      className="noir-discover-release-play noir-play-round !h-10 !w-10 noir-focus-ring"
                      aria-label={`${strings.artist.playAlbum}: ${album.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onPlayAlbum(album);
                      }}
                      whileTap={{ scale: 0.94 }}
                      transition={MOTION.tap}
                    >
                      <Play className="ml-0.5 h-4 w-4 fill-current" />
                    </motion.button>
                  )}
                </span>
                <span className="min-w-0">
                  <span className="noir-song-title block truncate">{album.title}</span>
                  <span className="noir-song-meta mt-0.5 block truncate">
                    {album.year ? `${album.year} · ` : ''}
                    {album.recordType === 'single'
                      ? strings.artist.single
                      : album.recordType === 'ep'
                        ? strings.artist.ep
                        : strings.artist.album}
                  </span>
                </span>
              </motion.div>
            ))}
          </NoirHomeShelf>
        </section>
      )}

      {revealed && appearsOn.length > 0 && (
        <section className="mt-12">
          <h2 className="noir-section-title mb-4">{strings.artist.appearsOn}</h2>
          <NoirHomeShelf>
            {appearsOn.map(({ album, song }, i) => (
              <motion.div
                key={album.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectAlbum?.(album)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectAlbum?.(album);
                  }
                }}
                className="noir-collection-card noir-home-shelf-card group noir-focus-ring cursor-pointer"
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={withReducedMotion({ ...MOTION.reveal, delay: stagger(i, 0.025) })}
              >
                <span className="relative block">
                  <NoirArtwork
                    source={album.image}
                    world={worldForCollection(`album:${album.id}`)}
                    seed={`album:${album.id}`}
                    size={168}
                  />
                  <motion.button
                    type="button"
                    className="noir-discover-release-play noir-play-round !h-10 !w-10 noir-focus-ring"
                    aria-label={`${strings.playlist.play}: ${song.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectSong(song);
                    }}
                    whileTap={{ scale: 0.94 }}
                    transition={MOTION.tap}
                  >
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </motion.button>
                </span>
                <span className="min-w-0">
                  <span className="noir-song-title block truncate">{album.title}</span>
                  <span className="noir-song-meta mt-0.5 block truncate">{album.artist}</span>
                </span>
              </motion.div>
            ))}
          </NoirHomeShelf>
        </section>
      )}

      {revealed && workedWith.length >= 2 && (
        <section className="mt-12">
          <h2 className="noir-section-title mb-4">{strings.artist.workedWith}</h2>
          <NoirHomeShelf>
            {workedWith.map((collab, i) => {
              const song = collab.songs[0];
              const open = () =>
                onSelectArtist?.({
                  name: collab.name,
                  thumbnail: '',
                  // The shared song proves which artist this is (decision 010).
                  evidenceTitles: collab.songs.slice(0, 3).map((s) => s.title),
                });
              return (
                <motion.div
                  key={collab.name}
                  role="button"
                  tabIndex={0}
                  onClick={open}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      open();
                    }
                  }}
                  onMouseEnter={() =>
                    void prefetchArtistProfile({ name: collab.name, hintTitles: collab.songs.map((s) => s.title) })
                  }
                  className="noir-collection-card noir-home-shelf-card group noir-focus-ring cursor-pointer"
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...MOTION.reveal, delay: stagger(i, 0.025) }}
                >
                  <span className="relative block">
                    <NoirArtwork
                      source={song.thumbnail}
                      world={worldForCollection(`artist:${collab.name.toLowerCase()}`)}
                      seed={`artist:${collab.name}`}
                      size={168}
                    />
                    <motion.button
                      type="button"
                      className="noir-discover-release-play noir-play-round !h-10 !w-10 noir-focus-ring"
                      aria-label={strings.artist.playSharedSong(song.title)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectSong(song);
                      }}
                      whileTap={{ scale: 0.94 }}
                      transition={MOTION.tap}
                    >
                      <Play className="ml-0.5 h-4 w-4 fill-current" />
                    </motion.button>
                  </span>
                  <span className="min-w-0">
                    <span className="noir-song-title block truncate">{collab.name}</span>
                    <span className="noir-song-meta mt-0.5 block truncate">
                      {strings.artist.workedWithSongs(collab.songs.length, song.title)}
                    </span>
                  </span>
                </motion.div>
              );
            })}
          </NoirHomeShelf>
        </section>
      )}

      {revealed && similarArtists.length >= 3 && (
        <section className="mt-12">
          <h2 className="noir-section-title mb-4">{strings.artist.fansAlsoLike}</h2>
          <NoirHomeShelf>
            {similarArtists.map((sim) => {
              const simWorld = worldForCollection(`artist:${sim.name.toLowerCase()}`);
              return (
                <button
                  key={sim.name}
                  type="button"
                  onClick={() =>
                    onSelectArtist?.({
                      name: sim.name,
                      thumbnail: sim.image || '',
                      deezerId: sim.deezerId,
                    })
                  }
                  onMouseEnter={() =>
                    void prefetchArtistProfile({
                      name: sim.name,
                      deezerId: sim.deezerId,
                    })
                  }
                  onFocus={() =>
                    void prefetchArtistProfile({
                      name: sim.name,
                      deezerId: sim.deezerId,
                    })
                  }
                  className="noir-home-artist group noir-focus-ring"
                >
                  <span className="noir-home-artist-art">
                    {sim.image ? (
                      <img
                        src={sim.image}
                        alt=""
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <NoirDitherCover
                        world={simWorld}
                        seed={`artist:${sim.name}`}
                        size={108}
                        radius={999}
                      />
                    )}
                  </span>
                  <span className="noir-song-title mt-3 block truncate text-center">
                    {sim.name}
                  </span>
                </button>
              );
            })}
          </NoirHomeShelf>
        </section>
      )}

      {revealed && timeline && (
        <motion.section
          className="mt-12"
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={withReducedMotion(MOTION.panel)}
        >
          <h2 className="noir-section-title mb-4">{strings.artist.youAnd(artist.name)}</h2>
          <div className="noir-artist-you">
            <div className="min-w-0">
              <NoirArtistTimeline
                weeks={timeline.weeks}
                peakWeek={timeline.peakWeek}
                seed={artistKey}
                className="noir-artist-you-strip"
              />
              <div className="noir-artist-you-axis" aria-hidden>
                <span>{new Date(timeline.from + 7 * 86_400_000).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</span>
                <span>{strings.artist.youNow}</span>
              </div>
            </div>
            <dl className="noir-artist-about-facts">
              <div>
                <dt>{strings.artist.youPlays}</dt>
                <dd>{timeline.plays}</dd>
              </div>
              <div>
                <dt>{strings.artist.youListened}</dt>
                <dd>{formatListened(timeline.listenedMs)}</dd>
              </div>
              <div>
                <dt>{strings.artist.youFirst}</dt>
                <dd>{new Date(timeline.firstAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</dd>
              </div>
              {timeline.topTrack && (
                <div>
                  <dt>{strings.artist.youMost}</dt>
                  <dd className="truncate">{timeline.topTrack.title}</dd>
                </div>
              )}
            </dl>
          </div>
        </motion.section>
      )}

      {revealed && artistBio && bioVerified && (
        <motion.section
          className="mt-12"
          initial={reduced ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={MOTION.panel}
        >
          <h2 className="noir-section-title mb-4">{strings.artist.aboutArtist(artist.name)}</h2>
          {/* Text only: the hero already carries the portrait (one graphic beat per screen). */}
          <div className="noir-artist-about">
            <div className="min-w-0">
              <p
                ref={bioRef}
                className={`noir-artist-about-bio${bioExpanded ? ' is-expanded' : ''}`}
              >
                {artistBio.text}
              </p>
              {(bioOverflows || bioExpanded) && (
                <button
                  type="button"
                  onClick={() => setBioExpanded((prev) => !prev)}
                  className="noir-link mt-3 noir-focus-ring"
                >
                  {bioExpanded ? strings.artist.readLess : strings.artist.readMore}
                </button>
              )}
            </div>
            <dl className="noir-artist-about-facts">
              {formatCountry(artist.country) && (
                <div>
                  <dt>{strings.artist.factFrom}</dt>
                  <dd>{formatCountry(artist.country)}</dd>
                </div>
              )}
              {albumCount > 0 && (
                <div>
                  <dt>{strings.artist.factAlbums}</dt>
                  <dd>{albumCount}</dd>
                </div>
              )}
              {singleCount > 0 && (
                <div>
                  <dt>{strings.artist.factSingles}</dt>
                  <dd>{singleCount}</dd>
                </div>
              )}
              <div>
                <dt>{strings.artist.factSource}</dt>
                <dd>
                  {artistBio.source === 'lastfm' ? strings.artist.sourceLastFm : strings.artist.sourceWikipedia}
                </dd>
              </div>
            </dl>
          </div>
        </motion.section>
      )}
    </div>
  );
}

/** Follow puts the artist in your Library (and on Home's Your library). Toast with Undo, like every reversible action. */
function FollowButton({ name, image }: { name: string; image?: string }) {
  const followed = useSavedArtists().some((a) => a.name.trim().toLowerCase() === name.trim().toLowerCase());
  return (
    <button
      type="button"
      className="noir-field-pill noir-focus-ring"
      data-on={followed || undefined}
      aria-pressed={followed}
      onClick={() => {
        const { following, undo } = toggleFollowArtist(name, image);
        // Following: the portrait flies to Library. Unfollowing: only the pill empties.
        if (following) flyToLibrary(document.querySelector<HTMLElement>('.noir-artist-hero-portrait .noir-artwork'));
        noirToast({
          text: following ? strings.artist.followed(name) : strings.artist.unfollowed(name),
          cover: image,
          action: { label: strings.songMenu.undo, onClick: undo },
        });
      }}
    >
      {followed ? <Check className="h-4 w-4" strokeWidth={2} /> : <Plus className="h-4 w-4" strokeWidth={2} />}
      {followed ? strings.artist.following : strings.artist.follow}
    </button>
  );
}
