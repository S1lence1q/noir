import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useProgressiveList } from '../../../hooks/useProgressiveList';
import { ArrowLeft, ListMusic, Plus, Shuffle, AudioLines, Settings, History } from 'lucide-react';
import { SearchResult } from '../../../types';
import { strings } from '../../../constants/strings';
import { NoirSongRow } from './NoirSongRow';
import { NoirPlayPauseIcon } from './NoirPlayPauseIcon';
import { useCollectionMark } from './NoirNowPlayingContext';
import { NoirPlaylistCover } from './NoirPlaylistCover';
import { NoirArtwork } from './NoirArtwork';
import { worldForCollection } from '../../../utils/ditherCover';
import { useSavedAlbums, useSavedArtists, type SavedAlbum, type SavedArtist } from '../../../utils/libraryStore';
import { NoirFavoritesCover } from './NoirFavoritesCover';
import { NoirAddSongsPanel, NoirUserPlaylistPage } from './NoirUserPlaylistPage';
import { NoirStatsView } from './NoirStatsView';
import { NoirHistoryView } from './NoirHistoryView';
import { createPlaylist, usePlaylists } from '../../../utils/playlistStore';
import { isTrackFavorite } from '../../../utils/favoriteUtils';
import {
  sortCollection,
  useKnownDurations,
  withKnownDuration,
  type CollectionSort,
} from '../../../utils/collectionSort';
import { NoirCollectionToolbar } from './NoirCollectionToolbar';
import { NoirCoverSlot, startCoverFlight } from './NoirCoverFlight';

/** Take off from the card's own cover. */
const flyFrom = (key: string, card: HTMLElement) =>
  startCoverFlight(key, card.querySelector(`[data-cover-flight="${CSS.escape(key)}"]`));
import { MOTION, withReducedMotion } from '../../../utils/motionPresets';

type LibrarySection = 'favorites' | 'playlists' | 'history' | 'stats';

export type LibraryFocus = {
  section: LibrarySection;
  playlistId?: string | null;
  requestId: number;
};

export type NoirLibraryViewProps = {
  favorites: SearchResult[];
  recentTracks?: SearchResult[];
  focus?: LibraryFocus | null;
  onPlaylistOpenChange?: (playlistId: string | null) => void;
  onSectionChange?: (section: LibrarySection) => void;
  onToggleFavorite: (song: SearchResult) => void;
  onSelectSong: (song: SearchResult) => void;
  onAddToQueue: (song: SearchResult) => void;
  onPlayPlaylist: (tracks: SearchResult[], label?: string, startIndex?: number) => void;
  onPlayNext?: (song: SearchResult) => void;
  /** Followed artists and saved albums open as their pages. */
  onOpenArtist?: (artist: SavedArtist) => void;
  onOpenAlbum?: (album: SavedAlbum) => void;
};

type CollectionFilter = 'all' | 'playlists' | 'artists' | 'albums';

/**
 * Library root is the collection grid (Favorites card first, then playlists).
 * Favorites and playlists open as sub-pages with a back link — Favorites is not a tab,
 * so the sidebar's Library button always has somewhere to go.
 */
const SECTIONS: { id: LibrarySection; label: string; icon: typeof ListMusic }[] = [
  { id: 'playlists', label: strings.library.collection, icon: ListMusic },
  { id: 'history', label: strings.library.history, icon: History },
  { id: 'stats', label: strings.stats.tab, icon: AudioLines },
];

export function NoirLibraryView({
  favorites,
  recentTracks = [],
  focus = null,
  onPlaylistOpenChange,
  onSectionChange,
  onToggleFavorite,
  onSelectSong,
  onAddToQueue,
  onPlayPlaylist,
  onPlayNext,
  onOpenArtist,
  onOpenAlbum,
}: NoirLibraryViewProps) {
  const savedArtists = useSavedArtists();
  const savedAlbums = useSavedAlbums();
  const [filter, setFilter] = useState<CollectionFilter>('all');
  const hasSaved = savedArtists.length > 0 || savedAlbums.length > 0;
  const show = (kind: Exclude<CollectionFilter, 'all'>) => !hasSaved || filter === 'all' || filter === kind;
  const favoritesMark = useCollectionMark(strings.home.favorites);
  const [section, setSection] = useState<LibrarySection>(focus?.section ?? 'playlists');
  const [favoritesSort, setFavoritesSort] = useState<CollectionSort>('recent');
  const durations = useKnownDurations();
  const [addPanelOpen, setAddPanelOpen] = useState(false);
  const playlists = usePlaylists();
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    focus?.playlistId ?? null
  );

  const sortedFavorites = useMemo(
    () => sortCollection(favorites, favoritesSort, (t) => t.favoritedAt).map((t) => withKnownDuration(t, durations)),
    [favorites, favoritesSort, durations]
  );
  const favoritesSlice = useProgressiveList(sortedFavorites.length);

  useEffect(() => {
    if (!focus) return;
    setSection(focus.section);
    setSelectedPlaylistId(focus.playlistId ?? null);
  }, [focus?.requestId]);

  // Like a new playlist: an empty Favorites opens with the picker; leaving closes it.
  useEffect(() => {
    setAddPanelOpen(section === 'favorites' && favorites.length === 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  useEffect(() => {
    onSectionChange?.(section);
  }, [section, onSectionChange]);

  useEffect(() => {
    onPlaylistOpenChange?.(selectedPlaylistId);
  }, [selectedPlaylistId, onPlaylistOpenChange]);

  const openPlaylist = (id: string | null) => {
    setSelectedPlaylistId(id);
  };

  const selectedPlaylist = playlists.find((p) => p.id === selectedPlaylistId) ?? null;
  const inSubPage = !!selectedPlaylist || section === 'favorites';
  const showHeader = !inSubPage;
  const backToRoot = () => {
    setSection('playlists');
    openPlaylist(null);
  };

  return (
    <div className="noir-settle-group flex h-full min-h-0 flex-col">
      {showHeader && (
        <header className="relative pb-5">
          {/* Phone: the sidebar is a tab bar without Settings, so Library carries the way there. */}
          <button
            type="button"
            className="noir-phone-only noir-icon-button absolute right-0 top-0 noir-focus-ring"
            onClick={() => window.dispatchEvent(new Event('noir-open-settings'))}
            aria-label={strings.nav.settings}
          >
            <Settings className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
          <h1 className="noir-page-title">{strings.nav.library}</h1>
        </header>
      )}
      <div className={`flex gap-1 px-1 pb-6 ${inSubPage ? 'hidden' : ''}`}>
        {SECTIONS.map(({ id, label, icon: Icon }) => {
          const isActive = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSection(id);
                openPlaylist(null);
              }}
              data-active={isActive ? 'true' : 'false'}
              className="noir-nav-item flex h-9 items-center gap-2 px-3 text-[13px] font-medium noir-focus-ring"
            >
              <Icon className="h-4 w-4" strokeWidth={isActive ? 2.25 : 1.75} />
              {label}
            </button>
          );
        })}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scrollbar-none">
        <AnimatePresence mode="wait">
          {section === 'favorites' && (
            <motion.div
              key="favorites"
              className="noir-settle-group"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0 } }}
              transition={{ duration: 0.18 }}
            >
              <div className="noir-playlist-layout">
              <div className="min-w-0">
              <button type="button" onClick={backToRoot} className="noir-back-link noir-focus-ring">
                <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
                {strings.playlist.back}
              </button>
              <header className="mt-5 flex items-end gap-6">
                <NoirCoverSlot flightKey="favorites" takeOffOnLeave className="block shrink-0">
                  <NoirFavoritesCover size={200} />
                </NoirCoverSlot>
                <div className="min-w-0 flex-1 pb-1">
                  <h1 className="noir-collection-title">{strings.home.favorites}</h1>
                  <p className="mt-2 text-[13px] text-[color:var(--noir-text-secondary)]">
                    {strings.playlist.songCount(favorites.length)}
                  </p>
                  <div className="mt-5 flex items-center gap-2">
                    {favorites.length > 0 && (
                      <>
                      <button
                        type="button"
                        onClick={
                          favoritesMark.active
                            ? favoritesMark.toggle
                            : () => onPlayPlaylist(sortedFavorites, strings.home.favorites)
                        }
                        className="noir-play-round noir-focus-ring"
                        aria-label={favoritesMark.running ? strings.playlist.pause : strings.playlist.play}
                      >
                        <NoirPlayPauseIcon playing={favoritesMark.running} size={22} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const shuffled = [...sortedFavorites].sort(() => Math.random() - 0.5);
                          onPlayPlaylist(shuffled, strings.home.favorites);
                        }}
                        className="noir-icon-button noir-focus-ring"
                        aria-label={strings.playlist.shuffle}
                        data-tip={strings.playlist.shuffle}
                      >
                        <Shuffle className="h-[18px] w-[18px]" strokeWidth={1.75} />
                      </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => setAddPanelOpen((open) => !open)}
                      className={`noir-button-secondary noir-focus-ring ${favorites.length > 0 ? 'ml-1' : ''}`}
                      data-active={addPanelOpen ? 'true' : 'false'}
                      aria-expanded={addPanelOpen}
                    >
                      <Plus className="h-3.5 w-3.5" strokeWidth={2.25} />
                      {strings.playlist.addSongs}
                    </button>
                  </div>
                </div>
              </header>
              {favorites.length > 0 ? (
                <div className="mt-10 flex flex-col gap-0.5" style={{ '--noir-row-actions': '112px' } as CSSProperties}>
                  {/* Favorites have no hand-made order, so no Custom: newest first is theirs. */}
                  <NoirCollectionToolbar
                    sort={favoritesSort}
                    options={['recent', 'title', 'artist']}
                    onSort={setFavoritesSort}
                  />
                  {sortedFavorites.slice(0, favoritesSlice.count).map((track, index) => (
                    <NoirSongRow
                      key={track.id}
                      track={track}
                      isFavorite
                      showDuration
                      showAdded
                      addedAt={track.favoritedAt}
                      onPlay={() => onPlayPlaylist(sortedFavorites, strings.home.favorites, index)}
                      onAddToQueue={onAddToQueue}
                      onPlayNext={onPlayNext}
                      onToggleFavorite={onToggleFavorite}
                    />
                  ))}
                  <div ref={favoritesSlice.spacerRef} style={{ height: favoritesSlice.spacerHeight }} aria-hidden />
                </div>
              ) : (
                <div className="mt-6 py-6">
                  <p className="relative text-[15px] text-[color:var(--noir-text-primary)]">
                    {strings.empty.favoritesTitle}
                  </p>
                  <p className="relative mt-2 max-w-sm text-[14px] text-[color:var(--noir-text-secondary)]">
                    {strings.empty.favoritesDesc}
                  </p>
                </div>
              )}
              </div>
              <div className="noir-add-panel-rail">
                <AnimatePresence initial={false}>
                  {addPanelOpen && (
                    <NoirAddSongsPanel
                      key="add-panel"
                      target={{
                        has: (track) => isTrackFavorite(favorites, track),
                        add: (track) => {
                          if (isTrackFavorite(favorites, track)) return false;
                          onToggleFavorite(track);
                          return true;
                        },
                      }}
                      favorites={favorites}
                      sources={['recents']}
                      delay={0}
                      onClose={() => setAddPanelOpen(false)}
                    />
                  )}
                </AnimatePresence>
              </div>
              </div>
            </motion.div>
          )}

          {section === 'playlists' && !selectedPlaylist && (
            <motion.div
              key="playlists-grid"
              className="noir-settle-group"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0 } }}
              transition={withReducedMotion(MOTION.panel)}
            >
              <div className="mb-5 flex flex-wrap items-baseline gap-x-8 gap-y-2">
                <p className="text-[13px] text-[color:var(--noir-text-secondary)]">
                  {playlists.length > 0 || hasSaved
                    ? strings.library.savedCount(playlists.length, savedArtists.length, savedAlbums.length)
                    : strings.playlist.libraryEmptyBody}
                </p>
                {/* Filters only once there is more than playlists to sort through. */}
                {hasSaved && (
                  <div className="flex items-center gap-5" role="tablist" aria-label={strings.library.collection}>
                    {(
                      [
                        ['all', strings.library.filterAll],
                        ['playlists', strings.library.filterPlaylists],
                        ['artists', strings.library.filterArtists],
                        ['albums', strings.library.filterAlbums],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={filter === id}
                        onClick={() => setFilter(id)}
                        data-active={filter === id}
                        className="noir-filter-tab noir-focus-ring cursor-pointer"
                      >
                        {label}
                        {filter === id && (
                          <motion.span
                            layoutId="noir-library-filter"
                            className="noir-filter-tab-mark"
                            transition={withReducedMotion(MOTION.panel)}
                          />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="noir-collection-grid">
                {show('playlists') && (
                  <button
                    type="button"
                    onClick={(e) => {
                      flyFrom('favorites', e.currentTarget);
                      setSection('favorites');
                    }}
                    className="noir-collection-card noir-focus-ring"
                  >
                    <NoirCoverSlot flightKey="favorites" className="block w-full">
                      <NoirFavoritesCover size={168} className="!h-auto !w-full aspect-square" />
                    </NoirCoverSlot>
                    <span className="min-w-0">
                      <span className="noir-song-title block truncate">{strings.home.favorites}</span>
                      <span className="noir-song-meta mt-0.5 block truncate">
                        {strings.playlist.songCount(favorites.length)}
                      </span>
                    </span>
                  </button>
                )}
                {show('playlists') &&
                  playlists.map((playlist) => (
                    <button
                      key={playlist.id}
                      type="button"
                      onClick={(e) => {
                        flyFrom(`playlist:${playlist.id}`, e.currentTarget);
                        openPlaylist(playlist.id);
                      }}
                      className="noir-collection-card noir-focus-ring"
                    >
                      <NoirCoverSlot flightKey={`playlist:${playlist.id}`} className="block w-full">
                        <NoirPlaylistCover
                          playlistId={playlist.id}
                          trackCount={playlist.tracks.length}
                          size={168}
                          className="!h-auto !w-full aspect-square"
                        />
                      </NoirCoverSlot>
                      <span className="min-w-0">
                        <span className="noir-song-title block truncate">{playlist.name}</span>
                        <span className="noir-song-meta mt-0.5 block truncate">
                          {strings.playlist.songCount(playlist.tracks.length)}
                        </span>
                      </span>
                    </button>
                  ))}
                {show('albums') &&
                  savedAlbums.map((album) => (
                    <button
                      key={album.id}
                      type="button"
                      onClick={() => onOpenAlbum?.(album)}
                      className="noir-collection-card noir-focus-ring"
                    >
                      <NoirArtwork
                        source={album.image || undefined}
                        world={worldForCollection(album.id)}
                        seed={album.id}
                        size={168}
                        className="!h-auto !w-full aspect-square"
                      />
                      <span className="min-w-0">
                        <span className="noir-song-title block truncate">{album.title}</span>
                        <span className="noir-song-meta mt-0.5 block truncate">{album.description}</span>
                      </span>
                    </button>
                  ))}
                {show('artists') &&
                  savedArtists.map((artist) => (
                    <button
                      key={artist.name}
                      type="button"
                      onClick={() => onOpenArtist?.(artist)}
                      className="noir-collection-card noir-focus-ring"
                    >
                      <NoirArtwork
                        source={artist.image || undefined}
                        world={worldForCollection(`artist:${artist.name}`)}
                        seed={`artist:${artist.name}`}
                        size={168}
                        round
                        className="!h-auto !w-full aspect-square"
                      />
                      <span className="min-w-0">
                        <span className="noir-song-title block truncate">{artist.name}</span>
                        <span className="noir-song-meta mt-0.5 block truncate">{strings.library.artistKind}</span>
                      </span>
                    </button>
                  ))}
                {/* Last, so your own things come first (review 2026-10-06). */}
                {show('playlists') && (
                  <button
                    type="button"
                    onClick={() => openPlaylist(createPlaylist().id)}
                    className="noir-collection-card noir-focus-ring"
                  >
                    <span className="noir-collection-card-new">
                      <Plus className="h-6 w-6" strokeWidth={1.5} />
                    </span>
                    <span className="noir-song-title truncate">{strings.playlist.newPlaylist}</span>
                  </button>
                )}
              </div>
            </motion.div>
          )}

          {section === 'playlists' && selectedPlaylist && (
            <motion.div
              key={`playlist-${selectedPlaylist.id}`}
              // No rise: the header cover is a flight target and must not move under it.
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0 } }}
              transition={withReducedMotion(MOTION.panel)}
            >
              <NoirUserPlaylistPage
                playlist={selectedPlaylist}
                favorites={favorites}
                onBack={backToRoot}
                onAddToQueue={onAddToQueue}
                onPlayPlaylist={onPlayPlaylist}
                onPlayNext={onPlayNext}
                onToggleFavorite={onToggleFavorite}
              />
            </motion.div>
          )}

          {section === 'history' && (
            <motion.div
              key="history"
              className="noir-settle-group"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0 } }}
              transition={withReducedMotion(MOTION.panel)}
            >
              <NoirHistoryView
                favorites={favorites}
                recentTracks={recentTracks}
                onPlayPlaylist={onPlayPlaylist}
                onAddToQueue={onAddToQueue}
                onPlayNext={onPlayNext}
                onToggleFavorite={onToggleFavorite}
              />
            </motion.div>
          )}

          {section === 'stats' && (
            <motion.div
              key="stats"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0 } }}
              transition={withReducedMotion(MOTION.panel)}
            >
              <NoirStatsView favorites={favorites} recentTracks={recentTracks} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
