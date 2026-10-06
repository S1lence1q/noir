import type { CSSProperties } from 'react';
import { Check, ListPlus, Plus } from 'lucide-react';
import { toggleSaveAlbum, useSavedAlbums } from '../../../utils/libraryStore';
import { flyToLibrary } from '../../../utils/actionMotion';
import { consumePendingRename, createPlaylist, deletePlaylist, renamePlaylist } from '../../../utils/playlistStore';
import { noirToast } from './NoirToast';
import { NoirPlayPauseIcon } from './NoirPlayPauseIcon';
import { isActiveTrack, useCollectionMark } from './NoirNowPlayingContext';
import { getPlaybackSongKey } from '../../../utils/playbackSongKey';
import { SearchResult } from '../../../types';
import type { Playlist } from '../../../types';
import { NoirRankedSongRow } from './NoirRankedSongRow';
import { isTrackFavorite } from '../../../utils/favoriteUtils';
import { worldForCollection } from '../../../utils/ditherCover';
import { NoirArtwork } from './NoirArtwork';
import { NoirMixCover, resolveMixCover } from './NoirMixCover';
import { inkOn } from './NoirMixCover';
import { COLOR_WORLDS } from '../../../utils/ditherCover';
import { strings } from '../../../constants/strings';
import { NoirCoverSlot } from './NoirCoverFlight';

export type NoirPlaylistViewProps = {
  playlist: Playlist;
  favorites?: SearchResult[];
  onSelectSong: (track: SearchResult) => void;
  onAddToQueue: (track: SearchResult) => void;
  onPlayPlaylist: (tracks: SearchResult[], label?: string, startIndex?: number) => void;
  onPlayNext?: (track: SearchResult) => void;
  onToggleFavorite?: (track: SearchResult) => void;
  /** The song loaded in the player, to mark its row. */
  activeSongKey?: string | null;
  /** Mix tracks resolve their video id only at play time, so also match the loaded song by id or name. */
  activeTrack?: SearchResult | null;
  isPlaying?: boolean;
};

/** What kind of symbol collection this is, for the kicker; null for albums and everything with real covers. */
function symbolCollectionKind(playlist: Playlist): string | null {
  if (playlist.id.startsWith('mix:')) return strings.collectionKind.mix;
  if (playlist.id.startsWith('start:')) return strings.collectionKind.startHere;
  if (playlist.id.startsWith('tag:')) return strings.collectionKind.genre;
  if (playlist.id === 'dk_hits' || playlist.id === 'global_hits') return strings.collectionKind.chart;
  return null;
}

function allSameCover(tracks: SearchResult[], fallback: string) {
  if (tracks.length === 0) return false;
  const first = (tracks[0]?.thumbnail || fallback).trim();
  if (!first) return false;
  return tracks.every((track) => (track.thumbnail || fallback).trim() === first);
}

export function NoirPlaylistView({
  playlist,
  favorites = [],
  onAddToQueue,
  onPlayPlaylist,
  onPlayNext,
  onToggleFavorite,
  activeSongKey = null,
  activeTrack = null,
  isPlaying = false,
}: NoirPlaylistViewProps) {
  const collectionMark = useCollectionMark(playlist.name);
  const cover = playlist.tracks[0]?.thumbnail ?? playlist.thumbnail;
  const hideArt = allSameCover(playlist.tracks, playlist.thumbnail);
  const world = playlist.coverWorld ?? worldForCollection(playlist.id);

  const symbolKind = symbolCollectionKind(playlist);
  const coverTag =
    playlist.id.startsWith('mix:') || playlist.id.startsWith('tag:') || playlist.id.startsWith('start:')
      ? playlist.name
      : playlist.id;
  // Mixes carry the colour the Home row gave them, so the page matches its tile.
  const symbolWorld = symbolKind
    ? (playlist.id.startsWith('mix:') || playlist.id.startsWith('start:')) && playlist.coverWorld
      ? playlist.coverWorld
      : resolveMixCover(coverTag).world
    : world;
  // Albums and playlists share the hero; their real cover sits inside it instead of a symbol.
  const isRelease = playlist.id.startsWith('album:') || playlist.id.startsWith('release:');
  const n = playlist.tracks.length;
  // Known release type wins; otherwise guess from length so a one-track page never says "Album".
  const releaseType = playlist.recordType ?? (n <= 1 ? 'single' : n <= 6 ? 'ep' : 'album');
  const kicker = symbolKind ?? (isRelease ? (releaseType === 'single' ? 'Single' : releaseType === 'ep' ? 'EP' : 'Album') : 'Playlist');

  const artists = [...new Set(playlist.tracks.map((t) => t.artist).filter(Boolean))];
  const meta = [
    strings.playlist.songCount(playlist.tracks.length),
    artists.length > 0 ? `${artists.slice(0, 3).join(', ')}${artists.length > 3 ? ' and more' : ''}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const playAll = playlist.tracks.length > 0 && (
    <button
      type="button"
      onClick={collectionMark.active ? collectionMark.toggle : () => onPlayPlaylist(playlist.tracks, playlist.name)}
      className="noir-collection-hero-play noir-focus-ring"
    >
      <NoirPlayPauseIcon playing={collectionMark.running} size={16} />
      {collectionMark.running ? strings.playlist.pause : strings.playlist.playAll}
    </button>
  );

  const albumSaved = useSavedAlbums().some((a) => a.id === playlist.id);
  // Albums are kept as they are; mixes, genres and charts change daily, so you keep today's as a playlist.
  const keepAction = isRelease ? (
    <button
      type="button"
      className="noir-field-pill noir-focus-ring"
      data-on={albumSaved || undefined}
      aria-pressed={albumSaved}
      onClick={() => {
        const { saved, undo } = toggleSaveAlbum(playlist);
        if (saved) flyToLibrary(document.querySelector<HTMLElement>('.noir-collection-hero-cover .noir-artwork'));
        noirToast({
          text: saved ? strings.playlist.albumSaved : strings.playlist.albumRemoved,
          cover: cover || undefined,
          action: { label: strings.songMenu.undo, onClick: undo },
        });
      }}
    >
      {albumSaved ? <Check className="h-4 w-4" strokeWidth={2} /> : <Plus className="h-4 w-4" strokeWidth={2} />}
      {albumSaved ? strings.playlist.albumIsSaved : strings.playlist.saveAlbum}
    </button>
  ) : symbolKind && playlist.tracks.length > 0 ? (
    <button
      type="button"
      className="noir-field-pill noir-focus-ring"
      onClick={() => {
        const created = createPlaylist(playlist.tracks);
        consumePendingRename(created.id);
        renamePlaylist(created.id, playlist.name);
        noirToast({
          text: strings.playlist.savedAsPlaylist(playlist.name),
          action: { label: strings.songMenu.undo, onClick: () => deletePlaylist(created.id) },
        });
      }}
    >
      <ListPlus className="h-4 w-4" strokeWidth={2} />
      {strings.playlist.saveAsPlaylist}
    </button>
  ) : null;

  return (
    <div
      className="flex w-full flex-col gap-10"
      style={
        {
          '--hero-field': COLOR_WORLDS[symbolWorld].field,
          '--hero-ink': inkOn(symbolWorld),
        } as CSSProperties
      }
    >
      {/* One flat field: mixes, genres and charts carry a big symbol, albums and playlists their real cover. */}
      <section
        className="noir-collection-hero"
        data-cover={symbolKind ? undefined : 'real'}
        style={{
          background: COLOR_WORLDS[symbolWorld].field,
          color: inkOn(symbolWorld),
          '--hero-field': COLOR_WORLDS[symbolWorld].field,
        } as CSSProperties}
      >
        <div className="noir-collection-hero-copy">
          <p className="noir-collection-hero-kicker">{kicker}</p>
          <h1 className="noir-collection-hero-title">{playlist.name}</h1>
          {!symbolKind && playlist.description && (
            <p className="noir-collection-hero-meta">{playlist.description}</p>
          )}
          <p className="noir-collection-hero-meta">
            {symbolKind ? meta : strings.playlist.songCount(playlist.tracks.length)}
          </p>
          <div className="noir-collection-hero-actions">
            {playAll}
            {keepAction}
          </div>
        </div>
        {symbolKind ? (
          <span className="noir-collection-hero-art" aria-hidden>
            <NoirCoverSlot flightKey={`collection:${playlist.id}`} className="block">
              <NoirMixCover tag={coverTag} world={symbolWorld} size={320} radius={0} />
            </NoirCoverSlot>
          </span>
        ) : (
          <span className="noir-collection-hero-cover" aria-hidden>
            <NoirArtwork source={cover} world={world} seed={playlist.id} size={236} radius={16} />
          </span>
        )}
      </section>

      <section>
        {playlist.tracks.length > 0 ? (
          <>
            <div className="noir-collection-list">
              {playlist.tracks.map((track, i) => (
                <NoirRankedSongRow
                  key={track.id}
                  rank={i + 1}
                  track={track}
                  hideArt={hideArt}
                  calm
                  // Charts rank and albums number their tracks; a mix, genre or starter set only has an order.
                  unnumbered={!!symbolKind && symbolKind !== strings.collectionKind.chart}
                  playing={isActiveTrack(track, activeSongKey, activeTrack)}
                  isPlaying={isPlaying}
                  isFavorite={isTrackFavorite(favorites, track)}
                  onPlay={() => onPlayPlaylist(playlist.tracks, playlist.name, i)}
                  onAddToQueue={onAddToQueue}
                  onPlayNext={onPlayNext}
                  onToggleFavorite={onToggleFavorite}
                />
              ))}
            </div>
          </>
        ) : (
          <p className="py-12 text-center text-[14px] text-[color:var(--noir-text-secondary)]">
            {strings.playlist.emptyRow}
          </p>
        )}
      </section>
    </div>
  );
}
