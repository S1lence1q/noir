import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Plus, Settings } from 'lucide-react';
import { SearchResult } from '../../types';
import { MOTION, withReducedMotion } from '../../utils/motionPresets';
import { AppTab } from './types';
import { NoirMark } from './noir/NoirMark';
import { useNavIconSet } from './noir/NoirNavIcons';
import { NoirPlaylistCover } from './noir/NoirPlaylistCover';
import { startCoverFlight } from './noir/NoirCoverFlight';
import { NoirFavoritesCover } from './noir/NoirFavoritesCover';
import { NoirSearchGlyph, SEARCH_KBD_HINT } from './noir/NoirSearchGlyph';
import {
  createPlaylist,
  decodePlaylistTrack,
  PLAYLIST_TRACK_DRAG_MIME,
  usePlaylists,
} from '../../utils/playlistStore';
import { strings } from '../../constants/strings';

type AppSidebarProps = {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  favoritesCount?: number;
  favoritesActive?: boolean;
  detailOverlayOpen?: boolean;
  selectedPlaylistId?: string | null;
  onOpenFavorites?: () => void;
  onOpenPlaylist?: (playlistId: string) => void;
  onDropSongToPlaylist?: (playlistId: string, track: SearchResult) => void;
};

export function AppSidebar({
  activeTab,
  onTabChange,
  favoritesCount = 0,
  favoritesActive = false,
  detailOverlayOpen = false,
  selectedPlaylistId = null,
  onOpenFavorites,
  onOpenPlaylist,
  onDropSongToPlaylist,
}: AppSidebarProps) {
  const playlists = usePlaylists();
  const sidebarPlaylists = playlists.slice(0, 8);
  const sidebarPlaylistActive = sidebarPlaylists.some((p) => p.id === selectedPlaylistId);
  const [dragOverPlaylistId, setDragOverPlaylistId] = useState<string | null>(null);
  const { Home, Discover, Library, cycle, label } = useNavIconSet();
  const primaryNav = [
    { id: 'search' as const, label: strings.nav.home, Icon: Home },
    { id: 'discover' as const, label: strings.nav.discover, Icon: Discover },
    { id: 'myhub' as const, label: strings.nav.library, Icon: Library },
  ];

  return (
    <aside className="noir-shell-sidebar noir-sidebar relative flex h-full shrink-0 flex-col overflow-hidden select-none py-5">
      <div className="noir-sidebar-brand-row">
        {/* Comparing nav icon sets is a dev tool: on the live site the wordmark is only the wordmark. */}
        {import.meta.env.DEV ? (
          <button
            type="button"
            className="noir-sidebar-wordmark noir-sidebar-wordmark--cycle noir-focus-ring"
            onClick={cycle}
            data-tip={`Nav icons: ${label} — click to compare`}
            aria-label={`Nav icon set ${label}. Click to try the next set.`}
          >
            <span className="noir-sidebar-wordmark-text text-[13px] font-bold tracking-[0.34em]">NOIR</span>
            <NoirMark size={11} className="text-[color:var(--noir-text-primary)]" />
            <span className="noir-sidebar-brand-hint">{label}</span>
          </button>
        ) : (
          <div className="noir-sidebar-wordmark">
            <span className="noir-sidebar-wordmark-text text-[13px] font-bold tracking-[0.34em]">NOIR</span>
            <NoirMark size={11} className="text-[color:var(--noir-text-primary)]" />
          </div>
        )}
      </div>

      <nav className="relative z-[1] flex flex-col gap-1" aria-label={strings.nav.mainNav}>
        {/* Search is an action, not a place: opens the palette from anywhere. */}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event('noir-open-search-palette'))}
          data-active="false"
          className="noir-nav-item noir-nav-search flex h-11 items-center gap-3 px-3 text-left text-[15px] font-medium noir-focus-ring"
          data-tip={`${strings.search.navLabel} · ${SEARCH_KBD_HINT}`}
          data-tip-rail
        >
          <NoirSearchGlyph size={18} />
          <span className="noir-nav-label flex-1">{strings.search.navLabel}</span>
          <kbd className="noir-nav-kbd noir-nav-label" aria-hidden>
            {SEARCH_KBD_HINT}
          </kbd>
        </button>
        {primaryNav.map(({ id, label: navLabel, Icon }) => {
          const inTab = activeTab === id;
          // Inside a Library sub-page opened from Quick access / Playlists, or under an open
          // artist/mix page: the tab reads as the parent, not as where you are.
          const isParent =
            inTab && (detailOverlayOpen || (id === 'myhub' && (sidebarPlaylistActive || favoritesActive)));
          const isActive = inTab && !isParent && !sidebarPlaylistActive;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              data-active={isActive ? 'true' : isParent ? 'parent' : 'false'}
              className="noir-nav-item flex h-11 items-center gap-3 px-3 text-left text-[15px] font-medium noir-focus-ring"
              aria-current={isActive ? 'page' : undefined}
              aria-label={navLabel}
              data-tip={navLabel}
              data-fly-target={id === 'myhub' ? 'library' : undefined}
              data-tip-rail
            >
              <Icon size={18} strokeWidth={isActive ? 2.1 : 1.65} className="shrink-0" />
              <span className="noir-nav-label">{navLabel}</span>
            </button>
          );
        })}
      </nav>

      <div className="relative z-[1] mt-7 flex flex-col gap-1">
        <p className="noir-sidebar-heading px-3 pb-1.5 text-[12px] font-medium text-[color:var(--noir-text-tertiary)]">{strings.nav.quickAccess}</p>
        <button
          type="button"
          onClick={(e) => {
            startCoverFlight('favorites', e.currentTarget.querySelector('.noir-favorites-cover'));
            onOpenFavorites?.();
          }}
          data-active={favoritesActive ? 'true' : 'false'}
          className="noir-nav-item flex h-10 items-center gap-3 px-3 text-left text-[14px] font-medium noir-focus-ring"
          aria-current={favoritesActive ? 'page' : undefined}
          data-tip={strings.nav.favorites}
          data-tip-rail
        >
          <NoirFavoritesCover size={22} radius={5} />
          <span className="noir-nav-label flex-1">{strings.nav.favorites}</span>
          {favoritesCount > 0 && (
            <span className="noir-nav-label text-[12px] tabular-nums text-[color:var(--noir-text-tertiary)]">{favoritesCount}</span>
          )}
        </button>
      </div>

      <div className="relative z-[1] mt-6 min-h-0 flex-1 overflow-y-auto scrollbar-none">
        <div className="noir-sidebar-playlists-head flex items-center justify-between pb-1.5 pl-3 pr-1.5">
          <p className="noir-sidebar-heading text-[12px] font-medium text-[color:var(--noir-text-tertiary)]">{strings.nav.playlists}</p>
          <button
            type="button"
            onClick={() => onOpenPlaylist?.(createPlaylist().id)}
            className="flex h-6 w-6 items-center justify-center rounded-md text-[color:var(--noir-text-tertiary)] transition-colors hover:bg-white/[0.06] hover:text-white noir-focus-ring"
            aria-label={strings.playlist.newPlaylist}
            data-tip={strings.playlist.newPlaylist}
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>
        <div className="flex flex-col">
          <AnimatePresence initial={false}>
            {sidebarPlaylists.map((playlist) => {
              const isActive = selectedPlaylistId === playlist.id;
              return (
                <motion.div
                  key={playlist.id}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 42, opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={withReducedMotion(MOTION.panel)}
                  className="overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      startCoverFlight(`playlist:${playlist.id}`, e.currentTarget.querySelector('.noir-playlist-cover'));
                      onOpenPlaylist?.(playlist.id);
                    }}
                    onDragOver={(event) => {
                      if (!event.dataTransfer.types.includes(PLAYLIST_TRACK_DRAG_MIME)) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = 'copy';
                      setDragOverPlaylistId(playlist.id);
                    }}
                    onDragLeave={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                        setDragOverPlaylistId(null);
                      }
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const track = decodePlaylistTrack(
                        event.dataTransfer.getData(PLAYLIST_TRACK_DRAG_MIME)
                      );
                      setDragOverPlaylistId(null);
                      if (track) onDropSongToPlaylist?.(playlist.id, track);
                    }}
                    data-active={isActive ? 'true' : 'false'}
                    data-drop-target={dragOverPlaylistId === playlist.id ? 'true' : 'false'}
                    className={`noir-nav-item flex h-10 w-full items-center gap-2.5 px-3 text-left text-[14px] font-medium noir-focus-ring ${
                      dragOverPlaylistId === playlist.id ? 'bg-white/[0.08] text-white' : ''
                    }`}
                    aria-current={isActive ? 'page' : undefined}
                    data-tip={playlist.name}
                    data-tip-rail
                  >
                    <motion.span
                      initial={{ scale: 0.3, rotate: -20 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ ...MOTION.pop, delay: 0.08 }}
                      className="flex"
                    >
                      <NoirPlaylistCover
                        playlistId={playlist.id}
                        trackCount={playlist.tracks.length}
                        size={22}
                        radius={5}
                      />
                    </motion.span>
                    <span className="noir-nav-label truncate">{playlist.name}</span>
                  </button>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </div>

      <div className="relative z-[1] mt-auto pt-4">
        <button
          type="button"
          onClick={() => onTabChange('settings')}
          data-active={activeTab === 'settings' ? 'true' : 'false'}
          className="noir-nav-item flex h-11 w-full items-center gap-3 px-3 text-left text-[15px] font-medium noir-focus-ring"
          data-tip={strings.nav.settings}
          aria-current={activeTab === 'settings' ? 'page' : undefined}
          data-tip-rail
        >
          <Settings className="h-[18px] w-[18px] shrink-0" strokeWidth={activeTab === 'settings' ? 2.25 : 1.75} />
          <span className="noir-nav-label">{strings.nav.settings}</span>
        </button>
      </div>
    </aside>
  );
}
