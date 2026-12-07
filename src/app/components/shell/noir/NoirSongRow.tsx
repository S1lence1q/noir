import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { warmTrackStream } from '../../../utils/chartPlaybackUtils';
import { Heart, Plus } from 'lucide-react';
import { SearchResult } from '../../../types';
import { strings } from '../../../constants/strings';
import { openSongMenu, SongRowOptions } from '../../SongRowOptions';
import { prefersReducedMotion, MOTION } from '../../../utils/motionPresets';
import { encodePlaylistTrack, PLAYLIST_TRACK_DRAG_MIME } from '../../../utils/playlistStore';
import { displayArtistName, displayTitle } from '../../../utils/stringUtils';
import { hasRealArtwork, youtubeThumb } from '../../../utils/artwork';
import { formatFavoritedAt } from '../../../utils/favoriteUtils';
import { NoirDitherCover } from './NoirDitherCover';
import { useTrackMark } from './NoirNowPlayingContext';

type NoirSongRowProps = {
  track: SearchResult;
  dataIndex?: number;
  isFocused?: boolean;
  isLoading?: boolean;
  isPlaying?: boolean;
  isFavorite?: boolean;
  onPlay: () => void;
  onAddToQueue: (track: SearchResult) => void;
  onPlayNext?: (track: SearchResult) => void;
  onToggleFavorite?: (track: SearchResult) => void;
  onRemoveFromPlaylist?: (track: SearchResult) => void;
  showArtistColumn?: boolean;
  showDuration?: boolean;
  /** Epoch ms for the “Date added” column (Favorites, playlists). */
  addedAt?: number;
  /** Keep the Date added column even when this row has no date, so the columns line up. */
  showAdded?: boolean;
  /** The cover is still being looked up: hold an exact-shape skeleton, never the fallback (D3). */
  artworkPending?: boolean;
  /** Rendered in the hover action group, before add-to-queue. */
  extraAction?: ReactNode;
  /**
   * HTML5 drag onto sidebar playlists. Disable inside Reorder lists —
   * native drag steals the pointer and breaks Framer reorder.
   */
  allowExternalDrag?: boolean;
};

function formatDuration(duration: number) {
  const minutes = Math.floor(duration / 60);
  const seconds = Math.floor(duration % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export function NoirSongRow({
  track,
  dataIndex,
  isFocused = false,
  isLoading = false,
  isPlaying: isPlayingProp = false,
  isFavorite = false,
  onPlay,
  onAddToQueue,
  onPlayNext,
  onToggleFavorite,
  onRemoveFromPlaylist,
  showArtistColumn = true,
  showDuration = false,
  artworkPending = false,
  addedAt,
  showAdded = false,
  extraAction,
  allowExternalDrag = true,
}: NoirSongRowProps) {
  const reduced = prefersReducedMotion();
  const mark = useTrackMark(track);
  // Marked when it is the loaded song; the bars only move while the player runs.
  const isPlaying = isPlayingProp || mark.active;
  const running = isPlayingProp || mark.running;
  const canExternalDrag = allowExternalDrag && !isLoading;
  const artUrl = hasRealArtwork(track.thumbnail)
    ? track.thumbnail.trim()
    : youtubeThumb(track.videoId, 'mq') || '';
  const hasThumb = !!artUrl;
  const addedLabel =
    typeof addedAt === 'number' && Number.isFinite(addedAt) ? formatFavoritedAt(addedAt) : null;
  const addedColumn = showAdded || !!addedLabel;

  return (
    <motion.div
      role="button"
      tabIndex={0}
      draggable={canExternalDrag}
      data-search-result-index={dataIndex}
      data-focused={isFocused ? 'true' : 'false'}
      data-playing={isPlaying ? 'true' : 'false'}
      onClick={() => {
        if (!isLoading) onPlay();
      }}
      onPointerEnter={() => warmTrackStream(track)}
      onPointerLeave={() => warmTrackStream(undefined)}
      onContextMenu={(event) =>
        openSongMenu(track, event, {
          onPlayNext,
          onAddToQueue,
          onToggleFavorite,
          isFavorite,
          onRemoveFromPlaylist,
        })
      }
      onDragStart={(event) => {
        if (!canExternalDrag) return;
        const dt = 'dataTransfer' in event ? (event.dataTransfer as DataTransfer) : null;
        if (!dt) return;
        dt.effectAllowed = 'copy';
        dt.setData(PLAYLIST_TRACK_DRAG_MIME, encodePlaylistTrack(track));
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !isLoading) onPlay();
      }}
      className={`noir-track-row noir-song-grid noir-track-row--unranked group cursor-pointer px-3 py-3 ${
        showDuration ? 'noir-track-row--with-duration' : ''
      }${addedColumn ? ' noir-track-row--with-added' : ''}`}
      whileTap={reduced || isLoading ? undefined : { scale: 0.985 }}
      transition={MOTION.pop}
    >
      <div className={`noir-art relative h-12 w-12 overflow-hidden ${hasThumb ? 'bg-[color:var(--noir-gray-dark)]' : ''}`}>
        {hasThumb ? (
          <motion.img
            src={artUrl}
            alt=""
            className={`h-full w-full object-cover ${isLoading ? 'opacity-50' : ''}`}
            whileTap={reduced || isLoading ? undefined : { scale: 0.92 }}
            transition={MOTION.pop}
            onError={(e) => {
              e.currentTarget.onerror = null;
              const fallback = youtubeThumb(track.videoId, 'mq');
              if (fallback && e.currentTarget.src !== fallback) {
                e.currentTarget.src = fallback;
              }
            }}
          />
        ) : artworkPending ? (
          <span className="noir-skeleton block h-full w-full" aria-hidden />
        ) : (
          <NoirDitherCover
            world="ink"
            seed={track.id}
            size={48}
            radius={0}
          />
        )}
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/50">
            <div className="h-4 w-4 animate-spin rounded-full border border-white/20 border-t-white" />
          </div>
        )}
        {isPlaying && !isLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/45">
            <span className={`noir-playing-bars ${running ? '' : 'is-paused'}`} aria-hidden>
              <span />
              <span />
              <span />
            </span>
          </div>
        )}
      </div>

      <div className="min-w-0">
        <p
          className={`noir-song-title truncate ${
            isPlaying
              ? 'text-white'
              : 'text-[color:var(--noir-text-primary)]'
          }`}
        >
          {displayTitle(track.title)}
        </p>
        {showArtistColumn && (
          <p className="noir-song-meta mt-0.5 truncate">{displayArtistName(track.artist)}</p>
        )}
      </div>

      {showDuration && (
        <span className="noir-song-duration">
          {track.duration !== undefined ? formatDuration(track.duration) : null}
        </span>
      )}
      {addedColumn && (
        <span className="noir-song-added" data-tip={addedLabel ? strings.library.favoritesDateAdded : undefined}>
          {addedLabel}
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
        {extraAction}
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
            onRemoveFromPlaylist={onRemoveFromPlaylist}
          />
        </div>
      </div>
    </motion.div>
  );
}
