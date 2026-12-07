import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { addRecentSearch, removeRecentSearch, useRecentSearches } from '../../../utils/recentSearches';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronRight, Heart, Plus, X } from 'lucide-react';
import { SearchResult, VerifiedArtist } from '../../../types';
import {
  executeSearchAPI,
  getArtistName,
  getHandPickedImage,
  shouldShowArtistCard,
} from '../../../utils/apiUtils';
import { isTrackFavorite } from '../../../utils/favoriteUtils';
import { EASE_PREMIUM, MOTION, prefersReducedMotion, withReducedMotion } from '../../../utils/motionPresets';
import { resolveLink, type UnsupportedReason } from '../../../utils/api/linkResolver';
import { strings } from '../../../constants/strings';
import { useOnline } from '../../../hooks/useOnline';
import { noirToast } from './NoirToast';
import { NoirMark } from './NoirMark';
import { useTrackMark } from './NoirNowPlayingContext';
import { NoirPlaylistCover } from './NoirPlaylistCover';
import { NoirFavoritesCover } from './NoirFavoritesCover';
import { searchAlbums, type GraphAlbum } from '../../../services/musicGraph';
import { normalizeName } from '../../../services/musicGraph/normalize';
import { getAppleArtistAlbums, getAppleArtistSongs, getAppleNamesakes } from '../../../services/musicGraph/apple';
import { graphTrackToSearchResult } from '../../../services/discover/discoverFeed';
import { foldForSearch, searchLibrary, songKey } from '../../../utils/librarySearch';
import { rowCoverage, sameName } from '../../../utils/api/searchMatch';
import { cleanArtistName } from '../../../utils/api/musicStreamFilters';
import { usePlaylists } from '../../../utils/playlistStore';
import { useSavedAlbums, useSavedArtists, type SavedAlbum } from '../../../utils/libraryStore';
import { prefetchArtistProfile } from '../../../utils/artistDiscographyLoader';
import { warmTrackStream } from '../../../utils/chartPlaybackUtils';

/** The song part of a result row: marked (bars over the cover) when it is the loaded song. */
function PaletteTrackButton({ track, onPlay }: { track: SearchResult; onPlay: () => void }) {
  const { active, running } = useTrackMark(track);
  return (
    <button
      type="button"
      className="flex min-w-0 flex-1 items-center gap-3 text-left"
      data-playing={active ? 'true' : 'false'}
      onClick={onPlay}
      onPointerEnter={() => warmTrackStream(track)}
      onPointerLeave={() => warmTrackStream(undefined)}
    >
      <span className="noir-search-track-art-wrap">
        <img src={track.thumbnail} alt="" className="noir-search-track-art" />
        {active && (
          <span className="noir-search-track-bars" aria-hidden>
            <span className={`noir-playing-bars ${running ? '' : 'is-paused'}`}>
              <span />
              <span />
              <span />
            </span>
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium text-[color:var(--noir-text-primary)]">
          {track.title}
        </span>
        <span className="block truncate text-[13px] text-[color:var(--noir-text-tertiary)]">
          {cleanArtistName(track.artist)}
        </span>
      </span>
    </button>
  );
}

type NoirSearchPaletteProps = {
  open: boolean;
  onClose: () => void;
  onSelectSong: (song: SearchResult) => void;
  onAddToQueue: (song: SearchResult) => void;
  onPlayNext?: (song: SearchResult) => void;
  onToggleFavorite?: (song: SearchResult) => void;
  onViewArtist?: (artist: VerifiedArtist) => void;
  onFileSelect?: (event: React.ChangeEvent<HTMLInputElement>) => void;
  /** Library rows: open what you already have. */
  onOpenFavorites?: () => void;
  onOpenPlaylist?: (id: string) => void;
  onOpenSavedAlbum?: (album: SavedAlbum) => void;
  onOpenFollowedArtist?: (name: string, image?: string) => void;
  onOpenAlbum?: (album: GraphAlbum) => void;
  favorites?: SearchResult[];
  recentTracks?: SearchResult[];
};

type Group = 'searched' | 'recent' | 'library' | 'top' | 'artist' | 'songs' | 'albums';

/** One selectable line: a song (plays, with row actions) or a link (opens a page). */
type Row =
  | { group: Group; key: string; kind: 'track'; track: SearchResult; onRemove?: () => void }
  | {
      group: Group;
      key: string;
      kind: 'link';
      onRemove?: () => void;
      title: string;
      subtitle: string;
      art: ReactNode;
      large?: boolean;
      open: () => void;
    };

const SKELETON_ROWS: Array<[number, number]> = [[52, 30], [64, 26], [44, 34], [58, 28], [48, 32]];

const GROUP_LABEL: Record<Group, string> = {
  searched: strings.search.recentSearches,
  recent: strings.search.recent,
  library: strings.search.inLibrary,
  top: strings.search.topResult,
  artist: strings.search.artist,
  songs: strings.search.songs,
  albums: strings.search.albums,
};

function recordKind(type: GraphAlbum['recordType'] | undefined): string {
  if (type === 'single') return strings.artist.single;
  if (type === 'ep') return strings.artist.ep;
  return strings.artist.album;
}

function RoundArt({ src, name, large }: { src?: string; name: string; large?: boolean }) {
  const cls = `noir-search-artist-avatar${large ? '' : ' is-small'}`;
  return src ? (
    <img src={src} alt="" className={cls} />
  ) : (
    <span className={`${cls} noir-search-artist-avatar--fallback`}>{(name.trim().charAt(0) || '·').toUpperCase()}</span>
  );
}

function artistFromQuery(query: string, results: SearchResult[]): VerifiedArtist | null {
  if (!shouldShowArtistCard(query) || results.length === 0) return null;
  const candidate = getArtistName(query, results);
  if (!candidate) return null;
  const handPicked = getHandPickedImage(candidate.name);
  return {
    name: candidate.name,
    thumbnail: handPicked || candidate.thumbnail,
    channelId: candidate.channelId,
    isTopic: candidate.isTopic,
    // Titles credited to this name in the results: weak evidence for which namesake (decision 011).
    hintTitles: results
      .filter((r) => normalizeName(r.artist) === normalizeName(candidate.name))
      .map((r) => r.title)
      .slice(0, 3),
    byNameSearch: sameName(query, candidate.name),
  };
}

type StorefrontPick = { name: string; image?: string; songs: SearchResult[]; albums: GraphAlbum[] };

/**
 * A bare name several artists share (Trim, Fed, Mas): the stream source's results lean on its own
 * region, so Apple's Danish catalog picks the artist instead, the same one the profile opens
 * (`byNameSearch` in resolveArtistIdentity). Null when Apple has one or no artist by that name.
 */
async function loadStorefrontPick(name: string): Promise<StorefrontPick | null> {
  const namesakes = await getAppleNamesakes(name);
  if (namesakes.length < 2) return null;
  const top = namesakes[0];
  const [songs, releases] = await Promise.all([
    getAppleArtistSongs(top.id, name, 6).catch(() => []),
    getAppleArtistAlbums(top.id, 4).catch(() => []),
  ]);
  return {
    name,
    image: top.image,
    songs: songs.map((track) => graphTrackToSearchResult(track, `apple:${top.id}`)),
    albums: releases,
  };
}

function QueueNextIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M4 6h12" />
      <path d="M4 12h8" />
      <path d="M4 18h8" />
      <path d="M16 12l4 3.2V8.8L16 12z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function NoirSearchPalette({
  open,
  onClose,
  onSelectSong,
  onAddToQueue,
  onPlayNext,
  onToggleFavorite,
  onViewArtist,
  onFileSelect,
  onOpenFavorites,
  onOpenPlaylist,
  onOpenSavedAlbum,
  onOpenFollowedArtist,
  onOpenAlbum,
  favorites = [],
  recentTracks = [],
}: NoirSearchPaletteProps) {
  const playlists = usePlaylists();
  const savedAlbums = useSavedAlbums();
  const savedArtists = useSavedArtists();
  const [albums, setAlbums] = useState<GraphAlbum[]>([]);
  const reduced = prefersReducedMotion();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  // The query the shown results belong to: while a newer query runs, the old rows (and their artist card) stay, dimmed.
  const [resultsQuery, setResultsQuery] = useState('');
  const [searchFailed, setSearchFailed] = useState(false);
  // What a pasted link turned out to be: explained in the palette itself, where the person is looking.
  const [linkNote, setLinkNote] = useState<UnsupportedReason | 'spotify' | null>(null);
  const online = useOnline();
  const [focusedIndex, setFocusedIndex] = useState(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);
  const suggestions = recentTracks.slice(0, 3);
  const recentSearches = useRecentSearches();
  const showingSuggestions = !query.trim() && !isSearching;
  const baseArtistCard = useMemo(
    () => (!showingSuggestions ? artistFromQuery(resultsQuery, results) : null),
    [resultsQuery, results, showingSuggestions]
  );
  // A bare name several artists share: the results may show a namesake (US Trim), so the card shows
  // the artist Apple's Danish catalog ranks first, the one the profile opens (resolveArtistIdentity).
  // Its songs and releases replace the namesake's rows under the card. Set in the same commit as
  // the results, so the namesake's rows never show first.
  const [storefrontPick, setStorefrontPick] = useState<StorefrontPick | null>(null);
  const artistCard = useMemo(() => {
    if (!baseArtistCard || storefrontPick?.name !== baseArtistCard.name) return baseArtistCard;
    // Only the picture changes: opening still resolves through byNameSearch, where the person's
    // own songs by this name outrank Apple's order.
    return {
      ...baseArtistCard,
      thumbnail: getHandPickedImage(baseArtistCard.name) || storefrontPick.image || baseArtistCard.thumbnail,
    };
  }, [baseArtistCard, storefrontPick]);
  // The card is the likeliest next tap: resolve its identity and Popular while the person reads, so
  // the profile opens from memory (Spotify opens an artist from search in one frame).
  useEffect(() => {
    if (!artistCard || isSearching) return;
    const t = window.setTimeout(() => {
      void prefetchArtistProfile({
        name: artistCard.name,
        channelId: artistCard.channelId,
        isTopic: artistCard.isTopic || /\btopic\b/i.test(artistCard.name),
        hintTitles: artistCard.hintTitles,
        byNameSearch: artistCard.byNameSearch,
      });
    }, 150);
    return () => window.clearTimeout(t);
  }, [artistCard, isSearching]);
  // Nothing remote for this query yet: the places where Artist / Songs will land hold exact-shape skeletons.
  const showSkeleton = !showingSuggestions && isSearching && results.length === 0 && !!query.trim();
  const skeletonArtist = showSkeleton && shouldShowArtistCard(query);
  // The palette body animates between heights instead of snapping when the content changes.
  const bodyInnerRef = useRef<HTMLDivElement | null>(null);
  const [bodyHeight, setBodyHeight] = useState<number | null>(null);

  const openAndClose = (fn: () => void) => () => {
    fn();
    onClose();
  };

  const libraryHits = useMemo(
    () =>
      searchLibrary(query, {
        favorites,
        playlists,
        albums: savedAlbums,
        artists: savedArtists,
        recent: recentTracks,
      }),
    [query, favorites, playlists, savedAlbums, savedArtists, recentTracks]
  );

  const rows = useMemo<Row[]>(() => {
    if (showingSuggestions) {
      const out: Row[] = [];
      const searchedTracks = new Set<string>();
      for (const item of recentSearches.slice(0, 5)) {
        const onRemove = () => removeRecentSearch(item.key);
        if (item.kind === 'track') {
          searchedTracks.add(item.track.videoId || item.track.id);
          out.push({ group: 'searched', key: item.key, kind: 'track', track: item.track, onRemove });
        } else if (item.kind === 'artist' && onViewArtist) {
          const { artist } = item;
          out.push({
            group: 'searched',
            key: item.key,
            kind: 'link',
            title: artist.name,
            subtitle: item.followed ? strings.search.artistKind : strings.search.artistPlain,
            art: <RoundArt src={artist.thumbnail} name={artist.name} />,
            open: openAndClose(() => {
              addRecentSearch(item);
              if (item.followed && onOpenFollowedArtist) onOpenFollowedArtist(artist.name, artist.thumbnail || undefined);
              else onViewArtist(artist);
            }),
            onRemove,
          });
        } else if (item.kind === 'album' && onOpenAlbum) {
          const { album } = item;
          out.push({
            group: 'searched',
            key: item.key,
            kind: 'link',
            title: album.title,
            subtitle: strings.search.albumKind(recordKind(album.recordType), album.artist),
            art: <img src={album.image} alt="" className="noir-search-track-art" />,
            open: openAndClose(() => {
              addRecentSearch({ kind: 'album', album });
              onOpenAlbum(album);
            }),
            onRemove,
          });
        }
      }
      for (const track of suggestions) {
        if (searchedTracks.has(track.videoId || track.id)) continue;
        out.push({ group: 'recent', key: `recent:${track.id}`, kind: 'track', track });
      }
      return out;
    }
    const out: Row[] = [];
    const shownSongs = new Set<string>();
    const shownArtists = new Set<string>();
    const shownAlbums = new Set<string>();

    for (const hit of libraryHits) {
      if (hit.kind === 'song') {
        shownSongs.add(songKey(hit.track));
        if (hit.track.videoId) shownSongs.add(hit.track.videoId);
        out.push({ group: 'library', key: hit.key, kind: 'track', track: hit.track });
      } else if (hit.kind === 'favorites' && onOpenFavorites) {
        out.push({
          group: 'library',
          key: hit.key,
          kind: 'link',
          title: strings.nav.favorites,
          subtitle: strings.playlist.songCount(favorites.length),
          art: <NoirFavoritesCover size={40} radius={6} />,
          open: openAndClose(onOpenFavorites),
        });
      } else if (hit.kind === 'playlist' && onOpenPlaylist) {
        const { playlist } = hit;
        out.push({
          group: 'library',
          key: hit.key,
          kind: 'link',
          title: playlist.name,
          subtitle: strings.search.playlistKind(strings.playlist.songCount(playlist.tracks.length)),
          art: <NoirPlaylistCover playlistId={playlist.id} trackCount={playlist.tracks.length} size={40} radius={6} />,
          open: openAndClose(() => onOpenPlaylist(playlist.id)),
        });
      } else if (hit.kind === 'album' && onOpenSavedAlbum) {
        const { album } = hit;
        shownAlbums.add(album.id);
        out.push({
          group: 'library',
          key: hit.key,
          kind: 'link',
          title: album.title,
          subtitle: strings.search.albumKind(recordKind(album.recordType), album.description.split(' · ')[0]),
          art: <img src={album.image} alt="" className="noir-search-track-art" />,
          open: openAndClose(() => onOpenSavedAlbum(album)),
        });
      } else if (hit.kind === 'artist' && onOpenFollowedArtist) {
        const { artist } = hit;
        shownArtists.add(foldForSearch(artist.name));
        out.push({
          group: 'library',
          key: hit.key,
          kind: 'link',
          title: artist.name,
          subtitle: strings.search.artistKind,
          art: <RoundArt src={artist.image} name={artist.name} />,
          open: openAndClose(() => {
            addRecentSearch({ kind: 'artist', artist: { name: artist.name, thumbnail: artist.image || '' }, followed: true });
            onOpenFollowedArtist(artist.name, artist.image);
          }),
        });
      }
    }

    if (artistCard && onViewArtist && !shownArtists.has(foldForSearch(artistCard.name))) {
      const artistRow: Row = {
        group: 'artist',
        key: `artist:${artistCard.name}`,
        kind: 'link',
        title: artistCard.name,
        subtitle: strings.artist.goToArtist,
        art: <RoundArt src={artistCard.thumbnail} name={artistCard.name} large />,
        large: true,
        open: openAndClose(() => {
          addRecentSearch({ kind: 'artist', artist: artistCard });
          onViewArtist(artistCard);
        }),
      };
      // Typing an artist's whole name means the artist: it goes first, above your own songs.
      if (sameName(resultsQuery, artistCard.name)) out.unshift(artistRow);
      else out.push(artistRow);
    }

    // A bare name Apple's Danish catalog decided: that artist's songs first; the results' rows under
    // the same name are a namesake's (the stream source's region), the rest (other artists) stay.
    const pick = artistCard && storefrontPick?.name === artistCard.name ? storefrontPick : null;
    const pickedName = pick ? normalizeName(pick.name) : '';
    const songRows = pick
      ? [...pick.songs, ...results.filter((r) => normalizeName(r.artist) !== pickedName)].slice(0, results.length || 8)
      : results;
    const freshSongs = songRows.filter(
      (track) => !(shownSongs.has(songKey(track)) || (track.videoId && shownSongs.has(track.videoId)))
    );
    // "mas signaler": the query names an artist and one of their songs. That song is the answer, so it
    // leads as the top result (Spotify's pattern), above the artist it belongs to.
    const lead = freshSongs[0];
    const leadCov = lead && !pick ? rowCoverage(resultsQuery, cleanArtistName(lead.artist), lead.title) : null;
    const songIsAnswer = !!leadCov && leadCov.all >= 0.95 && leadCov.artist > 0 && leadCov.title > 0;
    if (songIsAnswer && lead) {
      const at = out.findIndex((r) => r.group === 'artist');
      const topRow: Row = { group: 'top', key: `song:${lead.id}`, kind: 'track', track: lead };
      if (at >= 0) out.splice(at, 0, topRow);
      else out.push(topRow);
    }
    for (const track of songIsAnswer ? freshSongs.slice(1) : freshSongs) {
      out.push({ group: 'songs', key: `song:${track.id}`, kind: 'track', track });
    }

    if (onOpenAlbum) {
      const albumRows = pick
        ? [...pick.albums, ...albums.filter((a) => normalizeName(a.artist) !== pickedName)].slice(0, 4)
        : albums;
      for (const album of albumRows) {
        if (shownAlbums.has(`album:${album.id}`)) continue;
        out.push({
          group: 'albums',
          key: `album:${album.id}`,
          kind: 'link',
          title: album.title,
          subtitle: strings.search.albumKind(recordKind(album.recordType), album.artist),
          art: <img src={album.image} alt="" className="noir-search-track-art" />,
          open: openAndClose(() => {
            addRecentSearch({ kind: 'album', album });
            onOpenAlbum(album);
          }),
        });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showingSuggestions, suggestions.map((t) => t.id).join('|'), recentSearches, libraryHits, artistCard, storefrontPick, results, albums, resultsQuery, query]);

  const rowCount = rows.length;

  useLayoutEffect(() => {
    if (!open) return;
    setQuery('');
    setResults([]);
    setResultsQuery('');
    setAlbums([]);
    setIsSearching(false);
    setSearchFailed(false);
    setFocusedIndex(0);
    // Focus in the same commit that mounts the input, so keys typed right after ⌘K land in it.
    inputRef.current?.focus();
    const t = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    setFocusedIndex(0);
  }, [rowCount, showingSuggestions]);

  // Enter plays the focused row: have its stream ready (rows from Apple carry no video yet).
  const focusedRow = rows[focusedIndex];
  const focusedTrack = focusedRow?.kind === 'track' ? focusedRow.track : undefined;
  useEffect(() => {
    if (open && focusedTrack && !isSearching) warmTrackStream(focusedTrack);
  }, [open, focusedTrack, isSearching]);

  useLayoutEffect(() => {
    if (!open) return;
    const el = bodyInnerRef.current;
    if (!el) return;
    const measure = () => setBodyHeight(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  const runSearch = async (raw: string) => {
    const q = raw.trim();
    if (!q) {
      setResults([]);
      setResultsQuery('');
      setAlbums([]);
      setIsSearching(false);
      return;
    }

    let query = q;
    setLinkNote(null);
    if (/^https?:\/\//i.test(q)) {
      setAlbums([]);
      setIsSearching(true);
      const req = ++requestIdRef.current;
      try {
        const link = await resolveLink(q);
        if (req !== requestIdRef.current) return;
        if (link.kind === 'track') {
          setResults([link.track]);
          setResultsQuery(q);
          setIsSearching(false);
          return;
        }
        if (link.kind === 'unsupported') {
          setResults([]);
          setLinkNote(link.reason);
          setIsSearching(false);
          return;
        }
        // The link only names the song: carry on as a search for it.
        query = link.query;
        setLinkNote('spotify');
      } catch {
        if (req !== requestIdRef.current) return;
        setResults([]);
        noirToast({ text: strings.toast.couldNotLoadLink });
        setIsSearching(false);
        return;
      }
    }

    setIsSearching(true);
    const req = ++requestIdRef.current;
    setSearchFailed(false);
    // Albums come from the music graph; they never hold up the songs and fail quietly.
    const albumsPromise = onOpenAlbum ? searchAlbums(query, 4).catch(() => [] as GraphAlbum[]) : Promise.resolve([]);
    // Asked alongside the search (Apple answers are memoised); only used if the card is the bare name.
    const pickPromise =
      shouldShowArtistCard(query) && query.length >= 3 ? loadStorefrontPick(query).catch(() => null) : null;
    try {
      const [next, nextAlbums] = await Promise.all([executeSearchAPI(query, 8, { throwOnFail: true }), albumsPromise]);
      if (req !== requestIdRef.current) return;
      const card = artistFromQuery(q, next);
      const pick =
        card?.byNameSearch && pickPromise
          ? await Promise.race([pickPromise, new Promise<null>((r) => setTimeout(() => r(null), 2500))])
          : null;
      if (req !== requestIdRef.current) return;
      setStorefrontPick(pick && card ? { ...pick, name: card.name } : null);
      setResults(next);
      setResultsQuery(q);
      // Deezer's album search returns something for almost any text; keep the ones the query names.
      setAlbums(nextAlbums.filter((a) => rowCoverage(query, a.artist, a.title).all >= 0.5));
    } catch {
      if (req !== requestIdRef.current) return;
      setResults([]);
      setSearchFailed(true);
    }
    setIsSearching(false);
  };

  const onQueryChange = (val: string) => {
    setQuery(val);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!val.trim()) {
      setResults([]);
      setResultsQuery('');
      setAlbums([]);
      setLinkNote(null);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    debounceRef.current = setTimeout(() => {
      void runSearch(val);
    }, 250);
  };

  const playRow = (row: Extract<Row, { kind: 'track' }>) => {
    // Songs picked from a search are remembered (Recently played rows are already on this screen).
    if (row.group !== 'recent') addRecentSearch({ kind: 'track', track: row.track });
    onSelectSong(row.track);
    onClose();
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="noir-search-palette-root"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.12 : 0.18 }}
        >
          <button
            type="button"
            className="noir-search-palette-backdrop"
            aria-label={strings.search.close}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={strings.nav.search}
            className="noir-search-palette"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              reduced
                ? { opacity: 0 }
                : { opacity: 0, scale: 0.985, transition: MOTION.exit }
            }
            transition={{ duration: reduced ? 0.12 : 0.24, ease: EASE_PREMIUM }}
          >
            <div className="noir-search-palette-input-row">
              {/* One fixed slot, so the text doesn't shift when the mark swaps for the spinner. */}
              <span className="flex h-4 w-4 shrink-0 items-center justify-center" data-tip={strings.tips.search}>
                <NoirMark size={11} spin={isSearching} className="text-[color:var(--noir-text-primary)]" />
              </span>
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setFocusedIndex((i) => Math.min(i + 1, Math.max(0, rowCount - 1)));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setFocusedIndex((i) => Math.max(i - 1, 0));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const row = rows[focusedIndex];
                    if (row?.kind === 'link') row.open();
                    else if (row) playRow(row);
                    else if (query.trim()) void runSearch(query);
                  }
                }}
                placeholder={strings.search.placeholder}
                className="noir-search-palette-input"
                autoComplete="off"
                spellCheck={false}
              />
              {onFileSelect && (
                <>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="noir-search-palette-file noir-focus-ring"
                    aria-label={strings.search.uploadAudio}
                    data-tip={strings.tips.uploadFile}
                  >
                    {strings.search.file}
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*"
                    onChange={onFileSelect}
                    className="hidden"
                  />
                </>
              )}
              <button
                type="button"
                onClick={onClose}
                className="noir-search-palette-close noir-focus-ring"
                aria-label={strings.search.closeShort}
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>

            <motion.div
              className="noir-search-palette-body"
              initial={false}
              animate={bodyHeight == null ? undefined : { height: bodyHeight + 14 }}
              transition={withReducedMotion(MOTION.panel)}
            >
              <div ref={bodyInnerRef}>
              {!showingSuggestions && !isSearching && rows.length === 0 && query.trim() && (
                searchFailed ? (
                  <div className="noir-search-palette-empty">
                    <p>{online ? strings.searchFailed.title : strings.offline.title}</p>
                    <button
                      type="button"
                      onClick={() => void runSearch(query)}
                      className="noir-link mt-2 noir-focus-ring"
                    >
                      {strings.discover.retry}
                    </button>
                  </div>
                ) : linkNote && linkNote !== 'spotify' ? (
                  <p className="noir-search-palette-empty">
                    {linkNote === 'album'
                      ? strings.search.link.album
                      : linkNote === 'short-link'
                        ? strings.search.link.shortLink
                        : strings.search.link.notSong}
                  </p>
                ) : (
                  <p className="noir-search-palette-empty">{strings.search.noResults(query.trim())}</p>
                )
              )}

              {linkNote === 'spotify' && rows.length > 0 && (
                <p className="noir-search-palette-note">{strings.search.link.spotify}</p>
              )}

              {/* Rows that arrive with a new result set stagger in; rows that stay put don't move. */}
              <div
                className="noir-stagger-rows flex flex-col gap-0.5"
                // Results landing where a skeleton or dimmed rows were arrive in one step, not a stagger.
                data-quiet={!isSearching && resultsQuery ? 'true' : undefined}
              >
                {rows.map((row, rowIndex) => {
                  const active = rowIndex === focusedIndex;
                  const stale = isSearching && (row.group === 'top' || row.group === 'artist' || row.group === 'songs' || row.group === 'albums');
                  const label =
                    rowIndex === 0 || rows[rowIndex - 1].group !== row.group ? (
                      <p className="noir-search-palette-label" data-stale={stale ? 'true' : undefined}>
                        {GROUP_LABEL[row.group]}
                      </p>
                    ) : null;

                  if (row.kind === 'link' && row.onRemove) {
                    const remove = row.onRemove;
                    return (
                      <Fragment key={row.key}>
                        {label}
                        <div
                          data-active={active ? 'true' : 'false'}
                          className="noir-search-palette-row noir-search-palette-row--link group noir-settle"
                          onMouseEnter={() => setFocusedIndex(rowIndex)}
                        >
                          <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={row.open}>
                            {row.art}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[14px] font-medium text-[color:var(--noir-text-primary)]">{row.title}</span>
                              <span className="block truncate text-[13px] text-[color:var(--noir-text-tertiary)]">{row.subtitle}</span>
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={remove}
                            className="noir-search-row-action opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [[data-active=true]_&]:opacity-100"
                            aria-label={strings.search.removeRecent}
                            data-tip={strings.search.removeRecent}
                          >
                            <X className="h-3.5 w-3.5" strokeWidth={2} />
                          </button>
                        </div>
                      </Fragment>
                    );
                  }

                  if (row.kind === 'link') {
                    return (
                      <Fragment key={row.key}>
                        {label}
                        <button
                          type="button"
                          data-active={active ? 'true' : 'false'}
                          data-stale={stale ? 'true' : undefined}
                          className={`noir-search-palette-row ${row.large ? 'noir-search-palette-row--artist' : 'noir-search-palette-row--link'} noir-settle`}
                          onMouseEnter={() => setFocusedIndex(rowIndex)}
                          onClick={row.open}
                        >
                          {row.art}
                          <span className="min-w-0 flex-1 text-left">
                            <span
                              className={`block truncate font-medium text-[color:var(--noir-text-primary)] ${
                                row.large ? 'text-[15px] font-semibold' : 'text-[14px]'
                              }`}
                            >
                              {row.title}
                            </span>
                            <span className="block truncate text-[13px] text-[color:var(--noir-text-tertiary)]">
                              {row.subtitle}
                            </span>
                          </span>
                          <ChevronRight
                            className="h-4 w-4 shrink-0 text-[color:var(--noir-text-tertiary)]"
                            strokeWidth={1.75}
                            aria-hidden
                          />
                        </button>
                      </Fragment>
                    );
                  }

                  const { track } = row;
                  const liked = isTrackFavorite(favorites, track);
                  return (
                    <Fragment key={row.key}>
                      {label}
                      <div
                        data-active={active ? 'true' : 'false'}
                        data-stale={stale ? 'true' : undefined}
                        data-fly-source
                        className="noir-search-palette-row group"
                        onMouseEnter={() => setFocusedIndex(rowIndex)}
                      >
                        <PaletteTrackButton track={track} onPlay={() => playRow(row)} />
                        <div
                          className={`flex shrink-0 items-center gap-0.5 transition-opacity ${
                            liked
                              ? 'opacity-100'
                              : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [[data-active=true]_&]:opacity-100'
                          }`}
                        >
                          {onToggleFavorite && (
                            <button
                              type="button"
                              onClick={() => onToggleFavorite(track)}
                              className="noir-search-row-action"
                              aria-label={liked ? strings.search.removeFavorite : strings.search.addFavorite}
                              data-tip={liked ? strings.search.removeFavorite : strings.search.addFavorite}
                            >
                              <Heart
                                className={`h-3.5 w-3.5 ${liked ? 'fill-current text-[color:var(--noir-accent)]' : ''}`}
                                strokeWidth={liked ? 0 : 1.75}
                              />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onAddToQueue(track)}
                            className="noir-search-row-action"
                            aria-label={strings.search.addToQueue}
                            data-tip={strings.search.addToQueue}
                          >
                            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                          </button>
                          {onPlayNext && (
                            <button
                              type="button"
                              onClick={() => onPlayNext(track)}
                              className="noir-search-row-action"
                              aria-label={strings.search.playNext}
                              data-tip={strings.search.playNext}
                            >
                              <QueueNextIcon />
                            </button>
                          )}
                          {row.onRemove && (
                            <button
                              type="button"
                              onClick={row.onRemove}
                              className="noir-search-row-action"
                              aria-label={strings.search.removeRecent}
                              data-tip={strings.search.removeRecent}
                            >
                              <X className="h-3.5 w-3.5" strokeWidth={2} />
                            </button>
                          )}
                        </div>
                      </div>
                    </Fragment>
                  );
                })}
                {skeletonArtist && (
                  <div className="noir-search-palette-row noir-search-palette-row--artist noir-search-skeleton" aria-hidden>
                    <span className="noir-search-artist-avatar noir-skeleton-box" />
                    <span className="noir-search-skeleton-lines">
                      <span className="noir-skeleton-box" style={{ width: '38%' }} />
                      <span className="noir-skeleton-box" style={{ width: '24%' }} />
                    </span>
                  </div>
                )}
                {showSkeleton && (
                  <>
                    <p className="noir-search-palette-label" aria-hidden>{GROUP_LABEL.songs}</p>
                    {SKELETON_ROWS.map(([a, b], i) => (
                      <div key={i} className="noir-search-palette-row noir-search-skeleton" aria-hidden>
                        <span className="noir-search-track-art noir-skeleton-box" />
                        <span className="noir-search-skeleton-lines">
                          <span className="noir-skeleton-box" style={{ width: `${a}%` }} />
                          <span className="noir-skeleton-box" style={{ width: `${b}%` }} />
                        </span>
                      </div>
                    ))}
                  </>
                )}
              </div>
              </div>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
