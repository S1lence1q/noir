# PROJECT_STATE — changelog prose (2026-10-02)

> ⚠️ **ARCHIVED 2026-10-06 — historical log, not current.** This was §6 of `PROJECT_STATE.md`: a running paragraph of what was done and why up to 2026-10-02 (reload bug, dead-code sweeps, Settings redo, Home layout choices). Kept for the reasoning behind decisions; `git log` has the exact changes. Current state: `PROJECT_STATE.md`; open work: `design/POLISH.md`.

## Log

*Done since last update:* T22 quiet tooltips. Graphics theme (Heat / Grain, `utils/graphicsTheme.ts`) on Now Playing, History hero and Home hero. Playback fix: picking a song near the end of the current one no longer skips it (manual-load guard in `usePlaybackCore.ts`; found by reading code, not reproduced with real audio). Toast and queue-end card centre on the content area (`--noir-sidebar-w`); compact bar side columns equal. Favorites has "Add songs" (`NoirAddSongsPanel`, shared with playlists). Offline / search error / artist error states via `NoirStateNotice` + `useOnline`; `executeSearchAPI(q, n, { throwOnFail })` separates a failed search from "No results". Six-states audit: `design/STATES_AUDIT.md`.

**Next (pick up here):**
1. Small leftovers: unused *type* exports were left alone on purpose; (`handleAppendRadio` and `hadCachedVideoId` removed from `App.tsx`); old localStorage / sessionStorage keys from removed features are no longer read (`noir_zen_mode`, `noir_tour_completed`, `noir_intro_seen`, ...); `electron/` is kept on purpose for a later desktop build (not used or tested yet).
2. Banners (mix-as-category look) are saved for a future browse page; Discover's quiet Genres list was reviewed 2026-10-02 and stays (open: its "12 songs" count is just the feed cap, so it says nothing). A genre page needs many more genres with real content first. Pills are saved for filters/queue. Source of both: commit `227eaa8d`.

Done this round: Settings redone (no Volume row (the player has it), no Extra lyrics source switch (Apple Music lyrics are always on now; `utils/lyricsSources.ts` deleted), Clear play history asks first (inline Delete / Cancel), Grain preview falls back to a painted stand-in cover when there is no history; open sections like Home, no boxed cards or icons; one column, max 720 px, centred (two columns read as messy; the page title stays at L280, so Settings is the one page whose content does not start at the title's left edge); Graphics is now two live previews, Heat and Grain, made from a song you played, instead of two words; Autoplay is a segmented control; all copy moved to `strings.settings`; Charts region is one compact row and defaults to the browser's region via `readProfileCountry()` in `chartFeeds.ts` instead of always Denmark, still changeable), hand-verified by the user: mix card press, Discover "New from artists like yours"; Retry on the mixes error verified by forcing a failure (the error card only shows when there are no personal mixes and no chart starter mixes, because starters fill the row on failure); removed the global paper-grain overlay from `App.tsx` (a fixed full-screen layer at 8 % with `mix-blend-overlay`; invisible on the black UI, and one more full-screen blend layer to paint every frame; grain now only appears where it shows data), removed the "personal use only" fonts (`Cerotta`, `Kaobe`, `fonts.css`) together with the never-rendered `PlaylistDetailsView.tsx` that used Kaobe (its `Playlist` type now lives in `types.ts`); the production build no longer contains them (a running dev server keeps the old CSS until restarted), playback session (a paused song comes back paused and cued at its saved position, via `restore` on `PlaybackEngine` / `usePlaybackCore` and YouTube `cueVideoById`; a song that was playing comes back at its position but paused, because the browser blocks autostart without a click; the session is now written on a 2 s tick while playing, before it was only written when the position stood still, so a reload mid-song returned to where the song started or was last paused), dead code (27 unused exported functions/constants deleted, `export` dropped on 33 that are only used in their own file, 99 unused CSS rules + 4 keyframes + 3 empty media blocks removed from `noir-shell.css` / `theme.css`; found with throwaway scripts (not kept) that look for names no source file mentions, so a class built from a string prefix is kept), cleanup (44 unused props removed from `LandingPage` and its call in `App.tsx`; 51 unused packages uninstalled, 171 with dependencies, only `@radix-ui/react-slider` kept; `scratch/`, `default_shadcn_theme.css` and the old Elva docs deleted; `LYRICS_ENHANCEMENT_PLAN.md` moved to `design/`), fixed the reload bug where a restored song jumped to the next one at 0:00 (YouTube players answer `undefined` for `getCurrentTime`/`getDuration` before the video has loaded; `checkCrossfade` only guarded `dur <= 0`, which is false for `undefined`, so a crossfade started at once; found with a trace kept in sessionStorage across the reload, 0 of 5 reloads fail afterwards, was about 3 of 7), playback engine moved out of the old player: `components/PlaybackEngine.tsx` (audio A/B, YouTube containers, `usePlaybackCore`, `usePlayStats`, shell state callback) replaces the hidden `MusicPlayer`; deleted `MusicPlayer`, `Queue` + `queue/`, `LyricsPanel`, `CustomLyricsModal`, `PlayerControls`, `musicplayer/`, `NoirEmptyState`, `SearchLoadingState`, `artistUi`, `utils/toast` (about 4,000 lines; the hidden duplicate `useLyrics` is gone too), settings state removed (texture/background/zen/tilt/visualizer/nav mode and position, the unreachable `SettingsModal`, scroll-mode code in `App.tsx`; `useScrollTracking` now only takes `activeTab`), fixed a real bug found on the way (Discover "Because you play" cards threw because `onSelectSong` was never destructured; now verified by playing one), onboarding tour removed (it could no longer be started and pointed at DOM ids from the old UI: `OnboardingTour.tsx`, handlers, intro state, `strings.tour`, "Reset onboarding" in Settings), alignment audit (measured at 1024 px: every page has title/headings at L280 and right edge R992; Artist, Home and Discover headings had a 4 px `px-1` inset against their covers and cards, removed, and `.noir-section-meta` no longer has a 4 px right margin; Stats and the search palette were already aligned), narrow windows (Add songs panel stacks under 1180 px; Home mix fan becomes a shelf when its row is under 700 px; checked at 1024, 880, 600), Home relayout (hero alone, Jump back in first, order follows the hour, section data lines, release shelf with real covers, Because you play, mix fan), Home vs Discover rule (see below), Discover duplicate removed, `elva` renamed to `noir` in files, CSS, events and storage (migrated), dead code deleted.

**Later (ideas worth keeping, not scheduled):**
- **Graphics theme everywhere:** Stats week hero and Artist hero still only have the Heat look; give them a Grain version so the Settings choice means something on every screen.
- **Taste portrait:** your taste as one halftone/heat image (genres + top artists shape a field in their colours), possibly on Your sound. Data-made graphic, NOIR's signature.
- **Sleep timer:** only if it can be done without adding UI noise (e.g. a quiet entry in the player menu, no permanent control).
- **Rediscover hero** (History): a song played often but not heard for 3+ weeks. Dropped for now: too little history for anyone to see it.
- Keyboard navigation across Home shelves; touch gestures on tablet.

---



---

## Earlier §4: completed phases and feature inventory (tickets T01–T21)

### Foundation & UI Shell
- **T01 — Layout Grid & Type Tokens:** Scoped `.noir-song-grid`, strict typographic tokens (`--noir-type-display`, `title`, `body`, `meta`, `label`).
- **T02 — Toast System & Inline Volume:** Replaced floating volume popups with inline bar control; global `noirToast()` system with undo actions.
- **T03 — Shared Song Menu:** Unified right-click and 3-dot context menu for tracks across all views (Add to queue, Play next, Favorite, Go to artist, Add to playlist).
- **T08 — Brand Mark & Empty States:** Hand-made spray asterisk mark (`NoirMark`) in sidebar, loading states, and Library empty states.

### Playback & Now Playing Canvas
- **T05 / T05b — Queue Craft & Autoplay:** Next Up queue with empty state actions (Add 10 / Shuffle all + Undo), "Queue ends soon" toast, and radio autoplay continuation.
- **T06 — Dither Artwork Renderer:** `NoirDitherCover` generating deterministic grain covers across 9 curated color worlds (ember, moss, bone, neon, violet, mist, dune, rust, midnight).
- **T14 (A+B+C) — Now Playing Experience:** Shared-element cover flight between compact bar and fullscreen canvas, synchronized lyrics (`L`), Soft Shuffle (blur/opacity ease-in), and sliding Next Up queue rail.
- **Audio Core:** Constant-power $\sin/\cos$ crossfading, gapless preloading, and dual-engine stream orchestration.

### Personalization, Graph & Discovery
- **T04 — Playlists:** Full playlist management with drag-to-reorder, side-panel track searching, and fly-to-list animations.
- **T09 — Listening Engine:** Event logging for track plays, skips, and completions feeding local taste profile.
- **T10 — Music Graph Service:** Hybrid client-side metadata layer combining Deezer (discographies, tracks, portraits, radio) and Last.fm (similarity graph, tags, biographies).
- **T11 — Radio & Infinite Autoplay:** Dynamic radio generation from any track or artist seed.
- **T12 — Daily Mixes & Curated Home:** Personalized mixes generated from listening history, "Jump back in", and recent shelves.
- **T17 — Your Sound & Replay:** Listening statistics (minutes listened, top artists, listening clock, streaks) and shareable Replay visual cards.
- **T21 — Cold Start:** "Pick 3 artists" onboarding to seed taste profiles for new users without history.

### Artist Profiles (T19)
- **Hero Header:** Clean minimal typographic header (Artist Name, Country/Genre, Play/Shuffle) without artificial listener counters or tag pill clutter.
- **Latest Release Spotlight:** Chronologically accurate spotlight card highlighting the artist's latest single, EP, or album side-by-side with Popular Top 5 tracks.
- **Discography Shelf:** Filterable releases (`All`, `Albums`, `Singles & EPs`) sorted chronologically from newest to oldest.
- **Fans Also Like:** Circular avatar recommendation shelf with instant profile prefetching.
- **About [Artist] Card:** Real biographical story from Last.fm and Wikipedia with inline "Read more" toggle and discography facts; automatically hidden if no bio is available.

---

