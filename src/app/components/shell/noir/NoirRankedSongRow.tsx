import { motion } from 'motion/react';
import { warmTrackStream } from '../../../utils/chartPlaybackUtils';
import { strings } from '../../../constants/strings';
import { Heart, Play, Plus } from 'lucide-react';
import { SearchResult } from '../../../types';
import { openSongMenu, SongRowOptions } from '../../SongRowOptions';
import { prefersReducedMotion, MOTION } from '../../../utils/motionPresets';
import { encodePlaylistTrack, PLAYLIST_TRACK_DRAG_MIME } from '../../../utils/playlistStore';
import { hasRealArtwork, youtubeThumb } from '../../../utils/artwork';
import { displayArtistName, displayTitle } from '../../../utils/stringUtils';
import { NoirDitherCover } from './NoirDitherCover';
import { useTrackMark } from './NoirNowPlayingContext';

type NoirRankedSongRowProps = {
  rank: number;
  track: SearchResult;
  isFavorite?: boolean;
  onPlay: () => void;
  onAddToQueue: (track: SearchResult) => void;
  onPlayNext?: (track: SearchResult) => void;
  onToggleFavorite?: (track: SearchResult) => void;
  showDuration?: boolean;
  /** Hide the cover column (e.g. album where every row shares one cover). */
  hideArt?: boolean;
  /** Quieter collection page: the number turns into play on hover, the playing row is marked. */
  calm?: boolean;
  /** This row is the loaded song. */
  playing?: boolean;
  /** The player is running (bars move) rather than paused. */
  isPlaying?: boolean;
  /** No number in the calm cell: a mix has an order, not a ranking. Bars and hover-play stay. */
  unnumbered?: boolean;
};

function formatDuration(duration: number) {
  const minutes = Math.floor(duration / 60);
  const seconds = Math.floor(duration % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export function NoirRankedSongRow({
  rank,
  track,
  isFavorite = false,
  onPlay,
  onAddToQueue,
  onPlayNext,
  onToggleFavorite,
  showDuration = false,
  hideArt = false,
  calm = false,
  playing: playingProp = false,
  isPlaying: isPlayingProp = false,
  unnumbered = false,
}: NoirRankedSongRowProps) {
  const reduced = prefersReducedMotion();
  const mark = useTrackMark(track);
  const playing = playingProp || mark.active;
  const isPlaying = isPlayingProp || mark.running;
  const rankLabel = String(rank).padStart(2, '0');
  const artUrl = hasRealArtwork(track.thumbnail)
    ? track.thumbnail.trim()
    : youtubeThumb(track.videoId, 'mq') || '';
  const hasThumb = !!artUrl;

  return (
    <motion.div
      role="button"
      tabIndex={0}
      draggable
      onClick={onPlay}
      onPointerEnter={() => warmTrackStream(track)}
      onPointerLeave={() => warmTrackStream(undefined)}
      onContextMenu={(event) =>
        openSongMenu(track, event, {
          onPlayNext,
          onAddToQueue,
          onToggleFavorite,
          isFavorite,
        })
      }
      onDragStart={(event) => {
        // motion types its drag event as pointer/touch/mouse; for a native drag it is a DragEvent.
        const dt = (event as unknown as DragEvent).dataTransfer;
        if (!dt) return;
        dt.effectAllowed = 'copy';
        dt.setData(PLAYLIST_TRACK_DRAG_MIME, encodePlaylistTrack(track));
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onPlay();
      }}
      data-playing={playing ? 'true' : undefined}
      data-calm={calm ? 'true' : undefined}
      className={`noir-track-row noir-song-grid group cursor-pointer px-3 py-3 ${
        showDuration ? 'noir-track-row--with-duration' : ''
      } ${hideArt ? 'noir-track-row--no-art' : ''}`}
      whileTap={reduced ? undefined : { scale: 0.985 }}
      transition={MOTION.pop}
    >
      {calm ? (
        <span className="noir-rank-cell" aria-hidden>
          <span className="noir-rank-num">{unnumbered ? '' : rankLabel}</span>
          {playing ? (
            <span className={`noir-playing-bars noir-rank-bars ${isPlaying ? '' : 'is-paused'}`}>
              <span />
              <span />
              <span />
            </span>
          ) : null}
          <Play className="noir-rank-play h-3.5 w-3.5 fill-current" />
        </span>
      ) : (
        <span
          className={`tabular-nums text-[14px] font-medium leading-none ${
            rank === 1 ? 'text-white/35' : 'text-[color:var(--noir-text-tertiary)]'
          }`}
          aria-hidden
        >
          {rankLabel}
        </span>
      )}

      {!hideArt && (
        <div className={`noir-art relative h-12 w-12 overflow-hidden ${hasThumb ? 'bg-[color:var(--noir-gray-dark)]' : ''}`}>
          {hasThumb ? (
            <motion.img
              src={artUrl}
              alt=""
              className="h-full w-full object-cover"
              whileTap={reduced ? undefined : { scale: 0.92 }}
              transition={MOTION.pop}
              onError={(e) => {
                e.currentTarget.onerror = null;
                const fallback = youtubeThumb(track.videoId, 'mq');
                if (fallback && e.currentTarget.src !== fallback) {
                  e.currentTarget.src = fallback;
                }
              }}
            />
          ) : (
            <NoirDitherCover
              world="ink"
              seed={track.id}
              size={48}
              radius={0}
            />
          )}
        </div>
      )}

      <div className="min-w-0">
        <p className="noir-song-title truncate">
          {displayTitle(track.title)}
        </p>
        <p className="noir-song-meta mt-0.5 truncate">{track.credits?.length ? track.credits.map(displayArtistName).join(', ') : displayArtistName(track.artist)}</p>
      </div>

      {showDuration && (
        <span className="noir-song-duration">
          {track.duration !== undefined ? formatDuration(track.duration) : null}
        </span>
      )}
      <div
        className="noir-track-actions flex items-center justify-end gap-0.5"
        onClick={(e) => e.stopPropagation()}
      >
        {onToggleFavorite && (
          <div
            className={isFavorite ? 'noir-track-action--pinned' : undefined}
          >
            <button
              type="button"
              onClick={() => onToggleFavorite(track)}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[color:var(--noir-text-secondary)] hover:bg-white/[0.08] hover:text-white"
              aria-label={isFavorite ? strings.search.removeFavorite : strings.search.addFavorite}
              data-tip={isFavorite ? strings.search.removeFavorite : strings.search.addFavorite}
            >
              <Heart
                className={`h-4 w-4 ${isFavorite ? 'fill-current text-[color:var(--noir-accent)]' : ''}`}
                strokeWidth={isFavorite ? 0 : 1.75}
              />
            </button>
          </div>
        )}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onAddToQueue(track)}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[color:var(--noir-text-secondary)] hover:bg-white/[0.08] hover:text-white"
            aria-label={strings.search.addToQueue}
            data-tip={strings.search.addToQueue}
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
          </button>
          <SongRowOptions
            track={track}
            onPlayNext={onPlayNext}
            onAddToQueue={onAddToQueue}
            onToggleFavorite={onToggleFavorite}
            isFavorite={isFavorite}
          />
        </div>
      </div>
    </motion.div>
  );
}
