import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { getSongChangeDir, songSwapVariants } from '../../../utils/songChange';
import { useGraphicsTheme } from '../../../utils/graphicsTheme';
import { AnimatePresence, motion, Reorder, useIsPresent } from 'motion/react';
import { Compass, Heart, Plus, Radio, Shuffle, X } from 'lucide-react';
import { SearchResult } from '../../../types';
import { getPlaybackSongKey } from '../../../utils/playbackSongKey';
import { isDetailHandoffFresh } from './NoirDetailOverlay';
import { EASE_PREMIUM, MOTION, prefersReducedMotion, withReducedMotion } from '../../../utils/motionPresets';
import { strings } from '../../../constants/strings';
import { NoirMark } from './NoirMark';
import { NoirLyricsColumn } from './NoirLyricsColumn';
import { noirToast } from './NoirToast';
import { openSongMenu, SongRowOptions } from '../../SongRowOptions';
import { displayArtistName } from '../../../utils/stringUtils';
import { hasRealArtwork } from '../../../utils/artwork';
import { coverLightness, renderGrainField, worldForCollection } from '../../../utils/ditherCover';
import { NoirDitherCover } from './NoirDitherCover';
import type { LyricLine } from '../../../types';

type NowPlayingSong = {
  title: string;
  artist: string;
  artworkUrl: string;
  videoId?: string;
  audioUrl?: string;
};

type NoirNowPlayingViewProps = {
  song: NowPlayingSong;
  queue: SearchResult[];
  colors?: { primary: string; secondary: string; accent: string } | null;
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  onStartRadio?: () => void;
  onOpenArtist?: () => void;
  onOpenQueueSource?: () => void;
  favoriteTracks?: SearchResult[];
  quickAddTracks?: SearchResult[];
  onAddToQueue?: (track: SearchResult, options?: { silent?: boolean }) => void;
  onOpenDiscover?: () => void;
  onSelectFromQueue: (id: string) => void;
  onRemoveFromQueue?: (id: string) => void;
  onClearQueue?: () => (() => void) | void;
  onShuffleQueue?: () => void;
  onReorderQueue?: (orderedUpNextIds: string[]) => void;
  playback?: { currentTime: number; duration: number; isPlaying: boolean };
  queueSource?: string;
  showLyrics?: boolean;
  lyricsMissingNotice?: boolean;
  onShowLyrics?: (show: boolean) => void;
  lyrics?: LyricLine[];
  isLoadingLyrics?: boolean;
  isLyricsSynced?: boolean;
  currentLyricIndex?: number;
  lyricsOffset?: number;
  onNudgeLyrics?: (deltaSeconds: number) => void;
  onResetLyricsOffset?: () => void;
  sidePanelOpen?: boolean;
};

const sheetEase = EASE_PREMIUM;
/** Stand-in length for queue songs whose duration isn't known yet (pop/rock average ≈ 3:15). */
const TYPICAL_SONG_SEC = 195;
/** Queue length footer ("~1 h 21 min left") is built but hidden: it crowded the rail. Flip to bring it back. */
const SHOW_QUEUE_LENGTH = false;
const BATCH_SIZE = 10;
const SHUFFLE_SETTLE_MS = 540;

function shuffled<T>(items: T[]): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

function uniqueByKey(tracks: SearchResult[]): SearchResult[] {
  const seen = new Set<string>();
  return tracks.filter((track) => {
    const key = getPlaybackSongKey(track) ?? track.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const QUEUE_RAIL_WIDTH = 360;

/** Track change: covers move like a deck — in from the side you're heading, out the other. */
const deckVariants = {
  enter: (dir: 1 | -1) => ({ opacity: 0, x: `${dir * 38}%`, scale: 0.94, rotate: dir * 2.5 }),
  center: { opacity: 1, x: '0%', scale: 1, rotate: 0 },
  exit: (dir: 1 | -1) => ({ opacity: 0, x: `${dir * -30}%`, scale: 0.92, rotate: dir * -2 }),
};

function useGrainField(source: string | undefined, enabled: boolean) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled || !source) {
      setUrl(null);
      return;
    }
    let cancelled = false;
    renderGrainField(source)
      .then((next) => !cancelled && setUrl(next))
      .catch(() => !cancelled && setUrl(null));
    return () => {
      cancelled = true;
    };
  }, [source, enabled]);
  return url;
}

/** The atmosphere may add at most this much brightness (opacity × cover lightness): pale covers stay dark-led. */
const ATMOSPHERE_MAX_LIGHT = 0.14;

/** 1 for ordinary covers, less for pale ones, so `opacity × lightness` never passes ATMOSPHERE_MAX_LIGHT. */
function useAtmosphereScale(source: string | undefined, baseOpacity: number) {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    if (!source) {
      setScale(1);
      return;
    }
    let cancelled = false;
    coverLightness(source).then((light) => {
      if (cancelled) return;
      setScale(light > 0 ? Math.min(1, ATMOSPHERE_MAX_LIGHT / (baseOpacity * light)) : 1);
    });
    return () => {
      cancelled = true;
    };
  }, [source, baseOpacity]);
  return scale;
}

function useStackedLayout() {
  const query = '(max-width: 960px)';
  const [stacked, setStacked] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setStacked(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);
  return stacked;
}

export function NoirNowPlayingView({
  song,
  queue,
  colors,
  isFavorite = false,
  onToggleFavorite,
  onStartRadio,
  onOpenArtist,
  onOpenQueueSource,
  favoriteTracks = [],
  quickAddTracks = [],
  onAddToQueue,
  onOpenDiscover,
  onSelectFromQueue,
  onRemoveFromQueue,
  onClearQueue,
  onShuffleQueue,
  onReorderQueue,
  playback = { currentTime: 0, duration: 0, isPlaying: false },
  queueSource,
  showLyrics = false,
  lyricsMissingNotice = false,
  onShowLyrics,
  lyrics = [],
  isLoadingLyrics = false,
  isLyricsSynced = false,
  currentLyricIndex = -1,
  lyricsOffset = 0,
  onNudgeLyrics,
  onResetLyricsOffset,
  sidePanelOpen = true,
}: NoirNowPlayingViewProps) {
  const reduced = prefersReducedMotion();
  const songDir = getSongChangeDir();
  const swapVariants = songSwapVariants(reduced);
  // "Playing from Desperado" under the song Desperado says nothing: show a source only when it adds one.
  const showSource = !!queueSource && queueSource.trim().toLowerCase() !== song.title.trim().toLowerCase();
  const stacked = useStackedLayout();
  // Graphics theme: grain = dither atmosphere, heat = the soft glow.
  const atmosphere = useGraphicsTheme() === 'grain' ? 'grain' : 'glow';
  const grainUrl = useGrainField(hasRealArtwork(song.artworkUrl) ? song.artworkUrl : undefined, atmosphere === 'grain');
  const atmosphereScale = useAtmosphereScale(
    hasRealArtwork(song.artworkUrl) ? song.artworkUrl : undefined,
    atmosphere === 'grain' ? 0.42 : 0.28
  );
  /** While cover flies home, keep layoutId mounted but fade everything else so title/queue don't ghost. */
  const isPresent = useIsPresent();
  // A page opened from here: the cover just fades with the rest instead of flying over that page.
  const handingOff = !isPresent && isDetailHandoffFresh();
  const chromeFade = {
    opacity: isPresent ? 1 : 0,
    transition: { duration: reduced ? 0.1 : 0.16, ease: sheetEase },
  };
  const currentKey = getPlaybackSongKey(song);
  const currentIndex = currentKey
    ? queue.findIndex((item) => getPlaybackSongKey(item) === currentKey)
    : -1;
  // Queue actions (select, remove, reorder) are by id, so a song queued twice shows once.
  const seenIds = new Set<string>();
  const upNext = (
    currentIndex >= 0
      ? queue.slice(currentIndex + 1)
      : queue.filter((item) => getPlaybackSongKey(item) !== currentKey)
  ).filter((item) => !seenIds.has(item.id) && !!seenIds.add(item.id));

  // With the queue rail open the source moves there; the slot stays so the title block never shifts.
  const sourceInRail = sidePanelOpen && upNext.length > 0;
  const [order, setOrder] = useState(() => upNext.map((track) => track.id));
  const orderRef = useRef(order);
  orderRef.current = order;
  /** 'shuffle' = soft settle after Shuffle; 'drag' = snappy 120 ms settle. */
  const [layoutMode, setLayoutMode] = useState<'drag' | 'shuffle'>('drag');
  const [shufflePulse, setShufflePulse] = useState(0);
  const shuffleResetRef = useRef<number | null>(null);
  /** Set while a row click is skipping ahead: the rows it jumps over sweep up, the rest glide into place. */
  const skipRef = useRef<{ sel: number } | null>(null);
  const skipResetRef = useRef<number | null>(null);
  const skipTo = (index: number, id: string) => {
    if (skipResetRef.current != null) window.clearTimeout(skipResetRef.current);
    skipRef.current = { sel: index };
    skipResetRef.current = window.setTimeout(() => {
      skipRef.current = null;
      skipResetRef.current = null;
    }, 1200);
    onSelectFromQueue(id);
  };
  useEffect(() => {
    setOrder(upNext.map((track) => track.id));
  }, [upNext.map((track) => track.id).join('\0')]);

  const triggerShuffle = () => {
    if (!onShuffleQueue || upNext.length < 2) return;
    if (shuffleResetRef.current != null) window.clearTimeout(shuffleResetRef.current);
    setLayoutMode('shuffle');
    setShufflePulse((n) => n + 1);
    shuffleResetRef.current = window.setTimeout(() => {
      setLayoutMode('drag');
      shuffleResetRef.current = null;
    }, SHUFFLE_SETTLE_MS);
    onShuffleQueue();
  };

  useEffect(
    () => () => {
      if (shuffleResetRef.current != null) window.clearTimeout(shuffleResetRef.current);
      if (skipResetRef.current != null) window.clearTimeout(skipResetRef.current);
    },
    []
  );

  // Deck direction for the cover swap: forward when the new song sits later in the queue, back when earlier.
  const prevDeckRef = useRef<{ key: string; index: number; dir: 1 | -1 }>({ key: '', index: -1, dir: 1 });
  let deckDir: 1 | -1 = prevDeckRef.current.dir;
  if (prevDeckRef.current.key && prevDeckRef.current.key !== (currentKey ?? '')) {
    deckDir =
      songDir === 'prev'
        ? -1
        : songDir === 'next'
          ? 1
          : currentIndex >= 0 && prevDeckRef.current.index >= 0 && currentIndex < prevDeckRef.current.index
            ? -1
            : 1;
  }
  useEffect(() => {
    prevDeckRef.current = { key: currentKey ?? '', index: currentIndex, dir: deckDir };
  });

  // Exact when every song knows its length; otherwise an estimate (unknown songs count as a typical
  // 3:15), marked with "~" so it never passes for a measured number.
  const knownSec = upNext.reduce((sum, track) => sum + Math.max(0, track.duration ?? 0), 0);
  const unknownCount = upNext.filter((track) => !((track.duration ?? 0) > 0)).length;
  const totalSec = upNext.length > 0 ? knownSec + unknownCount * TYPICAL_SONG_SEC : null;
  const totalIsEstimate = unknownCount > 0;
  const byId = new Map(upNext.map((track) => [track.id, track]));
  const orderedUpNext = order.map((id) => byId.get(id)).filter((track): track is SearchResult => !!track);
  const songKey = currentKey ?? `${song.title}::${song.artist}`;
  // A saved favorite has no videoId until it plays, so its key differs from the playing copy of itself:
  // match on title + artist too, or the current song gets offered as "add" and adds nothing.
  const sameSong = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const isCurrentSong = (track: SearchResult) =>
    getPlaybackSongKey(track) === currentKey ||
    (sameSong(track.title, song.title) && sameSong(track.artist, song.artist));
  const favoriteAdds = uniqueByKey(favoriteTracks.filter((track) => !isCurrentSong(track)));
  const recentAdds = uniqueByKey(quickAddTracks.filter((track) => !isCurrentSong(track)));
  const quickAddSource = favoriteAdds.length > 0 ? 'favorites' : recentAdds.length > 0 ? 'recents' : null;
  const addPool = favoriteAdds.length > 0 ? favoriteAdds : recentAdds;
  const quickAdds = addPool.slice(0, 3);

  const addTracks = (tracks: SearchResult[]) => {
    if (!onAddToQueue || tracks.length === 0) return;
    tracks.forEach((track) => onAddToQueue(track, { silent: true }));
    noirToast({
      text: tracks.length === 1 ? strings.nextUp.addedOne : strings.nextUp.addedMany(tracks.length),
      cover: tracks[0].thumbnail,
      action: onRemoveFromQueue
        ? { label: strings.nextUp.undo, onClick: () => tracks.forEach((track) => onRemoveFromQueue(track.id)) }
        : undefined,
    });
  };

  const clearQueue = () => {
    const restore = onClearQueue?.();
    noirToast({
      text: strings.nextUp.queueCleared,
      action: restore ? { label: strings.nextUp.undo, onClick: restore } : undefined,
    });
  };

  return (
    <div className={`noir-now-playing${sidePanelOpen ? '' : ' is-side-collapsed'}`}>
      <motion.div
        className={`noir-now-playing-atmosphere is-bleed${atmosphere === 'grain' ? ' is-grain' : ''}`}
        aria-hidden
        initial={{ opacity: 0 }}
        animate={{ opacity: isPresent ? 1 : 0 }}
        transition={
          isPresent
            ? { duration: reduced ? 0.2 : 0.7, ease: sheetEase, delay: reduced ? 0 : 0.2 }
            : chromeFade.transition
        }
      >
        <AnimatePresence mode="sync" initial={false}>
          {atmosphere === 'grain' ? (
            grainUrl ? (
              <motion.img
                key={grainUrl}
                src={grainUrl}
                alt=""
                className="noir-now-playing-atmosphere-grain"
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.42 * atmosphereScale }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduced ? 0.2 : 0.9, ease: sheetEase }}
              />
            ) : null
          ) : hasRealArtwork(song.artworkUrl) ? (
            <motion.img
              key={song.artworkUrl}
              src={song.artworkUrl}
              alt=""
              className="noir-now-playing-atmosphere-img"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.28 * atmosphereScale }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduced ? 0.2 : 0.8, ease: sheetEase }}
            />
          ) : null}
        </AnimatePresence>
        {atmosphere === 'glow' && (
        <motion.div
          key={songKey + '-wash'}
          className="noir-now-playing-atmosphere-wash"
          initial={{ opacity: 0 }}
          animate={{ opacity: 0.55 * atmosphereScale }}
          transition={{ duration: reduced ? 0.2 : 0.8, ease: sheetEase }}
          style={
            colors
              ? {
                  background: `radial-gradient(ellipse 80% 70% at 28% 58%, ${colors.primary} 0%, transparent 62%), radial-gradient(ellipse 50% 50% at 70% 20%, ${colors.secondary} 0%, transparent 55%)`,
                }
              : undefined
          }
        />
        )}
      </motion.div>

      <div className="noir-now-playing-stage">
        {/* Keep loading in place; a confirmed missing result gives one quiet notice before returning. */}
        <div
          className={`noir-now-playing-stage-row${showLyrics ? ' has-lyrics' : ''}${lyricsMissingNotice ? ' is-lyrics-returning' : ''}`}
          style={{ '--np-return-duration': `${withReducedMotion(MOTION.lyricsReturn).duration}s` } as CSSProperties}
        >
          <div className="noir-now-playing-identity">
            <motion.div
              layoutId={reduced ? undefined : 'np-cover'}
              // Measure only when the slot can move. Otherwise every playback tick re-measures mid-flight
              // and restarts the shared crossfade from transparent (the dip was playing-only).
              layoutDependency={`${showLyrics}|${sidePanelOpen}`}
              className="noir-now-playing-art-slot"
              style={{ borderRadius: 18, boxShadow: '0 28px 80px rgba(0,0,0,0.55)' }}
              // Closing: this copy flies into the bar under the crossfade's exit opacity. When the flight
              // ends the projection lets go, and if the unmount lands a frame later the element shows its
              // own opacity at full size over the page underneath. Its own opacity is 0 while exiting.
              // Reopened mid-close (presence flips back): snap to 1, the flight does the visual work.
              animate={{ opacity: isPresent ? 1 : 0 }}
              transition={{
                type: 'spring',
                stiffness: 320,
                damping: 34,
                mass: 0.85,
                opacity: isPresent ? { duration: 0 } : { duration: reduced || handingOff ? 0.1 : 0.14, ease: 'easeOut' },
              }}
            >
              <AnimatePresence mode="sync" initial={false} custom={deckDir}>
                {hasRealArtwork(song.artworkUrl) ? (
                  <motion.img
                    key={song.artworkUrl}
                    src={song.artworkUrl}
                    alt=""
                    className="noir-now-playing-art"
                    custom={deckDir}
                    variants={deckVariants}
                    initial={reduced ? { opacity: 0 } : 'enter'}
                    animate="center"
                    exit={reduced ? { opacity: 0 } : 'exit'}
                    transition={
                      reduced
                        ? { duration: 0.2 }
                        : { ...MOTION.settle, opacity: { duration: 0.22 } }
                    }
                  />
                ) : (
                  <motion.div
                    key={`dither:${songKey}`}
                    className="noir-now-playing-art overflow-hidden"
                    custom={deckDir}
                    variants={deckVariants}
                    initial={reduced ? { opacity: 0 } : 'enter'}
                    animate="center"
                    exit={reduced ? { opacity: 0 } : 'exit'}
                    transition={
                      reduced
                        ? { duration: 0.2 }
                        : { ...MOTION.settle, opacity: { duration: 0.22 } }
                    }
                  >
                    <NoirDitherCover
                      world={worldForCollection(songKey)}
                      seed={songKey}
                      size={320}
                      radius={0}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
            <motion.div
              className="relative min-w-0"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={
                isPresent
                  ? { opacity: 1, y: 0 }
                  : { opacity: 0, y: 0, transition: chromeFade.transition }
              }
              transition={{ duration: reduced ? 0.15 : 0.34, ease: sheetEase, delay: reduced ? 0 : 0.1 }}
            >
              {/* In step with the cover deck: the new title arrives at once, the old steps out on top. */}
              <AnimatePresence mode="popLayout" initial={false} custom={songDir}>
                <motion.div
                  key={songKey}
                  className="min-w-0"
                  custom={songDir}
                  variants={swapVariants}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                >
                  <h1 className="noir-now-playing-title">{song.title}</h1>
                  <div className="mt-2 flex items-center gap-3">
                    {onOpenArtist ? (
                      <button
                        type="button"
                        onClick={onOpenArtist}
                        className="noir-now-playing-artist !mt-0 text-left hover:underline noir-focus-ring rounded-sm"
                        data-tip={strings.songMenu.goToArtist}
                      >
                        {song.artist}
                      </button>
                    ) : (
                      <p className="noir-now-playing-artist !mt-0">{song.artist}</p>
                    )}
                    {onStartRadio && (
                      <button
                        type="button"
                        onClick={onStartRadio}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[color:var(--noir-text-secondary)] hover:bg-white/[0.08] hover:text-white noir-focus-ring"
                        aria-label={strings.songMenu.startRadio}
                        data-tip={strings.songMenu.startRadio}
                      >
                        <Radio className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                    )}
                    {onToggleFavorite && (
                      <button
                        type="button"
                        onClick={onToggleFavorite}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[color:var(--noir-text-secondary)] hover:bg-white/[0.08] hover:text-white noir-focus-ring"
                        aria-label={isFavorite ? strings.search.removeFavorite : strings.search.addFavorite}
                        data-tip={isFavorite ? strings.search.removeFavorite : strings.search.addFavorite}
                      >
                        <Heart
                          className={`h-4 w-4 ${isFavorite ? 'fill-current text-[color:var(--noir-accent)]' : ''}`}
                          strokeWidth={isFavorite ? 0 : 1.75}
                        />
                      </button>
                    )}
                  </div>
                  {/* Source lives in the queue rail header when that's visible — never twice. */}
                  {showSource && (
                    <div
                      className="noir-now-playing-meta"
                      data-hidden={sourceInRail ? 'true' : undefined}
                      aria-hidden={sourceInRail || undefined}
                      {...(sourceInRail ? { inert: '' } : {})}
                    >
                      {onOpenQueueSource ? (
                        <button
                          type="button"
                          className="noir-now-playing-source noir-focus-ring rounded-sm"
                          onClick={onOpenQueueSource}
                          data-tip={strings.nowPlaying.openSource}
                        >
                          {strings.nowPlaying.playingFrom(queueSource)}
                        </button>
                      ) : (
                        <p className="noir-now-playing-source">{strings.nowPlaying.playingFrom(queueSource)}</p>
                      )}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            </motion.div>
          </div>

          <AnimatePresence initial={false}>
            {showLyrics && (
              <motion.div
                key="stage-lyrics"
                className="noir-now-playing-stage-lyrics"
                initial={reduced ? { opacity: 0 } : { opacity: 0, x: 20 }}
                animate={
                  isPresent
                    ? { opacity: 1, x: 0 }
                    : { opacity: 0, transition: chromeFade.transition }
                }
                exit={
                  reduced
                    ? { opacity: 0 }
                    : lyricsMissingNotice
                    ? { opacity: 0, transition: withReducedMotion(MOTION.panel) }
                    : { opacity: 0, x: 12, transition: { duration: 0.24, ease: sheetEase } }
                }
                transition={{ duration: reduced ? 0.15 : 0.36, ease: sheetEase }}
              >
                <div className="noir-now-playing-stage-lyrics-inner">
                  <NoirLyricsColumn
                    lyrics={lyrics}
                    isLoading={isLoadingLyrics}
                    isSynced={isLyricsSynced}
                    missingNotice={lyricsMissingNotice}
                    currentIndex={currentLyricIndex}
                    isPlaying={playback.isPlaying}
                    offset={lyricsOffset}
                    onNudge={onNudgeLyrics}
                    onResetOffset={onResetLyricsOffset}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {sidePanelOpen && (
          <motion.aside
            key="np-side"
            className={`noir-now-playing-queue${atmosphere === 'grain' ? ' is-over-grain' : ''}`}
            aria-label={strings.nextUp.title}
            /* Side-by-side: the rail opens in width so the stage reflows with it instead of snapping. */
            initial={reduced || stacked ? { opacity: 0 } : { opacity: 0, width: 0 }}
            animate={
              isPresent
                ? reduced || stacked
                  ? { opacity: 1 }
                  : { opacity: 1, width: QUEUE_RAIL_WIDTH }
                : { opacity: 0, transition: chromeFade.transition }
            }
            exit={
              reduced || stacked
                ? { opacity: 0 }
                : { opacity: 0, width: 0, transition: { ...MOTION.settle, opacity: { duration: 0.16 } } }
            }
            transition={reduced ? { duration: 0.15 } : { ...MOTION.settle, opacity: { duration: 0.24, delay: 0.08 } }}
          >
            <div className="noir-now-playing-queue-inner">
            <div className="noir-now-playing-side-header">
              <div className="noir-now-playing-side-header-text min-w-0">
                <p className="text-[14px] font-medium text-[color:var(--noir-text-primary)]">
                  {strings.nextUp.title}
                  {upNext.length > 0 && (
                    <motion.span
                      key={upNext.length}
                      className="noir-queue-count"
                      initial={reduced ? false : { opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={withReducedMotion({ duration: 0.28, ease: EASE_PREMIUM, delay: 0.12 })}
                    >
                      {upNext.length}
                    </motion.span>
                  )}
                </p>
                {showSource && upNext.length > 0 && (
                  <p className="noir-now-playing-side-source">{strings.nextUp.playingFrom(queueSource)}</p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {upNext.length > 0 && onShuffleQueue && (
                  <motion.button
                    type="button"
                    className="inline-flex items-center gap-1.5 text-[12px] text-[color:var(--noir-text-tertiary)] hover:text-white noir-focus-ring"
                    onClick={triggerShuffle}
                    whileTap={reduced ? undefined : { scale: 0.96 }}
                    transition={MOTION.tap}
                    aria-label={strings.nextUp.shuffle}
                  >
                    <motion.span
                      className="inline-flex"
                      animate={{ rotate: shufflePulse * 360 }}
                      transition={{ duration: 0.5, ease: EASE_PREMIUM }}
                    >
                      <Shuffle className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </motion.span>
                    {strings.nextUp.shuffle}
                  </motion.button>
                )}
                {upNext.length > 0 && onClearQueue && (
                  <button
                    type="button"
                    className="text-[12px] text-[color:var(--noir-text-tertiary)] hover:text-white noir-focus-ring"
                    onClick={clearQueue}
                  >
                    {strings.nextUp.clear}
                  </button>
                )}
              </div>
            </div>

            {/* Empty ↔ list: the empty card steps out, then the lineup fades in — never a hard swap. */}
            <AnimatePresence mode="popLayout" initial={false}>
            {upNext.length === 0 ? (
              <motion.div
                key={`empty:${quickAddSource ?? 'none'}`}
                className="noir-now-playing-queue-empty px-2 pt-1"
                initial={{ opacity: 0, y: reduced ? 0 : 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.12, ease: 'easeOut' } }}
                transition={withReducedMotion(MOTION.panel)}
              >
                <p className="flex items-center gap-2 text-[17px] font-semibold leading-tight tracking-[-0.02em] text-[color:var(--noir-text-primary)]">
                  <NoirMark size={14} />
                  {strings.nextUp.emptyTitle}
                </p>
                <p className="mt-2 max-w-[232px] text-[13px] leading-[1.45] text-[color:var(--noir-text-secondary)]">
                  {quickAddSource === 'favorites'
                    ? strings.nextUp.emptyFromFavorites
                    : quickAddSource === 'recents'
                      ? strings.nextUp.emptyFromRecents
                      : strings.nextUp.emptyNothing}
                </p>

                {onAddToQueue && quickAdds.length > 0 && (
                  <div className="noir-queue-empty-covers mt-4">
                    {/* A picked cover leaves, the others glide over and the next one settles in — no jumps. */}
                    <AnimatePresence mode="popLayout" initial={false}>
                    {quickAdds.map((track, i) => (
                      <motion.button
                        type="button"
                        key={track.id}
                        layout={!reduced}
                        onClick={() => addTracks([track])}
                        className="group min-w-0 text-left noir-focus-ring"
                        data-tip={strings.nextUp.addOne(track.title)}
                        initial={{ opacity: 0, y: reduced ? 0 : 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: reduced ? 1 : 0.94, transition: { duration: 0.14 } }}
                        transition={withReducedMotion({ ...MOTION.panel, delay: 0.06 + i * 0.04 })}
                      >
                        <span className="relative block overflow-hidden rounded-[var(--noir-radius-sm)]">
                          {hasRealArtwork(track.thumbnail) ? (
                            <img
                              src={track.thumbnail}
                              alt=""
                              className="noir-queue-empty-cover transition-transform duration-300 group-hover:scale-[1.04]"
                            />
                          ) : (
                            <span className="noir-queue-empty-cover block overflow-hidden">
                              <NoirDitherCover
                                world={worldForCollection(track.id)}
                                seed={track.id}
                                size={72}
                                radius={0}
                              />
                            </span>
                          )}
                          <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-white opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
                            <Plus className="h-4 w-4" strokeWidth={2} />
                          </span>
                        </span>
                        <span className="noir-queue-empty-cover-title">{track.title}</span>
                      </motion.button>
                    ))}
                    </AnimatePresence>
                  </div>
                )}

                <div className="mt-5 flex flex-wrap items-center gap-2">
                  {onAddToQueue && addPool.length > 0 ? (
                    <>
                      <button
                        type="button"
                        className="noir-button-primary noir-focus-ring"
                        onClick={() => addTracks(shuffled(addPool).slice(0, BATCH_SIZE))}
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={2.25} />
                        {strings.nextUp.addBatch(Math.min(BATCH_SIZE, addPool.length))}
                      </button>
                      {addPool.length > BATCH_SIZE && (
                        <button
                          type="button"
                          className="noir-button-secondary noir-focus-ring"
                          onClick={() => addTracks(shuffled(addPool))}
                        >
                          <Shuffle className="h-3.5 w-3.5" strokeWidth={2} />
                          {strings.nextUp.shuffleAll}
                        </button>
                      )}
                    </>
                  ) : (
                    onOpenDiscover && (
                      <button type="button" className="noir-button-secondary noir-focus-ring" onClick={onOpenDiscover}>
                        <Compass className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {strings.nextUp.browseDiscover}
                      </button>
                    )
                  )}
                </div>
              </motion.div>
            ) : (
              <Reorder.Group
                key="lineup"
                axis="y"
                values={order}
                onReorder={setOrder}
                className="flex flex-col gap-0.5"
                /* Empty → filled: the lineup is drawn down from the top like a curtain, rows standing still. */
                initial={reduced ? { opacity: 0 } : { opacity: 0, clipPath: 'inset(0 0 100% 0)' }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, clipPath: 'inset(0 0 0% 0)' }}
                transition={withReducedMotion({
                  clipPath: { duration: 0.6, ease: EASE_PREMIUM },
                  opacity: { duration: 0.3, ease: 'easeOut' },
                })}
              >
                <AnimatePresence initial={false} custom={skipRef.current}>
                  {orderedUpNext.map((track, index) => (
                    <QueueTrackItem
                      key={track.id}
                      track={track}
                      index={index}
                      layoutMode={layoutMode}
                      shufflePulse={shufflePulse}
                      onDragEnd={() => onReorderQueue?.(orderRef.current)}
                      onSelect={() => skipTo(index, track.id)}
                      onRemove={onRemoveFromQueue ? () => onRemoveFromQueue(track.id) : undefined}
                      onAddToQueue={onAddToQueue}
                    />
                  ))}
                </AnimatePresence>
              </Reorder.Group>
            )}
            </AnimatePresence>
            {SHOW_QUEUE_LENGTH && upNext.length > 0 && totalSec != null && (
              <p className="noir-queue-foot">
                {totalIsEstimate ? '~' : ''}
                {strings.nextUp.totalLength(totalSec)} left
              </p>
            )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}

type QueueTrackItemProps = {
  track: SearchResult;
  index: number;
  layoutMode: 'drag' | 'shuffle';
  shufflePulse: number;
  onDragEnd: () => void;
  onSelect: () => void;
  onRemove?: () => void;
  onAddToQueue?: (track: SearchResult, options?: { silent?: boolean }) => void;
};

function QueueTrackItem({
  track,
  index,
  layoutMode,
  shufflePulse,
  onDragEnd,
  onSelect,
  onRemove,
  onAddToQueue,
}: QueueTrackItemProps) {
  const draggedRef = useRef(false);
  const reduced = prefersReducedMotion();
  const shuffling = layoutMode === 'shuffle' && !reduced && shufflePulse > 0;
  const stagger = Math.min(index, 8) * 0.01;

  const layoutTransition = shuffling
    ? {
        type: 'spring' as const,
        stiffness: 300,
        damping: 34,
        mass: 0.92,
        delay: stagger,
      }
    : { duration: 0.12, ease: EASE_PREMIUM };

  // Skipping ahead to row N: rows above it sweep up in a quick wave, the chosen one glides toward the
  // cover (it is the song now), and every leaving row folds its height away so the rest rises with it.
  // Any other removal just fades.
  const exitVariants = {
    exit: (c: { sel: number } | null) => {
      if (reduced || !c) return { opacity: 0, transition: { duration: reduced ? 0.1 : 0.16 } };
      // Opacity and drift sweep in a soft wave, but every row folds its height (and the 2px flex gap
      // with it) on the same clock, so the rest of the queue rises as one smooth motion and nothing
      // nudges when the last exiting row unmounts.
      const wave = Math.min(index, 6) * 0.025;
      const fold = { duration: 0.5, ease: EASE_PREMIUM };
      const drift = { duration: 0.4, delay: wave, ease: EASE_PREMIUM };
      return index < c.sel
        ? {
            opacity: 0,
            y: -10,
            height: 0,
            marginTop: -2,
            overflow: 'hidden',
            transition: { height: fold, marginTop: fold, y: drift, opacity: { duration: 0.28, delay: wave } },
          }
        : {
            opacity: 0,
            x: -18,
            height: 0,
            marginTop: -2,
            overflow: 'hidden',
            transition: { height: fold, marginTop: fold, x: drift, opacity: { duration: 0.3, delay: wave } },
          };
    },
  };

  // Soft: ease into the dip from sharp/full, then ease out — never start at max blur.
  const animate = shuffling
    ? {
        opacity: [1, 0.5, 1],
        scale: [1, 0.99, 1],
        y: 0,
        x: 0,
        height: 'auto',
        filter: ['blur(0px)', 'blur(1.1px)', 'blur(0px)'],
      }
    : { opacity: 1, x: 0, y: 0, height: 'auto', scale: 1, filter: 'blur(0px)' };

  const motionTransition = shuffling
    ? { duration: 0.48, ease: EASE_PREMIUM, times: [0, 0.4, 1] as number[], delay: stagger }
    : MOTION.reveal;

  return (
    <Reorder.Item
      value={track.id}
      onDragStart={() => {
        draggedRef.current = true;
      }}
      onDragEnd={() => {
        onDragEnd();
        window.setTimeout(() => {
          draggedRef.current = false;
        }, 0);
      }}
      className="noir-playlist-item select-none"
      // A song added while the panel is open: its height opens, the row fades in from the right.
      initial={reduced ? { opacity: 0 } : { opacity: 0, x: 8, height: 0 }}
      animate={animate}
      variants={exitVariants}
      exit="exit"
      whileDrag={{
        scale: 1.02,
        boxShadow: '0 12px 32px rgba(0,0,0,0.65)',
        zIndex: 5,
        cursor: 'grabbing',
      }}
      transition={{
        ...motionTransition,
        layout: layoutTransition,
      }}
      onContextMenu={(event) => openSongMenu(track, event)}
    >
      <div
        className="noir-track-row noir-queue-row group flex w-full items-center gap-2 px-2 py-2.5"
        style={{ '--d': Math.min(index, 8) } as CSSProperties}
      >
        <button
          type="button"
          onClick={() => {
            if (!draggedRef.current) onSelect();
          }}
          className="flex min-w-0 flex-1 items-center gap-3 text-left noir-focus-ring"
        >
          <span className={`noir-queue-index${index === 0 ? ' is-next' : ''}`} aria-hidden="true">
            {index + 1}
          </span>
          <span className="noir-art relative h-11 w-11 shrink-0 overflow-hidden">
            {hasRealArtwork(track.thumbnail) ? (
              <img src={track.thumbnail} alt="" className="h-full w-full object-cover" />
            ) : (
              <NoirDitherCover
                world={worldForCollection(track.id)}
                seed={track.id}
                size={44}
                radius={0}
              />
            )}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-medium text-[color:var(--noir-text-primary)]">
              {track.title}
            </span>
            <span className="block truncate text-[13px] text-[color:var(--noir-text-tertiary)]">
              {displayArtistName(track.artist)}
            </span>
          </span>
        </button>

        <div
          className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              className="flex h-8 w-8 items-center justify-center rounded-full text-[color:var(--noir-text-tertiary)] hover:bg-white/[0.08] hover:text-white"
              aria-label={strings.player.removeFromQueue}
              data-tip={strings.player.removeShort}
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          )}
          <SongRowOptions track={track} onAddToQueue={onAddToQueue} />
        </div>
      </div>
    </Reorder.Item>
  );
}
