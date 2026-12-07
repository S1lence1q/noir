import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { AnimatePresence, motion, Reorder } from 'motion/react';
import { useProgressiveList } from '../../../hooks/useProgressiveList';
import { ArrowLeft, Check, MoreHorizontal, Pencil, Plus, Search, Shuffle, Trash2, X } from 'lucide-react';
import { SearchResult } from '../../../types';
import { strings } from '../../../constants/strings';
import { isTrackFavorite } from '../../../utils/favoriteUtils';
import { EASE_PREMIUM, MOTION, prefersReducedMotion, withReducedMotion } from '../../../utils/motionPresets';
import { executeSearchAPI } from '../../../utils/api/pipedSearch';
import { buildRadioTracks } from '../../../services/radio/buildRadio';
import { NOIR_STORAGE_KEYS, readJsonStorage } from '../../../utils/noirStorage';
import {
  UserPlaylist,
  addTrackToPlaylist,
  consumePendingRename,
  deletePlaylist,
  playlistHasTrack,
  removeTrackFromPlaylist,
  renamePlaylist,
  reorderPlaylist,
} from '../../../utils/playlistStore';
import { NoirPlaylistCover } from './NoirPlaylistCover';
import { NoirArtwork } from './NoirArtwork';
import { NoirSongRow } from './NoirSongRow';
import { NoirPlayPauseIcon } from './NoirPlayPauseIcon';
import { useCollectionMark } from './NoirNowPlayingContext';
import { noirToast } from './NoirToast';
import { NoirCollectionToolbar } from './NoirCollectionToolbar';
import { NoirCoverSlot } from './NoirCoverFlight';
import {
  sortCollection,
  useKnownDurations,
  withKnownDuration,
  type CollectionSort,
} from '../../../utils/collectionSort';

type NoirUserPlaylistPageProps = {
  playlist: UserPlaylist;
  favorites: SearchResult[];
  onBack: () => void;
  onAddToQueue: (track: SearchResult) => void;
  onPlayPlaylist: (tracks: SearchResult[], label?: string, startIndex?: number) => void;
  onPlayNext?: (track: SearchResult) => void;
  onToggleFavorite: (track: SearchResult) => void;
};

function shuffled<T>(items: T[]): T[] {
  const next = [...items];
  for (let i = next.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [next[i], next[j]] = [next[j], next[i]];
  }
  return next;
}

/** Flies a copy of `from` to the bottom of `target` — the spot where the new row will render. */
function flyCover(from: HTMLElement | null, target: HTMLElement | null) {
  if (!from || !target || prefersReducedMotion()) return;
  const a = from.getBoundingClientRect();
  const t = target.getBoundingClientRect();
  const size = 48;
  // New rows append at the list's bottom edge; the row's cover sits 12px in (row padding).
  const toX = t.left + 12;
  const toY = t.bottom + 12;
  const ghost = from.cloneNode(true) as HTMLElement;
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${a.left}px`,
    top: `${a.top}px`,
    width: `${a.width}px`,
    height: `${a.height}px`,
    margin: '0',
    zIndex: '9998',
    pointerEvents: 'none',
    borderRadius: '8px',
    boxShadow: '0 12px 32px rgba(0,0,0,0.6)',
  });
  document.body.appendChild(ghost);
  const dx = toX - a.left;
  const dy = toY - a.top;
  const scale = size / a.width;
  ghost
    .animate(
      [
        { transform: 'translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(${dx * 0.55}px, ${dy * 0.35 - 40}px) scale(${1 + (scale - 1) * 0.5})`, opacity: 1, offset: 0.5 },
        { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, opacity: 0.2 },
      ],
      { duration: 520, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
    )
    .finished.finally(() => ghost.remove());
}

export function NoirUserPlaylistPage({
  playlist,
  favorites,
  onBack,
  onAddToQueue,
  onPlayPlaylist,
  onPlayNext,
  onToggleFavorite,
}: NoirUserPlaylistPageProps) {
  const playlistMark = useCollectionMark(playlist.name);
  const [justCreated] = useState(() => consumePendingRename(playlist.id));
  const [editing, setEditing] = useState(justCreated);
  const [draft, setDraft] = useState(playlist.name);
  const [menuOpen, setMenuOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(() => playlist.tracks.length === 0);
  const [order, setOrder] = useState(() => playlist.tracks.map((t) => t.id));
  const orderRef = useRef(order);
  orderRef.current = order;
  const titleInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const reduced = prefersReducedMotion();
  const [sort, setSort] = useState<CollectionSort>('custom');
  const durations = useKnownDurations();

  useEffect(() => {
    setOrder(playlist.tracks.map((t) => t.id));
  }, [playlist.tracks]);

  useEffect(() => {
    if (!editing) setDraft(playlist.name);
  }, [playlist.name, editing]);

  useEffect(() => {
    if (!editing) return;
    // Let the entrance animation start before focusing, so selection doesn't flash mid-scale.
    const timer = setTimeout(() => {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }, justCreated ? 180 : 0);
    return () => clearTimeout(timer);
  }, [editing, justCreated]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [menuOpen]);

  const byId = new Map(playlist.tracks.map((t) => [t.id, t]));
  const orderedTracks = order.map((id) => byId.get(id)).filter((t): t is SearchResult => !!t);
  const hasTracks = orderedTracks.length > 0;
  // Custom is your drag order; any other sort is a view of it (nothing is rewritten, no dragging).
  const shownTracks = sortCollection(orderedTracks, sort, (t) => t.addedAt).map((t) => withKnownDuration(t, durations));
  const slice = useProgressiveList(shownTracks.length);
  const drawnTracks = shownTracks.slice(0, slice.count);

  const commitTitle = () => {
    renamePlaylist(playlist.id, draft);
    setEditing(false);
  };

  const handleDelete = () => {
    setMenuOpen(false);
    const restore = deletePlaylist(playlist.id);
    onBack();
    noirToast({ text: strings.playlist.deleted, action: { label: strings.playlist.undo, onClick: restore } });
  };

  const handleRemove = (track: SearchResult) => {
    const restore = removeTrackFromPlaylist(playlist.id, track.id);
    noirToast({
      text: strings.playlist.removedFrom(playlist.name),
      cover: track.thumbnail,
      action: { label: strings.playlist.undo, onClick: restore },
    });
  };

  const enter = (delay: number) =>
    justCreated && !reduced
      ? {
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.42, ease: EASE_PREMIUM, delay },
        }
      : {};

  return (
    <div className="noir-playlist-layout">
      {/* Row buttons: favorite, remove, add to queue, more — the column head matches their width. */}
      <div className="min-w-0 pb-6" style={{ '--noir-row-actions': '150px' } as CSSProperties}>
        <button type="button" onClick={onBack} className="noir-back-link noir-focus-ring">
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
          {strings.playlist.back}
        </button>

        <header className="mt-5 flex items-end gap-6">
          <motion.div
            initial={justCreated && !reduced ? { opacity: 0, scale: 0.4, rotate: -6 } : false}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22, mass: 0.9 }}
          >
            <NoirCoverSlot flightKey={`playlist:${playlist.id}`} takeOffOnLeave className="block">
              <NoirPlaylistCover playlistId={playlist.id} trackCount={orderedTracks.length} size={200} />
            </NoirCoverSlot>
          </motion.div>
          <div className="min-w-0 flex-1 pb-1">
            <motion.div {...enter(0.14)}>
              {editing ? (
                <input
                  ref={titleInputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={commitTitle}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitTitle();
                    if (e.key === 'Escape') {
                      setDraft(playlist.name);
                      setEditing(false);
                    }
                  }}
                  maxLength={80}
                  className="noir-collection-title noir-collection-title--input"
                  aria-label={strings.playlist.rename}
                />
              ) : (
                <h1>
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="noir-collection-title text-left noir-focus-ring"
                    data-tip={strings.playlist.renameHint}
                  >
                    {playlist.name}
                  </button>
                </h1>
              )}
            </motion.div>
            <motion.p className="mt-2 text-[13px] text-[color:var(--noir-text-secondary)]" {...enter(0.2)}>
              {strings.playlist.songCount(orderedTracks.length)}
            </motion.p>

            <motion.div className="mt-5 flex items-center gap-2" {...enter(0.26)}>
              <motion.button
                type="button"
                disabled={!hasTracks}
                onClick={
                  playlistMark.active ? playlistMark.toggle : () => onPlayPlaylist(orderedTracks, playlist.name)
                }
                className="noir-play-round noir-focus-ring"
                aria-label={playlistMark.running ? strings.playlist.pause : strings.playlist.play}
                whileTap={{ scale: 0.94 }}
                transition={MOTION.tap}
              >
                <NoirPlayPauseIcon playing={playlistMark.running} size={22} />
              </motion.button>
              <button
                type="button"
                disabled={!hasTracks}
                onClick={() => onPlayPlaylist(shuffled(orderedTracks), playlist.name)}
                className="noir-icon-button noir-focus-ring"
                aria-label={strings.playlist.shuffle}
                data-tip={strings.playlist.shuffle}
              >
                <Shuffle className="h-[18px] w-[18px]" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => setPanelOpen((open) => !open)}
                className="noir-button-secondary ml-1 noir-focus-ring"
                data-active={panelOpen ? 'true' : 'false'}
                aria-expanded={panelOpen}
              >
                <Plus className="h-3.5 w-3.5" strokeWidth={2.25} />
                {strings.playlist.addSongs}
              </button>
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((open) => !open)}
                  className="noir-icon-button noir-focus-ring"
                  aria-label={strings.playlist.more}
                  aria-expanded={menuOpen}
                >
                  <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={1.75} />
                </button>
                <AnimatePresence>
                  {menuOpen && (
                    <motion.div
                      className="noir-menu absolute left-0 top-full z-20 mt-2 w-48"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={withReducedMotion(MOTION.panel)}
                      role="menu"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        className="noir-menu-item"
                        onClick={() => {
                          setMenuOpen(false);
                          setEditing(true);
                        }}
                      >
                        <Pencil className="h-4 w-4" strokeWidth={1.75} />
                        {strings.playlist.rename}
                      </button>
                      <button type="button" role="menuitem" className="noir-menu-item noir-menu-item--danger" onClick={handleDelete}>
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                        {strings.playlist.delete}
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </div>
        </header>

        {hasTracks && (
          <div className="mt-10">
            <NoirCollectionToolbar sort={sort} options={['custom', 'recent', 'title', 'artist']} onSort={setSort} />
          </div>
        )}
        {sort === 'custom' ? (
          <Reorder.Group
            ref={listRef}
            axis="y"
            values={order.slice(0, slice.count)}
            // Only the drawn slice can be dragged; the rest keeps its place after it.
            onReorder={(head) => setOrder([...head, ...orderRef.current.slice(head.length)])}
            className={`flex flex-col gap-0.5 ${hasTracks ? '' : 'mt-10'}`}
          >
            <AnimatePresence initial={false}>
              {drawnTracks.map((track, i) => (
                <PlaylistTrackItem
                  key={track.id}
                  track={track}
                  isFavorite={isTrackFavorite(favorites, track)}
                  onDragEnd={() => reorderPlaylist(playlist.id, orderRef.current)}
                  onPlay={() => onPlayPlaylist(shownTracks, playlist.name, i)}
                  onRemove={() => handleRemove(track)}
                  onAddToQueue={onAddToQueue}
                  onPlayNext={onPlayNext}
                  onToggleFavorite={onToggleFavorite}
                />
              ))}
            </AnimatePresence>
          </Reorder.Group>
        ) : (
          <ul ref={listRef} className="flex flex-col gap-0.5">
            {drawnTracks.map((track, i) => (
              <li key={track.id}>
                <PlaylistTrackRow
                  track={track}
                  isFavorite={isTrackFavorite(favorites, track)}
                  onPlay={() => onPlayPlaylist(shownTracks, playlist.name, i)}
                  onRemove={() => handleRemove(track)}
                  onAddToQueue={onAddToQueue}
                  onPlayNext={onPlayNext}
                  onToggleFavorite={onToggleFavorite}
                  allowExternalDrag
                />
              </li>
            ))}
          </ul>
        )}
        <div ref={slice.spacerRef} style={{ height: slice.spacerHeight }} aria-hidden />

        {!hasTracks && (
          <motion.div className="noir-playlist-empty" {...enter(0.32)}>
            <span className="noir-playlist-empty-slot" aria-hidden />
            <span className="text-[13px] text-[color:var(--noir-text-tertiary)]">
              {panelOpen ? strings.playlist.emptyWithPanel : strings.playlist.emptyRow}
            </span>
          </motion.div>
        )}
      </div>

      <div className="noir-add-panel-rail">
        <AnimatePresence initial={false}>
          {panelOpen && (
            <NoirAddSongsPanel
              key="add-panel"
              target={{
                has: (track) => playlistHasTrack(playlist, track),
                add: (track) => addTrackToPlaylist(playlist.id, track),
              }}
              favorites={favorites}
              seeds={orderedTracks}
              listRef={listRef}
              delay={justCreated ? 0.24 : 0}
              onClose={() => setPanelOpen(false)}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

type PlaylistTrackItemProps = {
  track: SearchResult;
  isFavorite: boolean;
  onDragEnd: () => void;
  onPlay: () => void;
  onRemove: () => void;
  onAddToQueue: (track: SearchResult) => void;
  onPlayNext?: (track: SearchResult) => void;
  onToggleFavorite: (track: SearchResult) => void;
};

function PlaylistTrackItem({
  track,
  isFavorite,
  onDragEnd,
  onPlay,
  onRemove,
  onAddToQueue,
  onPlayNext,
  onToggleFavorite,
}: PlaylistTrackItemProps) {
  // A drag ends with a click on the same row; swallow it so reordering never starts playback.
  const draggedRef = useRef(false);

  return (
    <Reorder.Item
      value={track.id}
      onDragStart={() => {
        draggedRef.current = true;
      }}
      onDragEnd={() => {
        onDragEnd();
        setTimeout(() => {
          draggedRef.current = false;
        }, 0);
      }}
      className="noir-playlist-item select-none"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.16 } }}
      whileDrag={{
        scale: 1.02,
        boxShadow: '0 12px 32px rgba(0,0,0,0.65)',
        zIndex: 5,
        cursor: 'grabbing',
      }}
      // Layout spring for sibling slide; 120 ms settle matches craft. Width is fixed by the add-rail so resize stretch stays gone.
      transition={{
        ...MOTION.panel,
        layout: { duration: 0.12, ease: EASE_PREMIUM },
      }}
    >
      <PlaylistTrackRow
        track={track}
        isFavorite={isFavorite}
        onPlay={() => {
          if (!draggedRef.current) onPlay();
        }}
        onRemove={onRemove}
        onAddToQueue={onAddToQueue}
        onPlayNext={onPlayNext}
        onToggleFavorite={onToggleFavorite}
      />
    </Reorder.Item>
  );
}

/** One playlist row: duration and Date added columns, remove on hover. */
function PlaylistTrackRow({
  track,
  isFavorite,
  onPlay,
  onRemove,
  onAddToQueue,
  onPlayNext,
  onToggleFavorite,
  allowExternalDrag = false,
}: Omit<PlaylistTrackItemProps, 'onDragEnd'> & { allowExternalDrag?: boolean }) {
  return (
    <NoirSongRow
      track={track}
      isFavorite={isFavorite}
      showDuration
      showAdded
      addedAt={track.addedAt}
      allowExternalDrag={allowExternalDrag}
      onPlay={onPlay}
      onAddToQueue={onAddToQueue}
      onPlayNext={onPlayNext}
      onToggleFavorite={onToggleFavorite}
      onRemoveFromPlaylist={() => onRemove()}
      extraAction={
        <button
          type="button"
          onClick={onRemove}
          className="flex h-9 w-9 items-center justify-center rounded-full text-[color:var(--noir-text-secondary)] hover:bg-white/[0.08] hover:text-white"
          aria-label={strings.playlist.removeFromPlaylist}
          data-tip={strings.playlist.removeFromPlaylist}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <X className="h-4 w-4" strokeWidth={2} />
        </button>
      }
    />
  );
}

export type AddPanelSource = 'favorites' | 'recents';
type PanelSource = AddPanelSource | 'suggested';

const SOURCE_LABEL: Record<PanelSource, string> = {
  favorites: strings.playlist.tabFavorites,
  recents: strings.playlist.tabRecents,
  suggested: strings.playlist.tabSuggested,
};

/**
 * Songs like the playlist's newest few: one radio per seed, taken in turns, minus what's already in.
 * Built once per set of seeds (taken when the tab opens).
 */
function useSuggestions(seeds: SearchResult[], active: boolean, has: (track: SearchResult) => boolean) {
  const seedKey = seeds.map((t) => t.id).join('|');
  const [state, setState] = useState<{ key: string; tracks: SearchResult[] } | null>(null);
  const hasRef = useRef(has);
  hasRef.current = has;
  useEffect(() => {
    if (!active || !seedKey || state?.key === seedKey) return;
    let cancelled = false;
    void Promise.all(seeds.map((seed) => buildRadioTracks(seed, { limit: 12 }).catch(() => [] as SearchResult[]))).then(
      (stations) => {
        if (cancelled) return;
        const seen = new Set<string>();
        const out: SearchResult[] = [];
        for (let i = 0; out.length < 24 && stations.some((s) => i < s.length); i++) {
          for (const station of stations) {
            const track = station[i];
            if (!track) continue;
            const key = `${track.artist.toLowerCase()}::${track.title.toLowerCase()}`;
            if (seen.has(key) || hasRef.current(track)) continue;
            seen.add(key);
            out.push(track);
          }
        }
        setState({ key: seedKey, tracks: out });
      }
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, seedKey]);
  return state?.key === seedKey ? state.tracks : null;
}

/** What the add panel fills: a user playlist, or Favorites. */
export type AddPanelTarget = {
  has: (track: SearchResult) => boolean;
  /** Returns false when nothing was added. */
  add: (track: SearchResult) => boolean;
};

const ADD_PANEL_SPRING = { type: 'spring' as const, stiffness: 380, damping: 32, mass: 0.85 };
const ADD_PANEL_STAGGER = {
  initial: {},
  animate: {
    transition: { staggerChildren: 0.05, delayChildren: 0.06 },
  },
};
const ADD_PANEL_ITEM = {
  initial: { opacity: 0, y: 12 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.44, ease: EASE_PREMIUM },
  },
};

export function NoirAddSongsPanel({
  target,
  favorites,
  sources: baseSources = ['favorites', 'recents'],
  seeds = [],
  listRef,
  delay,
  onClose,
}: {
  target: AddPanelTarget;
  favorites: SearchResult[];
  sources?: AddPanelSource[];
  /** The collection's songs: once there is one, a Suggested tab offers songs like them. */
  seeds?: SearchResult[];
  listRef?: RefObject<HTMLElement | null>;
  delay: number;
  onClose: () => void;
}) {
  const reduced = prefersReducedMotion();
  const sources: PanelSource[] = seeds.length > 0 ? [...baseSources, 'suggested'] : baseSources;
  const [source, setSource] = useState<PanelSource>(
    sources.includes('favorites') && favorites.length > 0 ? 'favorites' : 'recents'
  );
  // Seeds are taken when you open the tab: songs you add from it then show as added, not reshuffle the list.
  const [suggestSeeds, setSuggestSeeds] = useState<SearchResult[]>([]);
  const suggestions = useSuggestions(suggestSeeds, source === 'suggested', target.has);
  const [recents] = useState<SearchResult[]>(() => readJsonStorage<SearchResult[]>(NOIR_STORAGE_KEYS.recentlyPlayed, []));
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const requestRef = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const id = ++requestRef.current;
    const timer = setTimeout(async () => {
      try {
        const next = await executeSearchAPI(q, 12);
        if (id === requestRef.current) setResults(next);
      } catch {
        if (id === requestRef.current) setResults([]);
      } finally {
        if (id === requestRef.current) setLoading(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const showingSearch = query.trim().length >= 2;
  const list = showingSearch
    ? results
    : source === 'favorites'
      ? favorites
      : source === 'suggested'
        ? (suggestions ?? [])
        : recents;

  const add = (track: SearchResult, coverEl: HTMLElement | null) => {
    if (!target.add(track)) return;
    flyCover(coverEl, listRef?.current ?? null);
  };

  return (
    <motion.aside
      className="noir-add-panel"
      initial={reduced ? { opacity: 0 } : { opacity: 0, x: 56 }}
      animate={{ opacity: 1, x: 0 }}
      exit={
        reduced
          ? { opacity: 0, transition: { duration: 0.12 } }
          : { opacity: 0, x: 36, transition: { duration: 0.22, ease: EASE_PREMIUM } }
      }
      transition={
        reduced
          ? withReducedMotion({ ...MOTION.panel, delay })
          : { ...ADD_PANEL_SPRING, delay }
      }
      aria-label={strings.playlist.addSongs}
    >
      <motion.div
        className="flex min-h-0 flex-1 flex-col"
        variants={reduced ? undefined : ADD_PANEL_STAGGER}
        initial={reduced ? false : 'initial'}
        animate="animate"
      >
        <motion.div className="flex items-center justify-between gap-4 px-1" variants={reduced ? undefined : ADD_PANEL_ITEM}>
          <h2 className="noir-section-title">{strings.playlist.addSongs}</h2>
          <button
            type="button"
            onClick={onClose}
            className="noir-icon-button !h-8 !w-8 noir-focus-ring"
            aria-label={strings.playlist.close}
            data-tip={strings.playlist.close}
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </motion.div>

        <motion.label className="noir-inline-search mt-3 !max-w-none" variants={reduced ? undefined : ADD_PANEL_ITEM}>
          <Search className="h-4 w-4 shrink-0 text-[color:var(--noir-text-tertiary)]" strokeWidth={1.75} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                if (query) setQuery('');
                else onClose();
              }
            }}
            placeholder={strings.playlist.searchPlaceholder}
            className="min-w-0 flex-1 bg-transparent text-[14px] text-[color:var(--noir-text-primary)] outline-none placeholder:text-[color:var(--noir-text-tertiary)]"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} className="text-[color:var(--noir-text-tertiary)] hover:text-white" aria-label="Clear">
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          )}
        </motion.label>

        {!showingSearch && sources.length > 1 && (
          <motion.div className="mt-3 flex gap-1 px-1" role="tablist" variants={reduced ? undefined : ADD_PANEL_ITEM}>
            {sources.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={source === id}
                data-active={source === id ? 'true' : 'false'}
                onClick={() => {
                  if (id === 'suggested' && source !== 'suggested') setSuggestSeeds(seeds.slice(-3));
                  setSource(id);
                }}
                className="noir-nav-item h-8 px-3 text-[12px] font-medium noir-focus-ring"
              >
                {SOURCE_LABEL[id]}
              </button>
            ))}
          </motion.div>
        )}

        <motion.div
          className="noir-add-panel-list"
          variants={reduced ? undefined : ADD_PANEL_ITEM}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={showingSearch ? `search:${query.trim()}` : source}
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -6, transition: MOTION.exit }}
              transition={withReducedMotion({ duration: 0.28, ease: EASE_PREMIUM })}
            >
              {showingSearch && loading && results.length === 0 && (
                <p className="px-2 py-4 text-[13px] text-[color:var(--noir-text-tertiary)]">{strings.playlist.searching}</p>
              )}
              {showingSearch && !loading && results.length === 0 && (
                <p className="px-2 py-4 text-[13px] text-[color:var(--noir-text-secondary)]">{strings.playlist.noResults(query.trim())}</p>
              )}
              {!showingSearch && source === 'suggested' && suggestions === null && (
                <p className="px-2 py-4 text-[13px] text-[color:var(--noir-text-tertiary)]">
                  {strings.playlist.findingSuggestions}
                </p>
              )}
              {!showingSearch && list.length === 0 && (source !== 'suggested' || suggestions !== null) && (
                <p className="px-2 py-4 text-[13px] text-[color:var(--noir-text-tertiary)]">
                  {source === 'favorites'
                    ? strings.playlist.noFavorites
                    : source === 'suggested'
                      ? strings.playlist.noSuggestions
                      : strings.playlist.noRecents}
                </p>
              )}
              {list.map((track, i) => (
                <AddRow
                  key={track.id}
                  track={track}
                  added={target.has(track)}
                  index={i}
                  reduced={reduced}
                  onAdd={add}
                />
              ))}
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </motion.div>
    </motion.aside>
  );
}

function AddRow({
  track,
  added,
  index,
  reduced,
  onAdd,
}: {
  track: SearchResult;
  added: boolean;
  index: number;
  reduced: boolean;
  onAdd: (track: SearchResult, coverEl: HTMLElement | null) => void;
}) {
  const coverRef = useRef<HTMLSpanElement>(null);
  return (
    <motion.div
      className="noir-add-row"
      data-added={added ? 'true' : 'false'}
      initial={reduced ? false : { opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={
        reduced
          ? undefined
          : { duration: 0.4, ease: EASE_PREMIUM, delay: Math.min(index, 8) * 0.03 }
      }
    >
      {/* Suggestions come from the music graph and can lack a cover: NOIR's own stands in (D3). */}
      <span ref={coverRef} className="block h-10 w-10 shrink-0">
        <NoirArtwork source={track.thumbnail || undefined} world="ink" seed={track.id} size={40} radius={6} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="noir-song-title truncate">{track.title}</p>
        <p className="noir-song-meta truncate">{track.artist}</p>
      </div>
      <motion.button
        type="button"
        disabled={added}
        onClick={() => onAdd(track, coverRef.current)}
        className="noir-add-icon noir-focus-ring"
        data-added={added ? 'true' : 'false'}
        aria-label={added ? strings.playlist.added : strings.playlist.add}
        data-tip={added ? strings.playlist.added : strings.playlist.add}
        whileTap={added ? undefined : { scale: 0.88 }}
        transition={MOTION.tap}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={added ? 'added' : 'add'}
            className="flex"
            initial={{ opacity: 0, scale: 0.5, rotate: added ? -30 : 0 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.5 }}
            transition={MOTION.pop}
          >
            {added ? <Check className="h-4 w-4" strokeWidth={2.5} /> : <Plus className="h-4 w-4" strokeWidth={2.25} />}
          </motion.span>
        </AnimatePresence>
      </motion.button>
    </motion.div>
  );
}
