import { useState, useEffect, useRef, useCallback, useMemo, type Dispatch, type SetStateAction } from 'react';
import { motion, AnimatePresence } from 'motion/react';

import { PlaybackEngine } from './components/PlaybackEngine';
import { AccentColor, ACCENT_THEMES } from './components/themeUtils';

import { KeyboardShortcutsModal } from './components/KeyboardShortcutsModal';
import { FluidBackground } from './components/FluidBackground';
import { showMiniHUD } from './utils/hudUtils';
import { SearchResult, Playlist, VerifiedArtist } from './types';
import { getDynamicFallbackColors, extractColorsFromImage } from './utils/playerColorUtils';
import { resolveYouTubeForChartTrack } from './utils/chartPlaybackUtils';
import { isLikelyMusicVideoStream } from './utils/apiUtils';
import { prefetchChartTracks } from './utils/chartPrefetch';
import { parseLocalMetadata } from './utils/metadataParser';
import { getPlaybackSongKey } from './utils/playbackSongKey';
import { ensureFavoritedAt, isTrackFavorite } from './utils/favoriteUtils';
import { markDetailHandoff } from './components/shell/noir/NoirDetailOverlay';
import { FAVORITES_IMPORTED_EVENT, RECENTS_IMPORTED_EVENT } from './services/libraryBackup';
import { drainSpotifyAlbums, fillImportedCovers } from './services/importCovers';
import { favoriteBurst, flyToQueue } from './utils/actionMotion';
import { restoreLocalTrack, saveLocalTrack } from './utils/localTrackStorage';
import { strings } from './constants/strings';
import { waitForYouTubeApi } from './utils/youtubeApiReady';
import {
  addTrackToPlaylist,
  createPlaylist,
  patchPlaylistTrackVideoId,
  readPlaylists,
} from './utils/playlistStore';
import { displayArtistName } from './utils/stringUtils';
import { hasRealArtwork, youtubeThumb } from './utils/artwork';
import { getTrackImage } from './services/musicGraph';
import {
  readPlaybackSession,
  readShellTab,
  readShellUiSession,
  writePlaybackSession,
  writeShellUiSession,
  type ShellTab,
} from './utils/sessionRestore';

// Import newly extracted hooks and components
import { useScrollTracking } from './hooks/useScrollTracking';
import { useBackgroundColors } from './hooks/useBackgroundColors';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useSearchLogic } from './hooks/useSearchLogic';
import { useNavigationHistory } from './hooks/useNavigationHistory';
import { useListeningRecorder } from './hooks/useListeningRecorder';
import { useLyrics, prefetchLyrics } from './hooks/useLyrics';
import { useLyricsPresentation } from './hooks/useLyricsPresentation';
import { LandingPage } from './components/LandingPage';
import type { PlaybackSongData } from './types/playback';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/shell/AppShell';
import { ShellPlaybackState } from './components/shell/types';
import { NoirNowPlayingView } from './components/shell/noir/NoirNowPlayingView';
import { NoirPlaybackLoading } from './components/shell/noir/NoirPlaybackLoading';
import { NoirStationBuilding } from './components/shell/noir/NoirStationBuilding';
import { NoirQueueEndPrompt } from './components/shell/noir/NoirQueueEndPrompt';
import { NoirToastHost, noirToast } from './components/shell/noir/NoirToast';
import { NoirNowPlayingProvider } from './components/shell/noir/NoirNowPlayingContext';
import { NoirSearchPalette } from './components/shell/noir/NoirSearchPalette';
import { savedAlbumAsPlaylist } from './utils/libraryStore';
import { albumPage } from './services/discover/discoverFeed';
import { NoirSongMenuHost } from './components/SongRowOptions';
import { setAutoplayAlways, useQueueEndPrompt } from './hooks/useQueueEndPrompt';
import {
  buildAutoplayTracks,
  buildPicksStation,
  buildRadioTracks,
  radioStationLabel,
} from './services/radio/buildRadio';
type AppState = 'landing' | 'processing' | 'ready';
// landing = shell, processing = resolving a track. `ready` is unused (fullscreen player is parked).

function dedupeRecentlyPlayed(list: SearchResult[]) {
  const seen = new Set<string>();
  return list
    .filter((item) => {
      const localKey = `${item.title.trim().toLowerCase()}::${item.artist.trim().toLowerCase()}`;
      const isLocal = item.id.startsWith('local_') || item.audioUrl?.startsWith('blob:');
      const key =
        (isLocal ? `local:${localKey}` : '') ||
        item.videoId?.trim() ||
        item.audioUrl?.trim() ||
        localKey;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 10);
}

async function hydrateLocalTracks(list: SearchResult[]) {
  const hydrated = await Promise.all(
    list.map(async (item) => {
      const isLocal = item.id.startsWith('local_') || item.audioUrl?.startsWith('blob:');
      if (!isLocal) return item;

      const storageKey = item.id.startsWith('local_') ? item.id : item.audioUrl || item.id;
      const audioUrl = await restoreLocalTrack(storageKey).catch(() => null);
      return audioUrl ? { ...item, audioUrl } : null;
    })
  );
  return hydrated.filter((item): item is SearchResult => item !== null);
}

/** Below this width, cover + lyrics + Next up don't fit side by side. */
const NP_DUAL_MIN_WIDTH = 1200;

type LibrarySection = 'favorites' | 'playlists' | 'history' | 'stats';

/** What browser Back restores: the page, its overlays and Now Playing. */
type NavSnapshot = {
  tab: ShellTab;
  nowPlaying: boolean;
  artist: VerifiedArtist | null;
  playlist: Playlist | null;
  librarySection: LibrarySection;
  libraryPlaylistId: string | null;
};

function navKey(s: NavSnapshot): string {
  const library = s.tab === 'myhub' ? `${s.librarySection}:${s.libraryPlaylistId ?? ''}` : '';
  return [s.tab, s.nowPlaying ? 'np' : '', s.artist?.name ?? '', s.playlist?.id ?? '', library].join('|');
}

/** Same page, artist name corrected by identity resolution. */
function isArtistRename(from: string, to: string): boolean {
  const a = from.split('|');
  const b = to.split('|');
  return a.length === b.length && !!a[2] && !!b[2] && a[2] !== b[2] && a.every((v, i) => i === 2 || v === b[i]);
}

export default function App() {
  const [appState, setAppState] = useState<AppState>('landing');
  // Settings is now a tab in the shell, not a modal

  const [activeTab, setActiveTabState] = useState<ShellTab>(() => {
    const ui = readShellUiSession();
    return ui?.activeTab ?? readShellTab();
  });
  const [nowPlayingOpen, setNowPlayingOpen] = useState(() => !!readShellUiSession()?.nowPlayingOpen);
  const [queueSource, setQueueSource] = useState<string | null>(() => readPlaybackSession()?.queueSource ?? null);
  const [isMiniPlaying, setIsMiniPlaying] = useState(() => readPlaybackSession()?.wasPlaying ?? true);
  const [shellPlayback, setShellPlayback] = useState<ShellPlaybackState>({
    currentTime: 0,
    duration: 0,
    isPlaying: true,
  });
  const restoreSeekRef = useRef<number | null>(null);
  /** Saved session for the first song of this page; the engine cues a paused one instead of playing it. */
  const restoreRef = useRef<{ paused: boolean; at: number } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);

  // 1. Scroll Tracking Hook: drives the background colour / velocity when the page changes
  const { scrollProgress, scrollVelocity } = useScrollTracking(activeTab);

  const setActiveTab = (tab: ShellTab) => {
    setNowPlayingOpen(false);
    setSelectedPlaylist(null);
    setActiveTabState(tab);
  };

  const [favorites, setFavorites] = useState<SearchResult[]>(() => {
    try {
      const stored = localStorage.getItem('noir_favorites');
      return stored ? ensureFavoritedAt(JSON.parse(stored)) : [];
    } catch {
      return [];
    }
  });

  // A Spotify import cut short by a reload (covers, saved albums): finish quietly.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fillImportedCovers();
      void drainSpotifyAlbums();
    }, 4000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const reload = () => {
      try {
        const stored = localStorage.getItem('noir_favorites');
        if (stored) setFavorites(ensureFavoritedAt(JSON.parse(stored)));
      } catch {
        // Keep what is on screen.
      }
    };
    window.addEventListener(FAVORITES_IMPORTED_EVENT, reload);
    return () => window.removeEventListener(FAVORITES_IMPORTED_EVENT, reload);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const stored = localStorage.getItem('noir_favorites');
      const current: SearchResult[] = stored ? JSON.parse(stored) : [];
      const hydrated = ensureFavoritedAt(await hydrateLocalTracks(current));
      if (cancelled) return;
      setFavorites(hydrated);
      localStorage.setItem('noir_favorites', JSON.stringify(hydrated));
    })().catch(() => {
      // Keep the persisted favorite entries if local media storage is unavailable.
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const [selectedPlaylist, setSelectedPlaylist] = useState<Playlist | null>(null);
  const [libraryFocus, setLibraryFocus] = useState<{
    section: LibrarySection;
    playlistId: string | null;
    requestId: number;
  }>(() => {
    const ui = readShellUiSession();
    return {
      section: ui?.libraryFocusSection ?? 'favorites',
      playlistId: ui?.libraryOpenPlaylistId ?? null,
      requestId: 0,
    };
  });
  const [libraryOpenPlaylistId, setLibraryOpenPlaylistId] = useState<string | null>(
    () => readShellUiSession()?.libraryOpenPlaylistId ?? null
  );
  /** Library's own sub-page (incl. History / Your sound), set at once when App asks for one so Back sees no in-between state. */
  const [librarySection, setLibrarySection] = useState<LibrarySection>(libraryFocus.section);

  const [resolvedVideoIds, setResolvedVideoIds] = useState<Record<string, string>>(() => {
    try {
      const stored = localStorage.getItem('noir_resolved_video_ids');
      return stored ? JSON.parse(stored) : {};
    } catch {
      return {};
    }
  });

  const [queue, setQueue] = useState<SearchResult[]>(() => readPlaybackSession()?.queue ?? []);
  const [songData, setSongData] = useState<{
    id?: string;
    title: string;
    artist: string;
    artworkUrl: string;
    audioUrl: string;
    videoId?: string;
    channelId?: string;
  } | null>(() => {
    const session = readPlaybackSession();
    if (!session?.song) return null;
    restoreRef.current = { paused: !session.wasPlaying, at: session.currentTime };
    restoreSeekRef.current = session.wasPlaying && session.currentTime > 2 ? session.currentTime : null;
    return session.song;
  });
  useListeningRecorder(songData, shellPlayback);
  const songDataRef = useRef(songData);
  songDataRef.current = songData;

  const EMPTY_LYRICS_SONG: PlaybackSongData = {
    title: '',
    artist: '',
    artworkUrl: '',
    audioUrl: '',
  };
  const {
    showLyrics,
    setShowLyrics,
    lyrics,
    isLoadingLyrics,
    currentLyricIndex,
    isLyricsSynced,
    lyricsOffset,
    nudgeLyricsOffset,
    resetLyricsOffset,
  } = useLyrics(songData ?? EMPTY_LYRICS_SONG, shellPlayback.currentTime, shellPlayback.duration);

  // Look the next song's lyrics up ahead of time: the answer is then known the moment the song changes.
  useEffect(() => {
    if (!songData) return;
    const activeKey = getPlaybackSongKey(songData);
    const at = queue.findIndex((item) => getPlaybackSongKey(item) === activeKey);
    const next = queue[at + 1];
    if (next) prefetchLyrics(next.title, next.artist);
  }, [songData?.id, songData?.title, queue]);

  const [sidePanelOpen, setSidePanelOpen] = useState(() => {
    try {
      return localStorage.getItem('noir_np_side_panel') !== '0';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('noir_np_side_panel', sidePanelOpen ? '1' : '0');
    } catch {}
  }, [sidePanelOpen]);

  /**
   * D2: lyrics (stage mode) and Next up (side rail) are independent.
   * Only when the window can't hold cover + lyrics + rail do they become exclusive.
   */
  const canHoldLyricsAndQueue = () => typeof window === 'undefined' || window.innerWidth >= NP_DUAL_MIN_WIDTH;

  const toggleQueueRail = () => {
    if (!songData) return;
    if (!nowPlayingOpen) {
      setSidePanelOpen(true);
      if (!canHoldLyricsAndQueue()) setShowLyrics(false);
      setNowPlayingOpen(true);
      return;
    }
    const next = !sidePanelOpen;
    if (next && !canHoldLyricsAndQueue()) setShowLyrics(false);
    setSidePanelOpen(next);
  };

  const toggleLyrics = () => {
    if (!songData) return;
    if (showLyrics && !nowPlayingOpen && lyrics.length > 0) {
      if (!canHoldLyricsAndQueue()) setSidePanelOpen(false);
      setNowPlayingOpen(true);
      return;
    }
    const next = !showLyrics;
    if (next && lyrics.length === 0) return;
    if (next) {
      if (!canHoldLyricsAndQueue()) setSidePanelOpen(false);
      setNowPlayingOpen(true);
    }
    setShowLyrics(next);
  };

  const backToHomeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [colorsSongData, setColorsSongData] = useState<any>(null);
  const colorsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [songColors, setSongColors] = useState<{ primary: string; secondary: string; accent: string } | null>(null);
  const [colorTransitionDuration, setColorTransitionDuration] = useState<number>(1.2);
  const colorTransitionTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [loadingSongId, setLoadingSongId] = useState<string | null>(null);
  /** A tapped song whose stream is still resolving: the bar shows it at once (loading) instead of
   *  holding the previous song until the network answers. */
  const [pendingSong, setPendingSong] = useState<SearchResult | null>(null);
  const { active: lyricsActive, missingNotice: lyricsMissingNotice } = useLyricsPresentation({
    songKey: `${songData?.title ?? ''}::${songData?.artist ?? ''}::${songData?.videoId ?? ''}`,
    preferred: showLyrics,
    hasLyrics: lyrics.length > 0,
    loading: isLoadingLyrics || !!pendingSong,
    visible: nowPlayingOpen,
  });
  useEffect(() => {
    setPendingSong(null);
  }, [songData?.id]);

  const resolvedVideoIdsRef = useRef(resolvedVideoIds);
  const queueRef = useRef(queue);
  const prefetchAbortRef = useRef<AbortController | null>(null);
  const setArtistTracksRef = useRef<Dispatch<SetStateAction<SearchResult[]>> | null>(null);

  useEffect(() => {
    resolvedVideoIdsRef.current = resolvedVideoIds;
  }, [resolvedVideoIds]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  // Remember shell screen across sleep / tab discard reloads.
  useEffect(() => {
    writeShellUiSession({
      activeTab,
      nowPlayingOpen,
      libraryOpenPlaylistId,
      libraryFocusSection: libraryFocus.section === 'favorites' ? 'favorites' : 'playlists',
    });
  }, [activeTab, nowPlayingOpen, libraryOpenPlaylistId, libraryFocus.section]);

  // Remember now-playing + queue so the compact bar comes back after a reload. The position moves
  // every 250 ms, so it is written on a 2 s tick (a debounce on it never fires while a song plays);
  // the song, queue and play state are written 400 ms after they change, and again when the page hides.
  const playbackSessionRef = useRef<Parameters<typeof writePlaybackSession>[0] | null>(null);
  playbackSessionRef.current = songData
    ? { song: songData, queue, queueSource, currentTime: shellPlayback.currentTime, wasPlaying: isMiniPlaying }
    : null;
  const hasSong = !!songData;

  useEffect(() => {
    if (!hasSong) return;
    const flush = () => {
      if (playbackSessionRef.current) writePlaybackSession(playbackSessionRef.current);
    };
    const tick = window.setInterval(flush, 2000);
    window.addEventListener('pagehide', flush);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener('pagehide', flush);
    };
  }, [hasSong]);

  useEffect(() => {
    if (!songData) return;
    const timer = window.setTimeout(() => {
      if (playbackSessionRef.current) writePlaybackSession(playbackSessionRef.current);
    }, 400);
    return () => window.clearTimeout(timer);
  }, [songData, queue, queueSource, isMiniPlaying]);

  // After restore: seek once the hidden player has loaded.
  useEffect(() => {
    const seekTo = restoreSeekRef.current;
    if (seekTo == null || !songData) return;
    restoreSeekRef.current = null;
    const timer = window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('noir-seek', { detail: { time: seekTo } }));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [songData]);

  /** Keep Popular / queue thumbs in sync when playback resolves real cover art. */
  const patchTrackInLists = (trackId: string, patch: Partial<SearchResult>) => {
    if (!trackId) return;
    const apply = (item: SearchResult): SearchResult =>
      item.id === trackId ? { ...item, ...patch } : item;
    setQueue((prev) => prev.map(apply));
    setArtistTracksRef.current?.((prev) => prev.map(apply));
  };

  const syncTrackArtwork = (trackId: string, artwork: string, videoId?: string) => {
    if (!hasRealArtwork(artwork)) return;
    patchTrackInLists(trackId, {
      thumbnail: artwork,
      ...(videoId ? { videoId } : {}),
    });
  };

  // Lifted Settings States
  const [accentColor] = useState<AccentColor>(() => {
    return (localStorage.getItem('noir_accent_color') as AccentColor) || 'emerald';
  });

  const [showShortcutMap, setShowShortcutMap] = useState(false);
  const [searchPaletteOpen, setSearchPaletteOpen] = useState(false);

  useEffect(() => {
    const handleToggleShortcuts = () => setShowShortcutMap(true);
    window.addEventListener('noir-show-shortcuts', handleToggleShortcuts);
    return () => window.removeEventListener('noir-show-shortcuts', handleToggleShortcuts);
  }, []);
  const [recentlyPlayed, setRecentlyPlayed] = useState<SearchResult[]>(() => {
    try {
      const stored = localStorage.getItem('noir_recently_played');
      const list: SearchResult[] = stored ? JSON.parse(stored) : [];
      const resolvedRaw = localStorage.getItem('noir_resolved_video_ids');
      const resolved: Record<string, string> = resolvedRaw ? JSON.parse(resolvedRaw) : {};
      return dedupeRecentlyPlayed(list.map((item) => ({
        ...item,
        videoId: item.videoId || resolved[item.id] || '',
      })));
    } catch (e) {
      console.warn('Failed to load recently played tracks:', e);
      return [];
    }
  });

  useEffect(() => {
    const handleRecentlyPlayedCleared = () => setRecentlyPlayed([]);
    const handleRecentsImported = () => {
      try {
        setRecentlyPlayed(dedupeRecentlyPlayed(JSON.parse(localStorage.getItem('noir_recently_played') || '[]')));
      } catch {
        // Keep what is on screen.
      }
    };
    window.addEventListener('noir-recently-played-cleared', handleRecentlyPlayedCleared);
    window.addEventListener(RECENTS_IMPORTED_EVENT, handleRecentsImported);
    return () => {
      window.removeEventListener('noir-recently-played-cleared', handleRecentlyPlayedCleared);
      window.removeEventListener(RECENTS_IMPORTED_EVENT, handleRecentsImported);
    };
  }, []);

  useEffect(() => {
    setRecentlyPlayed((current) => {
      const cleaned = dedupeRecentlyPlayed(current);
      localStorage.setItem('noir_recently_played', JSON.stringify(cleaned));
      return cleaned;
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const stored = localStorage.getItem('noir_recently_played');
      const current: SearchResult[] = stored ? JSON.parse(stored) : [];
      const hydrated = await hydrateLocalTracks(current);
      if (cancelled) return;
      const cleaned = dedupeRecentlyPlayed(hydrated);
      setRecentlyPlayed(cleaned);
      localStorage.setItem('noir_recently_played', JSON.stringify(cleaned));
    })().catch(() => {
      // Keep the in-memory history if local media storage is unavailable.
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const hasSelectedArtistOnce = useRef(false);
  const latestSelectedSongIdRef = useRef<string | null>(null);

  useEffect(() => {
    void waitForYouTubeApi();
  }, []);

  // 2. Background Colors Hook
  const bgColors = useBackgroundColors(songColors, appState, colorsSongData, scrollProgress);

  // Global mouse position tracking for visual grid effects
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      containerRef.current.style.setProperty('--mouse-x', `${x}px`);
      containerRef.current.style.setProperty('--mouse-y', `${y}px`);
    };

    const container = containerRef.current;
    if (container) {
      container.addEventListener('mousemove', handleMouseMove);
    }
    return () => {
      if (container) {
        container.removeEventListener('mousemove', handleMouseMove);
      }
    };
  }, []);

  const handleToggleFavorite = (song: SearchResult) => {
    if (!isTrackFavorite(favorites, song)) favoriteBurst();
    setFavorites((prev) => {
      const exists = prev.some(
        (item) =>
          item.id === song.id ||
          (!!song.videoId && (item.videoId === song.videoId || item.id === song.videoId))
      );
      let updated;
      if (exists) {
        updated = prev.filter(
          (item) =>
            item.id !== song.id &&
            !(song.videoId && (item.videoId === song.videoId || item.id === song.videoId))
        );
        noirToast({ text: strings.songMenu.removedFromFavorites, cover: song.thumbnail });
      } else {
        // Newest favorites sit at the top of Library.
        updated = [{ ...song, favoritedAt: Date.now() }, ...prev];
        noirToast({ text: strings.songMenu.addedToFavorites, cover: song.thumbnail });
      }
      localStorage.setItem('noir_favorites', JSON.stringify(updated));
      return updated;
    });
  };

  const saveRecentlyPlayed = (song: SearchResult) => {
    try {
      const stored = localStorage.getItem('noir_recently_played');
      let list: SearchResult[] = stored ? JSON.parse(stored) : [];
      list = dedupeRecentlyPlayed([song, ...list]);
      localStorage.setItem('noir_recently_played', JSON.stringify(list));
      setRecentlyPlayed(list);
    } catch (e) {
      console.warn('Failed to save recently played track:', e);
    }
  };

  const handleDropSongToPlaylist = (playlistId: string, track: SearchResult) => {
    const playlist = readPlaylists().find((item) => item.id === playlistId);
    if (!playlist || !addTrackToPlaylist(playlistId, track)) return;
    noirToast({
      text: strings.playlist.addedTo(playlist.name),
      cover: track.thumbnail,
    });
  };

  const handleFileSelectRef = useRef<(e: React.ChangeEvent<HTMLInputElement>) => void>(() => {});

  const persistResolvedVideoId = (trackId: string, videoId: string, thumbnail?: string) => {
    setResolvedVideoIds((prev) => {
      const next = { ...prev, [trackId]: videoId };
      localStorage.setItem('noir_resolved_video_ids', JSON.stringify(next));
      return next;
    });
    patchTrackInLists(trackId, {
      videoId,
      ...(hasRealArtwork(thumbnail) ? { thumbnail: thumbnail! } : {}),
    });
  };

  /** Point a song at another stream everywhere it is stored. An empty id clears it (re-resolved on next play). */
  const applyVideoIdEverywhere = (track: SearchResult, oldVideoId: string, videoId: string) => {
    const matches = (item: SearchResult) =>
      item.id === track.id || (!!oldVideoId && item.videoId === oldVideoId);
    const patch = (item: SearchResult): SearchResult => (matches(item) ? { ...item, videoId } : item);

    setResolvedVideoIds((prev) => {
      const next = { ...prev };
      if (videoId) next[track.id] = videoId;
      else delete next[track.id];
      localStorage.setItem('noir_resolved_video_ids', JSON.stringify(next));
      return next;
    });
    setQueue((prev) => prev.map(patch));
    setArtistTracksRef.current?.((prev) => prev.map(patch));
    setFavorites((prev) => {
      const next = prev.map(patch);
      localStorage.setItem('noir_favorites', JSON.stringify(next));
      return next;
    });
    setRecentlyPlayed((prev) => {
      const next = prev.map(patch);
      localStorage.setItem('noir_recently_played', JSON.stringify(next));
      return next;
    });
    patchPlaylistTrackVideoId(track.id, oldVideoId, videoId);
  };

  /** "Wrong version?": find another upload, remember the rejected one, switch playback if it is the current song. */
  const handleWrongVersion = async (track: SearchResult) => {
    const oldVideoId = track.videoId || resolvedVideoIdsRef.current[track.id] || '';
    let rejected: Record<string, string[]> = {};
    try {
      rejected = JSON.parse(localStorage.getItem('noir_rejected_video_ids') || '{}');
    } catch {
      /* start empty */
    }
    const exclude = new Set([...(rejected[track.id] ?? []), ...(oldVideoId ? [oldVideoId] : [])]);

    let resolved: Awaited<ReturnType<typeof resolveYouTubeForChartTrack>> = null;
    try {
      resolved = await resolveYouTubeForChartTrack({ ...track, videoId: '' }, exclude);
    } catch {
      /* treated as not found */
    }
    if (!resolved?.videoId) {
      noirToast({ text: strings.songMenu.noOtherVersion, cover: track.thumbnail });
      return;
    }

    rejected[track.id] = [...exclude];
    localStorage.setItem('noir_rejected_video_ids', JSON.stringify(rejected));

    const isCurrent = songDataRef.current?.id === track.id;
    applyVideoIdEverywhere(track, oldVideoId, resolved.videoId);
    if (isCurrent) void handleSelectSong({ ...track, videoId: resolved.videoId });

    const newVideoId = resolved.videoId;
    noirToast({
      text: strings.songMenu.versionSwitched,
      cover: track.thumbnail,
      action: {
        label: strings.songMenu.undo,
        onClick: () => {
          applyVideoIdEverywhere(track, newVideoId, oldVideoId);
          const current = songDataRef.current?.id === track.id;
          if (current && oldVideoId) void handleSelectSong({ ...track, videoId: oldVideoId });
        },
      },
    });
  };

  const startQueuePrefetch = (tracks: SearchResult[], skipTrackId?: string) => {
    prefetchAbortRef.current?.abort();
    const controller = new AbortController();
    prefetchAbortRef.current = controller;

    void prefetchChartTracks(
      tracks,
      (id) => resolvedVideoIdsRef.current[id],
      ({ trackId, videoId, thumbnail }) => {
        if (controller.signal.aborted) return;
        persistResolvedVideoId(trackId, videoId, thumbnail);
      },
      {
        concurrency: 2,
        signal: controller.signal,
        skipTrackIds: skipTrackId ? new Set([skipTrackId]) : undefined,
      }
    );
  };

  const ensureTrackInQueue = (track: SearchResult) => {
    setQueue((prev) => {
      const key = getPlaybackSongKey(track);
      const existingIndex = prev.findIndex(
        (item) => item.id === track.id || (key !== null && getPlaybackSongKey(item) === key)
      );
      if (existingIndex >= 0) {
        const existing = prev[existingIndex];
        if (track.videoId && track.videoId !== existing.videoId) {
          const next = [...prev];
          next[existingIndex] = { ...existing, ...track, videoId: track.videoId };
          return next;
        }
        return prev;
      }
      return [...prev, track];
    });
  };

  /**
   * Direct play (search, artist row, …): if the track isn't already in the queue,
   * start a fresh listening context — don't leave a stale radio/playlist "Playing from"
   * with an empty Next up because the song was only appended at the end.
   * Tracks already in the queue just become current; source stays.
   */
  const playTrackInContext = (track: SearchResult) => {
    const key = getPlaybackSongKey(track);
    const existingIndex = queueRef.current.findIndex(
      (item) => item.id === track.id || (key !== null && getPlaybackSongKey(item) === key)
    );
    if (existingIndex >= 0) {
      ensureTrackInQueue(track);
      return;
    }
    setQueueSource(null);
    queueRef.current = [track];
    setQueue([track]);
  };

  /** Tapping a song shows it in the bar at once (loading) while its stream is found; whatever
   *  path the selection takes, the pending state is cleared when it settles. */
  const handleSelectSong = async (result: SearchResult, isCrossfade?: boolean) => {
    const isLocal = !!(result.audioUrl?.startsWith('blob:') || result.id?.startsWith('local_'));
    const showPending = !isCrossfade && !!songData && !isLocal && result.id !== songData.id;
    // Picking a song means "play": show it as playing straight away, not after the engine catches up.
    if (!isCrossfade) setIsMiniPlaying(true);
    if (showPending) setPendingSong(result);
    try {
      await selectSong(result, isCrossfade);
    } finally {
      if (showPending) setPendingSong((current) => (current?.id === result.id ? null : current));
    }
  };

  const selectSong = async (result: SearchResult, isCrossfade?: boolean) => {
    const startingAppState = appState;
    const hadActiveSong = !!songData;
    latestSelectedSongIdRef.current = result.id;
    const isLocal = !!(result.audioUrl?.startsWith('blob:') || result.id?.startsWith('local_'));
    const latestId = latestSelectedSongIdRef.current;
    const queuedMatch = queueRef.current.find((item) => item.id === result.id);
    let finalVideoId = isLocal
      ? ''
      : (result.videoId || resolvedVideoIdsRef.current[result.id] || queuedMatch?.videoId || '');
    let finalArtwork = hasRealArtwork(result.thumbnail) ? result.thumbnail : '';
    if (!finalArtwork) {
      finalArtwork = youtubeThumb(finalVideoId, 'hq') || '';
    }
    if (!finalArtwork && !isLocal) {
      try {
        const fetched = await getTrackImage(result.title, result.artist);
        if (fetched) finalArtwork = fetched;
      } catch {
        /* optional */
      }
    }
    if (hasRealArtwork(finalArtwork)) {
      syncTrackArtwork(result.id, finalArtwork, finalVideoId || undefined);
    }
    let neededResolve = !isLocal && !finalVideoId;
    const needsAudioSwap =
      !isLocal && !!finalVideoId && !result.exact && isLikelyMusicVideoStream(result);

    // Crossfade path: metadata/colors only — playback stays on dual-engine crossfader
    if (isCrossfade && (startingAppState === 'ready' || startingAppState === 'landing')) {
      if (!isLocal && !finalVideoId) {
        console.warn('Crossfade skipped: missing videoId for', result.title);
        return;
      }

      const saved = localStorage.getItem('noir_crossfade_duration');
      const crossfadeWindow = saved !== null ? parseFloat(saved) : 3.0;
      setColorTransitionDuration(crossfadeWindow);
      if (colorTransitionTimeoutRef.current) {
        clearTimeout(colorTransitionTimeoutRef.current);
      }
      colorTransitionTimeoutRef.current = setTimeout(() => {
        setColorTransitionDuration(1.2);
      }, crossfadeWindow * 1000);

      const fallbacks = getDynamicFallbackColors(result.title, result.artist);

      setSongData({
        id: result.id,
        title: result.title,
        artist: displayArtistName(result.artist),
        artworkUrl: finalArtwork,
        audioUrl: isLocal ? (result.audioUrl || '') : `https://www.youtube.com/watch?v=${finalVideoId}`,
        videoId: finalVideoId,
        channelId: result.channelId,
      });

      const img = new Image();
      img.crossOrigin = 'anonymous';
      if (
        finalArtwork &&
        (finalArtwork.includes('ytimg.com') ||
          finalArtwork.includes('youtube.com') ||
          finalArtwork.startsWith('http'))
      ) {
        img.src = `https://images.weserv.nl/?url=${encodeURIComponent(finalArtwork)}`;
      } else {
        img.src = finalArtwork;
      }
      img.onload = () => {
        if (latestSelectedSongIdRef.current !== latestId) return;
        const extracted = extractColorsFromImage(img, result.title, result.artist);
        setSongColors(extracted);
      };
      img.onerror = () => {
        if (latestSelectedSongIdRef.current !== latestId) return;
        setSongColors(fallbacks);
      };
      return;
    }

    if (!isLocal) {
      await waitForYouTubeApi();
    }

    if (!isLocal && (neededResolve || needsAudioSwap)) {
      setLoadingSongId(result.id);
      if (!hadActiveSong) {
        setAppState('processing');
      }
      try {
        const resolved = await resolveYouTubeForChartTrack(
          needsAudioSwap ? { ...result, videoId: '' } : result
        );
        if (latestSelectedSongIdRef.current !== latestId) return;
        if (resolved?.videoId) {
          finalVideoId = resolved.videoId;
          finalArtwork = hasRealArtwork(resolved.thumbnail)
            ? resolved.thumbnail
            : youtubeThumb(resolved.videoId, 'hq') || finalArtwork;
          persistResolvedVideoId(result.id, finalVideoId, finalArtwork || resolved.thumbnail);
          if (hasRealArtwork(finalArtwork)) {
            syncTrackArtwork(result.id, finalArtwork, finalVideoId);
          }
          startQueuePrefetch(queueRef.current, result.id);
        } else if (!needsAudioSwap) {
          noirToast({
            text: strings.toast.couldNotPlay,
            description: strings.toast.noStreamForTrack(result.title),
          });
          setLoadingSongId(null);
          setAppState('landing');
          return;
        }
        // Looking for an audio-only version found nothing: the video we already have plays.
      } catch (e) {
        console.error('Failed to dynamically resolve YouTube video ID:', e);
        if (!needsAudioSwap) {
          noirToast({
            text: strings.toast.playbackError,
            description: strings.toast.streamUnavailable,
          });
          setLoadingSongId(null);
          setAppState('landing');
          return;
        }
      }
    }

    const queueTrack: SearchResult = {
      ...result,
      videoId: finalVideoId,
      thumbnail: finalArtwork,
    };

    saveRecentlyPlayed(queueTrack);
    playTrackInContext(queueTrack);

    if (isCrossfade) {
      const saved = localStorage.getItem('noir_crossfade_duration');
      const crossfadeWindow = saved !== null ? parseFloat(saved) : 3.0;
      setColorTransitionDuration(crossfadeWindow);

      if (colorTransitionTimeoutRef.current) {
        clearTimeout(colorTransitionTimeoutRef.current);
      }
      colorTransitionTimeoutRef.current = setTimeout(() => {
        setColorTransitionDuration(1.2);
      }, crossfadeWindow * 1000);
    } else {
      setColorTransitionDuration(1.2);
      if (colorTransitionTimeoutRef.current) {
        clearTimeout(colorTransitionTimeoutRef.current);
      }
    }

    if (hadActiveSong) {
      setSongData({
        id: result.id,
        title: result.title,
        artist: displayArtistName(result.artist),
        artworkUrl: finalArtwork,
        audioUrl: isLocal ? (result.audioUrl || '') : `https://www.youtube.com/watch?v=${finalVideoId}`,
        videoId: finalVideoId,
        channelId: result.channelId
      });
      setAppState('landing');
      setLoadingSongId(null);

      const img = new Image();
      img.crossOrigin = 'anonymous';
      if (finalArtwork && (finalArtwork.includes('ytimg.com') || finalArtwork.includes('youtube.com') || finalArtwork.startsWith('http'))) {
        img.src = `https://images.weserv.nl/?url=${encodeURIComponent(finalArtwork)}`;
      } else {
        img.src = finalArtwork;
      }
      img.onload = () => {
        if (latestSelectedSongIdRef.current !== latestId) return;
        const extracted = extractColorsFromImage(img, result.title, result.artist);
        setSongColors(extracted);
      };
      img.onerror = () => {
        if (latestSelectedSongIdRef.current !== latestId) return;
        setSongColors(getDynamicFallbackColors(result.title, result.artist));
      };

      return;
    }

    // First song: start playback immediately — never gate the player mount on artwork/color fetch
    // (that delay spent the user-gesture window and left YT autoplay stuck at 0:00).
    setSongData({
      id: result.id,
      title: result.title,
      artist: displayArtistName(result.artist),
      artworkUrl: finalArtwork,
      audioUrl: isLocal ? (result.audioUrl || '') : `https://www.youtube.com/watch?v=${finalVideoId}`,
      videoId: finalVideoId,
      channelId: result.channelId,
    });
    setAppState('landing');
    setLoadingSongId(null);

    const fallbacks = getDynamicFallbackColors(result.title, result.artist);
    setSongColors(fallbacks);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    if (finalArtwork && (finalArtwork.includes('ytimg.com') || finalArtwork.includes('youtube.com') || finalArtwork.startsWith('http'))) {
      img.src = `https://images.weserv.nl/?url=${encodeURIComponent(finalArtwork)}`;
    } else if (finalArtwork) {
      img.src = finalArtwork;
    }
    img.onload = () => {
      if (latestSelectedSongIdRef.current !== latestId) return;
      setSongColors(extractColorsFromImage(img, result.title, result.artist));
    };
  };

  const playLocalFile = async (file: File) => {
    const meta = await parseLocalMetadata(file);
    const localId = 'local_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
    const audioUrl = URL.createObjectURL(file);
    const fileResult: SearchResult = {
      id: localId,
      title: meta.title,
      artist: meta.artist,
      thumbnail: meta.artworkUrl,
      audioUrl,
      videoId: '',
    };
    await Promise.allSettled([
      saveLocalTrack(localId, file),
      saveLocalTrack(audioUrl, file),
    ]);
    await handleSelectSong(fileResult);
  };

  handleFileSelectRef.current = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    await playLocalFile(file);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    void handleFileSelectRef.current(e);
  };

  const handleAddToQueue = (result: SearchResult, options?: { silent?: boolean }) => {
    const key = getPlaybackSongKey(result);
    const activeKey = songData ? getPlaybackSongKey(songData) : null;
    const activeIndex = activeKey
      ? queue.findIndex((item) => getPlaybackSongKey(item) === activeKey)
      : -1;
    const pendingStart = activeIndex >= 0 ? activeIndex : 0;
    const exists = queue.some(
      (item, index) =>
        index >= pendingStart &&
        (item.id === result.id || (key !== null && getPlaybackSongKey(item) === key))
    );
    if (exists) {
      if (!options?.silent) {
        noirToast({ text: strings.songMenu.alreadyInQueue, description: result.title });
      }
      return;
    }

    setQueue((prev) => {
      // Only what's still ahead counts as "already queued". A copy that already played (before the
      // current song) is moved to the end instead, otherwise adding it silently did nothing.
      const active = activeKey ? prev.findIndex((item) => getPlaybackSongKey(item) === activeKey) : -1;
      const start = active >= 0 ? active : 0;
      const matches = (item: SearchResult) =>
        item.id === result.id || (key !== null && getPlaybackSongKey(item) === key);
      if (prev.some((item, index) => index >= start && matches(item))) return prev;
      return [...prev.filter((item, index) => !(index < start && matches(item))), result];
    });
    if (!options?.silent) {
      flyToQueue();
      noirToast({
        text: strings.songMenu.addedToQueue,
        cover: result.thumbnail,
        action: {
          label: strings.songMenu.undo,
          onClick: () => setQueue((prev) => prev.filter((item) => item.id !== result.id)),
        },
      });
    }
  };

  const handlePlayPlaylist = async (
    tracks: SearchResult[],
    label?: string,
    startIndex = 0
  ) => {
    if (tracks.length === 0) return;

    const index = Math.max(0, Math.min(startIndex, tracks.length - 1));
    setQueueSource(label?.trim() || null);
    queueRef.current = tracks;
    setQueue(tracks);
    startQueuePrefetch(tracks, tracks[index].id);
    await handleSelectSong(tracks[index]);

    const upNext = tracks.length - index - 1;
    if (label && upNext > 0) {
      showMiniHUD(`Playing ${label} · ${upNext} up next`, 'success');
    } else if (label) {
      showMiniHUD(`Playing ${label}`, 'success');
    } else if (upNext > 0) {
      showMiniHUD(`${upNext} up next`, 'success');
    } else {
      showMiniHUD('Playing', 'success');
    }
  };

  const songDataAsSearchResult = (): SearchResult | null => {
    if (!songData) return null;
    return {
      id: songData.id || songData.videoId || songData.audioUrl || `${songData.title}-${songData.artist}`,
      title: songData.title,
      artist: songData.artist,
      thumbnail: songData.artworkUrl,
      videoId: songData.videoId || '',
      audioUrl: songData.audioUrl,
      channelId: songData.channelId,
    };
  };

  const handleStartRadio = async (seed: SearchResult) => {
    noirToast({ text: strings.radio.starting, cover: seed.thumbnail });
    try {
      const exclude = queue
        .map((item) => getPlaybackSongKey(item) || `${item.artist}::${item.title}`)
        .filter(Boolean) as string[];
      const radioTracks = await buildRadioTracks(seed, { limit: 24, excludeKeys: exclude });
      if (radioTracks.length === 0) {
        noirToast({ text: strings.radio.empty });
        return;
      }
      const station = [seed, ...radioTracks.filter((track) => track.id !== seed.id)];
      await handlePlayPlaylist(station, radioStationLabel(seed.artist));
      noirToast({
        text: strings.radio.started(seed.artist),
        cover: seed.thumbnail,
      });
    } catch (error) {
      console.warn('[radio] Start radio failed', error);
      noirToast({ text: strings.radio.failed });
    }
  };

  const handleStartRadioFromPlayer = () => {
    const seed = songDataAsSearchResult();
    if (seed) void handleStartRadio(seed);
  };

  const handleQueueEndKeepPlaying = () => {
    const seed = songDataAsSearchResult();
    const activeKey = songData ? getPlaybackSongKey(songData) : null;
    const pool = (favorites.length > 0 ? favorites : recentlyPlayed).filter(
      (track) => getPlaybackSongKey(track) !== activeKey
    );
    const appendFavorites = () => {
      if (pool.length === 0) return;
      const picks = [...pool];
      for (let i = picks.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [picks[i], picks[j]] = [picks[j], picks[i]];
      }
      const batch = picks.slice(0, 10);
      batch.forEach((track) => handleAddToQueue(track, { silent: true }));
      noirToast({
        text: strings.nextUp.addedMany(batch.length),
        cover: batch[0]?.thumbnail,
      });
    };

    if (!seed) {
      appendFavorites();
      return;
    }

    void (async () => {
      try {
        const exclude = queue
          .map((item) => getPlaybackSongKey(item) || `${item.artist}::${item.title}`)
          .filter(Boolean) as string[];
        const radioTracks = await buildAutoplayTracks(seed, exclude);
        if (radioTracks.length === 0) {
          appendFavorites();
          if (pool.length === 0) noirToast({ text: strings.radio.empty });
          return;
        }
        radioTracks.forEach((track) => handleAddToQueue(track, { silent: true }));
        noirToast({
          text: strings.nextUp.addedMany(radioTracks.length),
          cover: radioTracks[0]?.thumbnail || seed.thumbnail,
        });
      } catch (error) {
        console.warn('[radio] Queue-end keep playing failed', error);
        appendFavorites();
        if (pool.length === 0) noirToast({ text: strings.radio.failed });
      }
    })();
  };

  const queueEndUpNextCount = (() => {
    const activeKey = songData ? getPlaybackSongKey(songData) : null;
    if (!activeKey) return queue.length;
    const idx = queue.findIndex((item) => getPlaybackSongKey(item) === activeKey);
    if (idx < 0) return queue.length;
    return Math.max(0, queue.length - idx - 1);
  })();

  const queueEndTrackKey =
    (songData && getPlaybackSongKey(songData)) ||
    (songData ? `${songData.title}::${songData.artist}` : '');

  const queueEndPrompt = useQueueEndPrompt({
    trackKey: queueEndTrackKey,
    currentTime: shellPlayback.currentTime,
    duration: shellPlayback.duration,
    isPlaying: isMiniPlaying,
    upNextCount: queueEndUpNextCount,
    canKeepPlaying:
      !!songData && (favorites.length > 0 || recentlyPlayed.length > 0 || !!songData.artist),
    onKeepPlaying: handleQueueEndKeepPlaying,
  });

  // 3. Search and Artist Profiles Logic Hook
  const searchLogic = useSearchLogic({
    setAppState,
    setSongData,
    setColorsSongData,
    setQueue,
    saveRecentlyPlayed,
    handleSelectSong,
    handleAddToQueue,
    appState,
    songData
  });
  setArtistTracksRef.current = searchLogic.setArtistTracks;

  // Share select state back with hoisting reference
  const verifiedArtist = searchLogic.verifiedArtist;
  const selectedArtist = searchLogic.selectedArtist;
  const artistTracks = searchLogic.artistTracks;
  const isLoadingArtist = searchLogic.isLoadingArtist;
  const isResolvingArtist = searchLogic.isResolvingArtist;
  const focusedResultIndex = searchLogic.focusedResultIndex;
  const setFocusedResultIndex = searchLogic.setFocusedResultIndex;

  const handleNewPlaylist = () => {
    const playlist = createPlaylist();
    setLibraryFocus((prev) => ({
      section: 'playlists',
      playlistId: playlist.id,
      requestId: prev.requestId + 1,
    }));
    setActiveTab('myhub');
  };

  useEffect(() => {
    const open = () => setSearchPaletteOpen(true);
    window.addEventListener('noir-open-search-palette', open);
    return () => window.removeEventListener('noir-open-search-palette', open);
  }, []);

  // Tab changes dismiss detail overlays (playlist/chart/artist)
  useEffect(() => {
    searchLogic.setSelectedArtist(null);
    searchLogic.setArtistCandidates?.(null);
  }, [activeTab, searchLogic.setSelectedArtist, searchLogic.setArtistCandidates]);

  const [nowPlayingHandoff, setNowPlayingHandoff] = useState(false);
  const startNowPlayingHandoff = () => {
    markDetailHandoff();
    setNowPlayingHandoff(true);
    window.setTimeout(() => setNowPlayingHandoff(false), 900);
  };

  /** Open artist profile: close Now Playing / palette so the overlay is visible. */
  const openArtistProfile = (artist: Parameters<typeof searchLogic.handleViewArtistProfile>[0]) => {
    if (nowPlayingOpen) startNowPlayingHandoff();
    setNowPlayingOpen(false);
    setSearchPaletteOpen(false);
    void searchLogic.handleViewArtistProfile(artist);
  };
  const openArtistByName = (
    name: string,
    channelId?: string,
    thumbnail?: string,
    songTitle?: string
  ) => {
    if (nowPlayingOpen) startNowPlayingHandoff();
    setNowPlayingOpen(false);
    setSearchPaletteOpen(false);
    void searchLogic.handleViewArtistByName(name, channelId, thumbnail, songTitle);
  };
  const openArtistFromPlayer = () => {
    if (!songData?.artist) return;
    openArtistByName(songData.artist, songData.channelId, undefined, songData.title);
  };

  // Track search interactions to trigger guide variations
  if (selectedArtist) {
    hasSelectedArtistOnce.current = true;
  }

  // 4. Keyboard Navigation Hook
  useKeyboardShortcuts({
    appState,
    nowPlayingOpen,
    setNowPlayingOpen,
    hasActiveSong: !!songData,
    searchQuery: searchLogic.searchQuery,
    lastSearchedQuery: searchLogic.lastSearchedQuery,
    isSearching: searchLogic.isSearching,
    searchResults: searchLogic.searchResults,
    selectedArtist,
    artistTracks,
    verifiedArtist,
    loadingSongId,
    focusedResultIndex,
    setFocusedResultIndex: searchLogic.setFocusedResultIndex,
    setSearchQuery: searchLogic.setSearchQuery,
    setSelectedArtist: searchLogic.setSelectedArtist,
    setArtistTracks: searchLogic.setArtistTracks,
    handleSelectSong,
    handleViewArtistProfile: openArtistProfile,
    showShortcutMap,
    setShowShortcutMap,
    activeTab,
    setActiveTab,
    selectedPlaylist,
    setSelectedPlaylist,
    onOpenSearchPalette: () => setSearchPaletteOpen(true),
    onNewPlaylist: handleNewPlaylist,
    onToggleLyrics: toggleLyrics,
    onToggleQueue: toggleQueueRail,
  });

  useEffect(() => {
    const handleScrollToHub = (e: Event) => {
      const customEvent = e as CustomEvent;
      const targetTab = customEvent.detail?.tab;
      if (targetTab) {
        sessionStorage.setItem('noir_hub_active_tab', targetTab);
      }
      setAppState('landing');
      searchLogic.setSelectedArtist(null);
      setSelectedPlaylist(null);
      setActiveTab('myhub');
    };
    window.addEventListener('noir-scroll-to-hub', handleScrollToHub);
    return () => window.removeEventListener('noir-scroll-to-hub', handleScrollToHub);
  }, [searchLogic]);

  useEffect(() => {
    const handleScrollToDiscover = () => {
      setAppState('landing');
      searchLogic.setSelectedArtist(null);
      setSelectedPlaylist(null);
      setActiveTab('discover');
    };
    window.addEventListener('noir-scroll-to-discover', handleScrollToDiscover);
    return () => window.removeEventListener('noir-scroll-to-discover', handleScrollToDiscover);
  }, [searchLogic]);

  /** Sidebar navigation always lands on the page, never stays under an open artist/mix. */
  const closeDetailOverlays = () => {
    searchLogic.setSelectedArtist(null);
    searchLogic.setArtistCandidates?.(null);
    setSelectedPlaylist(null);
  };

  const openLibraryFavorites = () => {
    closeDetailOverlays();
    setLibrarySection('favorites');
    setLibraryOpenPlaylistId(null);
    setLibraryFocus((prev) => ({
      section: 'favorites',
      playlistId: null,
      requestId: prev.requestId + 1,
    }));
    setActiveTab('myhub');
  };

  /** Keeps the sidebar in step when Favorites is opened/left from inside Library. requestId untouched → no refocus loop. */
  const syncLibrarySection = useCallback((section: LibrarySection) => {
    setLibrarySection(section);
    const next = section === 'favorites' ? 'favorites' : 'playlists';
    setLibraryFocus((prev) => (prev.section === next ? prev : { ...prev, section: next }));
  }, []);

  useNavigationHistory<NavSnapshot>(
    {
      tab: activeTab,
      nowPlaying: nowPlayingOpen,
      artist: selectedArtist,
      playlist: selectedPlaylist,
      librarySection,
      libraryPlaylistId: libraryOpenPlaylistId,
    },
    navKey({
      tab: activeTab,
      nowPlaying: nowPlayingOpen,
      artist: selectedArtist,
      playlist: selectedPlaylist,
      librarySection,
      libraryPlaylistId: libraryOpenPlaylistId,
    }),
    (snap) => {
      setSearchPaletteOpen(false);
      setNowPlayingOpen(snap.nowPlaying && !!songData);
      setActiveTabState(snap.tab);
      setSelectedPlaylist(snap.playlist);
      if (snap.artist) {
        if (searchLogic.selectedArtist?.name !== snap.artist.name) void searchLogic.handleViewArtistProfile(snap.artist);
      } else {
        searchLogic.setSelectedArtist(null);
        searchLogic.setArtistCandidates?.(null);
      }
      if (snap.tab === 'myhub') {
        setLibrarySection(snap.librarySection);
        setLibraryOpenPlaylistId(snap.libraryPlaylistId);
        setLibraryFocus((prev) => ({
          section: snap.librarySection,
          playlistId: snap.libraryPlaylistId,
          requestId: prev.requestId + 1,
        }));
      }
    },
    isArtistRename
  );

  const openLibraryPlaylist = (playlistId: string) => {
    closeDetailOverlays();
    setLibrarySection('playlists');
    setLibraryOpenPlaylistId(playlistId);
    setLibraryFocus((prev) => ({
      section: 'playlists',
      playlistId,
      requestId: prev.requestId + 1,
    }));
    setActiveTab('myhub');
  };

  const canOpenQueueSource = (() => {
    if (!queueSource) return false;
    if (queueSource === strings.home.favorites || queueSource === 'Favorites') return true;
    if (queueSource === strings.artist.popular && !!songData?.artist) return true;
    if (/^Radio · .+/.test(queueSource)) return true;
    return readPlaylists().some((item) => item.name === queueSource);
  })();

  const openQueueSource = () => {
    if (!queueSource) return;

    if (queueSource === strings.home.favorites || queueSource === 'Favorites') {
      setNowPlayingOpen(false);
      openLibraryFavorites();
      return;
    }

    if (queueSource === strings.artist.popular && songData?.artist) {
      openArtistByName(songData.artist, songData.channelId, undefined, songData.title);
      return;
    }

    const radioMatch = /^Radio · (.+)$/.exec(queueSource);
    if (radioMatch?.[1]) {
      openArtistByName(radioMatch[1]);
      return;
    }

    const playlist = readPlaylists().find((item) => item.name === queueSource);
    if (playlist) {
      setNowPlayingOpen(false);
      openLibraryPlaylist(playlist.id);
    }
  };

  // The browser tab and OS media surfaces know what's playing.
  useEffect(() => {
    document.title = songData && isMiniPlaying ? `${songData.title} · ${songData.artist}` : 'NOIR';
  }, [songData?.title, songData?.artist, isMiniPlaying]);
  useEffect(() => {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    const { duration, currentTime } = shellPlayback;
    if (!songData || !(duration > 0) || currentTime > duration) return;
    try {
      navigator.mediaSession.setPositionState({ duration, position: Math.max(0, currentTime), playbackRate: 1 });
    } catch {
      /* some browsers reject during track switches */
    }
  }, [songData, shellPlayback.duration, Math.floor(shellPlayback.currentTime)]);

  const [stationBuild, setStationBuild] = useState<{ artists: string[]; cueing: boolean; warm: boolean; startedAt: number } | null>(
    null
  );
  useEffect(() => {
    const onWarm = () => setStationBuild((prev) => (prev ? { ...prev, warm: true } : prev));
    window.addEventListener('noir-cold-start-warm', onWarm);
    const onFailed = () => setStationBuild(null);
    window.addEventListener('noir-cold-start-failed', onFailed);
    return () => {
      window.removeEventListener('noir-cold-start-warm', onWarm);
      window.removeEventListener('noir-cold-start-failed', onFailed);
    };
  }, []);
  // Lift the takeover once the first track plays and the warm-up is done (or capped), never sooner than a minimum.
  useEffect(() => {
    if (!stationBuild) return;
    const MIN_MS = 2600;
    const MAX_MS = 25000;
    const elapsed = Date.now() - stationBuild.startedAt;
    const ready = stationBuild.cueing && stationBuild.warm && !!songData && !loadingSongId && appState !== 'processing';
    const id = setTimeout(() => setStationBuild(null), ready ? Math.max(0, MIN_MS - elapsed) : Math.max(0, MAX_MS - elapsed));
    return () => clearTimeout(id);
  }, [stationBuild, songData, loadingSongId, appState]);

  // Cold start: play a station from the picked artists right away (Home fills in behind it).
  const playColdStartPicks = async (artists: string[]) => {
    // One takeover owns the whole wait, so Home settling behind it never shows.
    setStationBuild({ artists, cueing: false, warm: false, startedAt: Date.now() });
    try {
      const station = await buildPicksStation(artists);
      if (station.length === 0) {
        setStationBuild(null);
        noirToast({ text: strings.radio.empty });
        return;
      }
      setStationBuild((prev) => (prev ? { ...prev, cueing: true } : prev));
      await handlePlayPlaylist(station, strings.home.coldStartStation);
    } catch (error) {
      console.warn('[cold-start] station failed', error);
      setStationBuild(null);
      noirToast({ text: strings.radio.failed });
    }
  };
  const playColdStartPicksRef = useRef(playColdStartPicks);
  playColdStartPicksRef.current = playColdStartPicks;
  useEffect(() => {
    const onPlayPicks = (e: Event) => {
      const artists = (e as CustomEvent<{ artists?: string[] }>).detail?.artists ?? [];
      if (artists.length > 0) void playColdStartPicksRef.current(artists);
    };
    window.addEventListener('noir-cold-start-play', onPlayPicks);
    return () => window.removeEventListener('noir-cold-start-play', onPlayPicks);
  }, []);

  // Home shelves open Library destinations without prop-drilling through LandingPage.
  useEffect(() => {
    const onOpenFavorites = () => {
      setLibraryFocus((prev) => ({ section: 'favorites', playlistId: null, requestId: prev.requestId + 1 }));
      setActiveTab('myhub');
    };
    const onOpenPlaylist = (e: Event) => {
      const playlistId = (e as CustomEvent<{ id?: string }>).detail?.id;
      if (!playlistId) return;
      setLibraryFocus((prev) => ({ section: 'playlists', playlistId, requestId: prev.requestId + 1 }));
      setActiveTab('myhub');
    };
    window.addEventListener('noir-open-favorites', onOpenFavorites);
    const onOpenSettings = () => setActiveTab('settings');
    window.addEventListener('noir-open-settings', onOpenSettings);
    window.addEventListener('noir-open-playlist', onOpenPlaylist);
    return () => {
      window.removeEventListener('noir-open-favorites', onOpenFavorites);
      window.removeEventListener('noir-open-settings', onOpenSettings);
      window.removeEventListener('noir-open-playlist', onOpenPlaylist);
    };
  }, []);

  // Cleanup color transition timeout on unmount
  useEffect(() => {
    return () => {
      if (colorTransitionTimeoutRef.current) {
        clearTimeout(colorTransitionTimeoutRef.current);
      }
    };
  }, []);

  // Clear transition timer when playing new songs
  useEffect(() => {
    if (appState === 'ready' || appState === 'processing') {
      if (backToHomeTimeoutRef.current) {
        clearTimeout(backToHomeTimeoutRef.current);
        backToHomeTimeoutRef.current = null;
      }
      if (colorsTimeoutRef.current) {
        clearTimeout(colorsTimeoutRef.current);
        colorsTimeoutRef.current = null;
      }
    }
  }, [appState]);

  useEffect(() => {
    if (songData) {
      setColorsSongData(songData);
      if (colorsTimeoutRef.current) {
        clearTimeout(colorsTimeoutRef.current);
        colorsTimeoutRef.current = null;
      }
    }
  }, [songData]);

  const handlePlayNext = (result: SearchResult) => {
    const cleanedQueue = queue.filter(item => item.id !== result.id);
    const activeKey = songData ? getPlaybackSongKey(songData) : null;
    const currentIndex = activeKey
      ? cleanedQueue.findIndex((item) => getPlaybackSongKey(item) === activeKey)
      : -1;
    
    const newQueue = [...cleanedQueue];
    if (currentIndex >= 0) {
      newQueue.splice(currentIndex + 1, 0, result);
    } else {
      newQueue.unshift(result);
    }
    
    setQueue(newQueue);
    flyToQueue();
    noirToast({
      text: strings.songMenu.playingNext,
      cover: result.thumbnail,
      action: {
        label: strings.songMenu.undo,
        onClick: () => setQueue((prev) => prev.filter((item) => item.id !== result.id)),
      },
    });
  };

  const handleRemoveFromQueue = (id: string) => {
    const removedIndex = queue.findIndex((item) => item.id === id);
    const removed = removedIndex >= 0 ? queue[removedIndex] : null;
    if (!removed) return;
    setQueue((prev) => prev.filter((item) => item.id !== id));
    return () => {
      setQueue((prev) => {
        if (prev.some((item) => item.id === removed.id)) return prev;
        const next = [...prev];
        next.splice(Math.min(removedIndex, next.length), 0, removed);
        return next;
      });
    };
  };

  const handleReorderQueue = (orderedUpNextIds: string[]) => {
    setQueue((prev) => {
      const activeKey = songData ? getPlaybackSongKey(songData) : null;
      const currentIndex = activeKey
        ? prev.findIndex((item) => getPlaybackSongKey(item) === activeKey)
        : -1;
      const byId = new Map(prev.map((item) => [item.id, item]));
      const reorderedTail = orderedUpNextIds
        .map((id) => byId.get(id))
        .filter((item): item is SearchResult => !!item);

      if (currentIndex >= 0) {
        return [...prev.slice(0, currentIndex + 1), ...reorderedTail];
      }

      const playing =
        activeKey != null
          ? prev.filter((item) => getPlaybackSongKey(item) === activeKey)
          : [];
      return [...playing, ...reorderedTail];
    });
  };

  const handleClearQueue = () => {
    const previousQueue = queue;
    setQueue([]);
    return () => setQueue(previousQueue);
  };

  const handleSelectFromQueue = (id: string, isCrossfade?: boolean) => {
    const song = queue.find(item => item.id === id);
    if (song) handleSelectSong(song, isCrossfade);
  };

  const handleShuffleQueue = () => {
    if (queue.length <= 1) {
      showMiniHUD('Not enough songs to shuffle', 'info');
      return;
    }

    const activeKey = songData ? getPlaybackSongKey(songData) : null;
    const currentSong = activeKey ? queue.find(item => getPlaybackSongKey(item) === activeKey) : null;
    
    const remaining = queue.filter(item => {
      if (!currentSong) return true;
      return item.id !== currentSong.id;
    });

    const shuffled = [...remaining];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const finalQueue = currentSong ? [currentSong, ...shuffled] : shuffled;
    setQueue(finalQueue);
    showMiniHUD('Queue shuffled');

    // Trigger the controlled slot machine artwork cycling!
    window.dispatchEvent(new CustomEvent('noir-artwork-spin', { detail: { queue: finalQueue } }));
  };

  const theme = ACCENT_THEMES[accentColor];

  /** The page under a detail overlay, by name — what its Back link says. */
  const pageLabel = (() => {
    if (activeTab === 'search') return strings.nav.home;
    if (activeTab === 'discover') return strings.nav.discover;
    if (activeTab === 'settings') return strings.nav.settings;
    if (libraryOpenPlaylistId) return readPlaylists().find((p) => p.id === libraryOpenPlaylistId)?.name ?? strings.nav.library;
    if (librarySection === 'favorites') return strings.home.favorites;
    if (librarySection === 'history') return strings.library.history;
    if (librarySection === 'stats') return strings.stats.tab;
    return strings.nav.library;
  })();

  // Memoised: App re-renders on every playback tick, and every song row reads this context.
  const nowPlaying = useMemo(
    () => ({
      activeSongKey: songData ? getPlaybackSongKey(songData) : null,
      activeTrack: songData
        ? {
            id: songData.id || '',
            title: songData.title,
            artist: songData.artist,
            thumbnail: songData.artworkUrl,
            videoId: songData.videoId || '',
            channelId: songData.channelId,
            audioUrl: songData.audioUrl,
          }
        : null,
      running: isMiniPlaying,
      queueSource,
    }),
    [songData, isMiniPlaying, queueSource]
  );

  return (
    <NoirNowPlayingProvider value={nowPlaying}>
    <div
      ref={containerRef}
      data-accent={accentColor}
      className="size-full min-h-full min-h-screen min-h-[100dvh] relative overflow-hidden bg-[#000000] flex items-center justify-center"
    >

      {/* Premium Multi-Color Ambient Background & Vector Grid */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 1.5 }}
        className="absolute inset-0 overflow-hidden"
      >
        <div 
          className="absolute inset-0 opacity-[0.03] pointer-events-none"
          style={{
            backgroundImage: `
              radial-gradient(circle, rgba(255,255,255,0.15) 1px, transparent 1px),
              linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px),
              linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)
            `,
            backgroundSize: '80px 80px',
            backgroundPosition: 'center center'
          }} 
        />

        <div 
          className="absolute inset-0 opacity-[0.06] pointer-events-none transition-opacity duration-500"
          style={{
            backgroundImage: `
              radial-gradient(circle, rgba(255,255,255,0.3) 1px, transparent 1px),
              linear-gradient(to right, rgba(255,255,255,0.1) 1px, transparent 1px),
              linear-gradient(to bottom, rgba(255,255,255,0.1) 1px, transparent 1px)
            `,
            backgroundSize: '80px 80px',
            backgroundPosition: 'center center',
            maskImage: 'radial-gradient(circle 240px at var(--mouse-x, 50%) var(--mouse-y, 50%), black 0%, transparent 100%)',
            WebkitMaskImage: 'radial-gradient(circle 240px at var(--mouse-x, 50%) var(--mouse-y, 50%), black 0%, transparent 100%)'
          }} 
        />

        <FluidBackground 
          color1={bgColors.c1} 
          color2={bgColors.c2} 
          color3={bgColors.c3} 
          transitionDuration={colorTransitionDuration}
          speedMultiplier={
            0.8 +
            Math.min(2.0, scrollVelocity * 15.0)
          }
        />

        <motion.div
          className="absolute inset-0 z-[1] pointer-events-none bg-[color:var(--noir-chrome)]"
          animate={{
            opacity: appState === 'ready' ? 0 : 0.9,
          }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        />

        <AnimatePresence>
          {(appState === 'ready' || appState === 'processing' || (appState === 'landing' && songData)) && (
            <motion.div
              key="global-ambient-dimmer"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
              className="absolute inset-0 z-[1] pointer-events-none bg-[radial-gradient(circle_at_center,rgba(0,0,0,0.0)_0%,rgba(7,7,10,0.48)_85%)] bg-black/8"
            />
          )}
        </AnimatePresence>
      </motion.div>

      <AppShell
            nowPlayingHandoff={nowPlayingHandoff}
            activeTab={activeTab}
            onTabChange={(tab) => {
              closeDetailOverlays();
              // Library in the sidebar always lands on the Library root, never a dead click.
              if (tab === 'myhub') {
                setLibrarySection('playlists');
                setLibraryOpenPlaylistId(null);
                setLibraryFocus((prev) => ({ section: 'playlists', playlistId: null, requestId: prev.requestId + 1 }));
              }
              setActiveTab(tab);
            }}
            hasActiveSong={!!songData}
            song={
              pendingSong
                ? {
                    title: pendingSong.title,
                    artist: displayArtistName(pendingSong.artist),
                    artworkUrl: hasRealArtwork(pendingSong.thumbnail) ? pendingSong.thumbnail : '',
                  }
                : songData
                  ? {
                      title: songData.title,
                      artist: songData.artist,
                      artworkUrl: songData.artworkUrl,
                    }
                  : undefined
            }
            songPending={!!pendingSong}
            playback={
              pendingSong
                ? { currentTime: 0, duration: 0, isPlaying: true }
                : {
                    ...shellPlayback,
                    isPlaying: isMiniPlaying,
                  }
            }
            nowPlayingOpen={nowPlayingOpen}
            onExpandPlayer={() => {
              if (!songData) return;
              setNowPlayingOpen((open) => !open);
            }}
            onToggleQueue={toggleQueueRail}
            lyricsOpen={nowPlayingOpen && lyricsActive}
            lyricsPreferred={showLyrics}
            lyricsAvailable={lyrics.length > 0}
            onToggleLyrics={toggleLyrics}
            showCompactPlayer
            queueRailOpen={sidePanelOpen}
            queueCount={(() => {
              const activeKey = songData ? getPlaybackSongKey(songData) : null;
              if (!activeKey) return queue.length;
              const idx = queue.findIndex((item) => getPlaybackSongKey(item) === activeKey);
              if (idx < 0) return queue.length;
              return Math.max(0, queue.length - idx - 1);
            })()}
            favoritesCount={favorites.length}
            detailOverlayOpen={!!selectedArtist || !!selectedPlaylist}
            favoritesActive={
              !selectedArtist &&
              !selectedPlaylist &&
              activeTab === 'myhub' &&
              libraryFocus.section === 'favorites' &&
              !libraryOpenPlaylistId
            }
            selectedPlaylistId={
              selectedArtist || selectedPlaylist || activeTab !== 'myhub' ? null : libraryOpenPlaylistId
            }
            onOpenFavorites={openLibraryFavorites}
            onOpenPlaylist={openLibraryPlaylist}
            onDropSongToPlaylist={handleDropSongToPlaylist}
            isFavorite={
              !!songData &&
              isTrackFavorite(favorites, {
                id: songData.id || songData.videoId || songData.audioUrl,
                videoId: songData.videoId,
              })
            }
            onToggleFavorite={
              songData
                ? () =>
                    handleToggleFavorite({
                      id: songData.id || songData.videoId || songData.audioUrl || `${songData.title}-${songData.artist}`,
                      title: songData.title,
                      artist: songData.artist,
                      thumbnail: songData.artworkUrl,
                      videoId: songData.videoId || '',
                      audioUrl: songData.audioUrl,
                      channelId: songData.channelId,
                    })
                : undefined
            }
            onStartRadio={songData ? handleStartRadioFromPlayer : undefined}
            onOpenArtist={songData ? openArtistFromPlayer : undefined}
            nowPlaying={
              songData ? (
                <NoirNowPlayingView
                  song={songData}
                  queue={queue}
                  colors={songColors}
                  isFavorite={isTrackFavorite(favorites, {
                    id: songData.id || songData.videoId || songData.audioUrl,
                    videoId: songData.videoId,
                  })}
                  onToggleFavorite={() =>
                    handleToggleFavorite({
                      id: songData.id || songData.videoId || songData.audioUrl || `${songData.title}-${songData.artist}`,
                      title: songData.title,
                      artist: songData.artist,
                      thumbnail: songData.artworkUrl,
                      videoId: songData.videoId || '',
                      audioUrl: songData.audioUrl,
                      channelId: songData.channelId,
                    })
                  }
                  onStartRadio={handleStartRadioFromPlayer}
                  onOpenArtist={openArtistFromPlayer}
                  onOpenQueueSource={canOpenQueueSource ? openQueueSource : undefined}
                  favoriteTracks={favorites}
                  quickAddTracks={recentlyPlayed}
                  onAddToQueue={handleAddToQueue}
                  onOpenDiscover={() => setActiveTab('discover')}
                  onSelectFromQueue={(id) => handleSelectFromQueue(id)}
                  onRemoveFromQueue={handleRemoveFromQueue}
                  onClearQueue={handleClearQueue}
                  onShuffleQueue={handleShuffleQueue}
                  onReorderQueue={handleReorderQueue}
                  queueSource={queueSource ?? undefined}
                  playback={{
                    currentTime: shellPlayback.currentTime,
                    duration: shellPlayback.duration,
                    isPlaying: isMiniPlaying,
                  }}
                  showLyrics={lyricsActive}
                  lyricsMissingNotice={lyricsMissingNotice}
                  onShowLyrics={setShowLyrics}
                  // The new title shows while its stream is still being found; the lyrics held belong to the old song.
                  lyrics={pendingSong ? [] : lyrics}
                  isLoadingLyrics={isLoadingLyrics || !!pendingSong}
                  isLyricsSynced={isLyricsSynced}
                  currentLyricIndex={pendingSong ? -1 : currentLyricIndex}
                  lyricsOffset={lyricsOffset}
                  onNudgeLyrics={nudgeLyricsOffset}
                  onResetLyricsOffset={resetLyricsOffset}
                  sidePanelOpen={sidePanelOpen}
                />
              ) : undefined
            }
          >
            <ErrorBoundary>
              <LandingPage
              pageLabel={pageLabel}
              nowPlayingOpen={nowPlayingOpen}
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              selectedArtist={selectedArtist}
              setSelectedArtist={searchLogic.setSelectedArtist}
              selectedPlaylist={selectedPlaylist}
              setSelectedPlaylist={setSelectedPlaylist}
              libraryFocus={libraryFocus}
              onLibraryPlaylistOpenChange={setLibraryOpenPlaylistId}
              onLibrarySectionChange={syncLibrarySection}
              theme={theme}
              artistLoadFailed={searchLogic.artistLoadFailed}
              onRetryArtist={() => {
                if (selectedArtist) void searchLogic.handleViewArtistProfile(selectedArtist);
              }}
              searchResults={searchLogic.searchResults}
              recentArtists={searchLogic.recentArtists}
              recentlyPlayed={recentlyPlayed}
              loadingSongId={loadingSongId}
              activeSongKey={songData ? getPlaybackSongKey(songData) : null}
              activeTrack={songData ? { id: songData.id || '', title: songData.title, artist: songData.artist, thumbnail: songData.artworkUrl, videoId: songData.videoId || '', channelId: songData.channelId, audioUrl: songData.audioUrl } : null}
              isPlaying={isMiniPlaying}
              artistTracks={artistTracks}
              isLoadingArtist={isLoadingArtist}
              isResolvingArtist={isResolvingArtist}
              favorites={favorites}
              handleSelectSong={handleSelectSong}
              handleAddToQueue={handleAddToQueue}
              handlePlayPlaylist={handlePlayPlaylist}
              handlePlayNext={handlePlayNext}
              handleToggleFavorite={handleToggleFavorite}
              handleStartRadio={handleStartRadio}
              handleViewArtistProfile={openArtistProfile}
              handlePickArtistCandidate={searchLogic.handlePickArtistCandidate}
              handleShowNamesakes={searchLogic.handleShowNamesakes}
              artistCandidates={searchLogic.artistCandidates}
              setArtistCandidates={searchLogic.setArtistCandidates}
              handleViewArtistByName={openArtistByName}
              setArtistTracks={searchLogic.setArtistTracks}
            />
            </ErrorBoundary>

            <AnimatePresence>
              {stationBuild && (
                <NoirStationBuilding
                  key="station-building"
                  artists={stationBuild.artists}
                  cueing={stationBuild.cueing}
                  title={
                    (loadingSongId && queue.find((t) => t.id === loadingSongId)?.title) || songData?.title || null
                  }
                />
              )}
              {appState === 'processing' && !songData && !stationBuild && (
                <NoirPlaybackLoading
                  key="playback-loading"
                  title={
                    (loadingSongId &&
                      queue.find((t) => t.id === loadingSongId)?.title) ||
                    null
                  }
                  artist={
                    (loadingSongId &&
                      queue.find((t) => t.id === loadingSongId)?.artist) ||
                    null
                  }
                />
              )}
            </AnimatePresence>
          </AppShell>

      {songData && (
        <ErrorBoundary>
          <PlaybackEngine
            songData={songData}
            queue={queue}
            onSelectFromQueue={handleSelectFromQueue}
            onPlayingStateChange={setIsMiniPlaying}
            onShellPlaybackState={setShellPlayback}
            restore={restoreRef.current}
          />
        </ErrorBoundary>
      )}

      <NoirSongMenuHost
        onPlayNext={handlePlayNext}
        onAddToQueue={handleAddToQueue}
        onStartRadio={handleStartRadio}
        onToggleFavorite={handleToggleFavorite}
        onWrongVersion={(track) => void handleWrongVersion(track)}
        onGoToArtist={openArtistByName}
        onRemoveFromQueue={(track) => handleRemoveFromQueue(track.id)}
        isFavoriteForTrack={(track) => isTrackFavorite(favorites, track)}
      />

      <NoirQueueEndPrompt
        isVisible={queueEndPrompt.isVisible}
        secondsLeft={Math.max(0, shellPlayback.duration - shellPlayback.currentTime)}
        onKeep={() => {
          queueEndPrompt.resolve('keep');
          noirToast({
            text: strings.nextUp.keepPlayingStarted,
            action: {
              label: strings.nextUp.keepPlayingAlways,
              onClick: () => {
                setAutoplayAlways();
                noirToast({ text: strings.nextUp.keepPlayingAlwaysOn });
              },
            },
          });
        }}
        onDismiss={() => queueEndPrompt.resolve('dismiss')}
      />
      <NoirToastHost />

      {/* Arc-style search palette (⌘K) */}
      <NoirSearchPalette
        open={searchPaletteOpen}
        onClose={() => setSearchPaletteOpen(false)}
        onSelectSong={handleSelectSong}
        onAddToQueue={handleAddToQueue}
        onPlayNext={handlePlayNext}
        onToggleFavorite={handleToggleFavorite}
        onViewArtist={openArtistProfile}
        onFileSelect={handleFileSelect}
        onOpenFavorites={() => {
          setNowPlayingOpen(false);
          openLibraryFavorites();
        }}
        onOpenPlaylist={(id) => {
          setNowPlayingOpen(false);
          openLibraryPlaylist(id);
        }}
        onOpenSavedAlbum={(album) => {
          setNowPlayingOpen(false);
          setSelectedPlaylist(savedAlbumAsPlaylist(album));
        }}
        onOpenFollowedArtist={(name, image) => openArtistByName(name, undefined, image)}
        onOpenAlbum={(album) => {
          setNowPlayingOpen(false);
          void albumPage(album).then(setSelectedPlaylist);
        }}
        favorites={favorites}
        recentTracks={recentlyPlayed}
      />

      {/* Keyboard Shortcuts Map Overlay */}
      <KeyboardShortcutsModal
        isOpen={showShortcutMap}
        onClose={() => setShowShortcutMap(false)}
        accentColor={accentColor}
      />
    </div>
    </NoirNowPlayingProvider>
  );
}
