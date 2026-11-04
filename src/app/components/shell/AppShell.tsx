import { ReactNode } from 'react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { AppSidebar } from './AppSidebar';
import { CompactPlayerBar } from './CompactPlayerBar';
import { NoirTabBar } from './noir/NoirTabBar';
import { NoirTooltipHost } from './noir/NoirTooltipHost';
import { AppTab, ShellPlaybackState } from './types';
import { EASE_PREMIUM, prefersReducedMotion } from '../../utils/motionPresets';
import type { SearchResult } from '../../types';

type AppShellProps = {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  children: ReactNode;
  hasActiveSong: boolean;
  song?: {
    title: string;
    artist: string;
    artworkUrl: string;
  };
  playback: ShellPlaybackState;
  onExpandPlayer: () => void;
  onToggleQueue?: () => void;
  lyricsOpen?: boolean;
  lyricsPreferred?: boolean;
  lyricsAvailable?: boolean;
  onToggleLyrics?: () => void;
  showCompactPlayer: boolean;
  nowPlayingOpen?: boolean;
  /** The bar's song is still resolving its stream (shown at once, loading). */
  songPending?: boolean;
  /** Up-next rail visible inside Now Playing (drives queue button pressed state). */
  queueRailOpen?: boolean;
  nowPlaying?: ReactNode;
  queueCount?: number;
  favoritesCount?: number;
  favoritesActive?: boolean;
  /** An artist/mix page covers the tab: the tab reads as the quiet parent, not active. */
  detailOverlayOpen?: boolean;
  /** A page opened from Now Playing: Now Playing fades out as one piece over the page, no flight, no ghosting. */
  nowPlayingHandoff?: boolean;
  selectedPlaylistId?: string | null;
  isFavorite?: boolean;
  onOpenFavorites?: () => void;
  onOpenPlaylist?: (playlistId: string) => void;
  onDropSongToPlaylist?: (playlistId: string, track: SearchResult) => void;
  onToggleFavorite?: () => void;
  onStartRadio?: () => void;
  onOpenArtist?: () => void;
};

export function AppShell({
  activeTab,
  onTabChange,
  children,
  hasActiveSong,
  song,
  playback,
  onExpandPlayer,
  onToggleQueue,
  lyricsOpen = false,
  lyricsPreferred = false,
  lyricsAvailable = false,
  onToggleLyrics,
  showCompactPlayer,
  nowPlayingOpen = false,
  songPending = false,
  queueRailOpen = false,
  nowPlaying,
  queueCount = 0,
  favoritesCount,
  favoritesActive = false,
  detailOverlayOpen = false,
  nowPlayingHandoff = false,
  selectedPlaylistId = null,
  isFavorite = false,
  onOpenFavorites,
  onOpenPlaylist,
  onDropSongToPlaylist,
  onToggleFavorite,
  onStartRadio,
  onOpenArtist,
}: AppShellProps) {
  const reduced = prefersReducedMotion();

  return (
    <LayoutGroup id="noir-shell">
    <div className="noir-shell absolute inset-0 z-10 flex h-full w-full overflow-hidden">
      <AppSidebar
        activeTab={activeTab}
        onTabChange={onTabChange}
        favoritesCount={favoritesCount}
        favoritesActive={favoritesActive}
        detailOverlayOpen={detailOverlayOpen}
        selectedPlaylistId={selectedPlaylistId}
        onOpenFavorites={onOpenFavorites}
        onOpenPlaylist={onOpenPlaylist}
        onDropSongToPlaylist={onDropSongToPlaylist}
      />

      <div className="flex min-w-0 flex-1 flex-col bg-[#000000]">
        {/* overflow-visible: the Now Playing cover flies up from the bar and must not be clipped at this edge. */}
        <main className="noir-canvas relative min-h-0 flex-1 overflow-visible">
          <div className="noir-canvas-grain" aria-hidden />
          <motion.div
            className="relative z-10 h-full w-full overflow-hidden"
            animate={{
              opacity: nowPlayingOpen ? 0 : 1,
              scale: nowPlayingOpen && !reduced ? 0.985 : 1,
            }}
            transition={{ duration: reduced ? 0.18 : nowPlayingHandoff ? 0 : 0.28, ease: EASE_PREMIUM }}
            style={{ pointerEvents: nowPlayingOpen ? 'none' : 'auto' }}
            aria-hidden={nowPlayingOpen}
          >
            {children}
          </motion.div>

          {/* No transform / opacity fade on this layer during exit — that kills the np-cover flight. */}
          <AnimatePresence custom={nowPlayingHandoff}>
            {nowPlayingOpen && nowPlaying != null && (
              <motion.div
                className="absolute inset-0 z-20"
                initial={{ opacity: 1 }}
                animate={{ opacity: 1 }}
                custom={nowPlayingHandoff}
                variants={{
                  // Normal close keeps opacity 1 (the cover flight needs it); a hand-off fades the whole layer.
                  leave: (handoff: boolean) =>
                    handoff
                      ? { opacity: 0, transition: { duration: reduced ? 0.12 : 0.14, ease: 'easeOut' } }
                      : { opacity: 1, transition: { duration: reduced ? 0.2 : 0.42 } },
                }}
                exit="leave"
              >
                {nowPlaying}
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        <AnimatePresence>
          {showCompactPlayer && hasActiveSong && song ? (
            <CompactPlayerBar
              key="compact-player"
              song={song}
              playback={playback}
              expanded={nowPlayingOpen}
              pending={songPending}
              queueRailOpen={queueRailOpen}
              queueCount={queueCount}
              isFavorite={isFavorite}
              onExpand={onExpandPlayer}
              onToggleQueue={onToggleQueue}
              lyricsOpen={lyricsOpen}
              lyricsPreferred={lyricsPreferred}
              lyricsAvailable={lyricsAvailable}
              onToggleLyrics={onToggleLyrics}
              onToggleFavorite={onToggleFavorite}
              onStartRadio={onStartRadio}
              onOpenArtist={onOpenArtist}
            />
          ) : null}
        </AnimatePresence>
        <NoirTabBar activeTab={activeTab} onTabChange={onTabChange} detailOverlayOpen={detailOverlayOpen} />
        <NoirTooltipHost />
      </div>
    </div>
    </LayoutGroup>
  );
}
