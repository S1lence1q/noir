# PROJECT_STATE — NOIR

> **Type:** State · **Status:** Current (update §4 in the same commit as any screen change) · **Reviewed:** 2026-10-06 · Doc map and upkeep rules: `design/README.md`.

*Last updated: 2026-10-06 (design review built and archived: `design/archive/REVIEW_2026-10-06.md`)*
*Repository:* `S1lence1q/noir` · *Live Production:* https://noir.arkivet.xyz/

---

## 1. Product & North Star

**NOIR** is a desktop-grade browser music application.

- **North star:** A precise music application wrapped around expressive visual worlds.
- **Core balance:** Solid interface + atmospheric environment.
  - The interface is solid, grounded, application-grade.
  - The music is atmospheric, immersive, and expressive.
- **Visual material:** Grain (1-bit ordered dither, halftone, spray, film noise). Never smooth glow. Never glassmorphism. Never decorative JPEGs.
- **Constraints:** Personal project, browser-only (no Electron), $0.00 running costs, local-first.

---

## 2. Design rules

Not restated here (one place per kind of truth): taste and do/don't in `design/HANDOFF.md`, visual rules in `design/05-visual-language.md`, states/copy/motion in `design/08-craft.md`, binding decisions D1–D5 in `design/POLISH.md`.

---

## 3. Production & Build Health

- **Build Pipeline:** `npm run build` (`prefetch:charts` + `vite build`); runtime depends on Apple requests/retries. Chart deployment requirements and verification: [`design/CHARTS.md`](./design/CHARTS.md).
- **Deployment:** GitHub Pages via `.github/workflows/deploy.yml` → https://noir.arkivet.xyz/. Refresh operations: [`design/CHARTS.md`](./design/CHARTS.md).
- **Zero Costs:** Static build on GitHub Pages, direct CORS/JSONP APIs, local IndexedDB caching.

---

## 4. What exists (screens and systems)

*Source of truth for "what is built". Update it in the same commit that adds, removes or reshapes a screen. Finish work and bugs go in `design/POLISH.md`, not here.*

### Screens

| Screen | What it is |
|---|---|
| **Home** (`NoirHomeView`) | Built from *you*, in one fixed order: greeting hero (time-of-day greeting, the NOIR mark on the song's field) with Continue, Jump back in, Your library (last played first), one daily "Because you play X" row, Your mixes (a row of cards), latest releases from artists you play, artist circles. Shelves have hover edge buttons. Cold start (`NoirColdStart`): pick artists to seed taste. |
| **Discover** (`NoirDiscoverView`) | Built from *the world*: Spotlight (the biggest chart mover, else #1), chart cards (DK + Global → chart page), Climbing (real movement since the last day's snapshot, hidden until there is one), Genres, two "Because you play" rows around New from artists like yours, Artists you might like. |
| **Library** (`NoirLibraryView`) | Tabs Collection · History · Your sound. Collection: Favorites, playlists, saved albums, followed artists, New playlist (filters All · Playlists · Artists · Albums once anything besides playlists is saved; `utils/libraryStore.ts`). Favorites and playlists are sub-pages with a back link and the same header and columns (Sort: Custom (playlists only) / Recently added / Title / Artist; duration filled from listening; Date added — `NoirCollectionToolbar`, `utils/collectionSort.ts`); their cover flies from the card or sidebar thumb into the header and back (`NoirCoverFlight`). A playlist's Add songs panel gains a Suggested tab once it has a song. History is the play log grouped by day, each day playable as a queue in the order you heard it; Your sound = week/month stats, top artists (portraits) / tracks, listening clock, Your year (the last 365 days as a halftone calendar, hover names a day), streak, NOIR Replay story (last month; in December and January the whole year). |
| **Artist** (`NoirArtistView`) | Hero (play, shuffle, radio, Follow; meta line ends with your own "N plays since Month", then "Not this artist?" when Apple has several artists by that name: it opens the namesake picker and the pick sticks) + Popular + Latest release + discography (filter, without the Latest release) + Appears on (other artists' releases its songs credit it on, Deezer top list) + Worked with (artists credited on its own songs; a tap opens them with the shared song as proof) + Fans also like (Deezer related by id only) + You and {artist} (your weeks with them as a halftone strip, from 5 listens) + About. No country/tags from a name search. Identity resolved before heavy loading (`services/artistIdentity`): with a proven Apple id, Popular and releases come from Apple (`musicGraph/apple.ts`, decision 011), else from the Deezer id. The portrait keeps its skeleton until lookup/image resolution finishes, independently of the page reveal deadline. Opens as a stacked detail overlay. |
| **Chart page / mix / album** | Detail overlays with generated cover (albums: real cover), Play all, Save (albums) or Save as playlist (mixes, genres, charts), track list. Albums also: runtime, per-song durations, the artist name as a link, release date + label footer, More by {artist}. |
| **Now Playing** (`NoirNowPlayingView`) | Cover flies from the bar (shared element). Lyrics stage mode (`L`) holds while loading; a song with no lyrics gives one readable notice, a symbol returning to the lyrics button and a calm cover return, remembering the choice for the next available song. Next up as a right rail (`Q`), Soft Shuffle, Playing from…, Heat/Grain atmosphere. |
| **Compact bar** (`CompactPlayerBar`) | Cover, title, artist link, transport, scrubber, lyrics/queue toggles, inline volume, pending-song state. |
| **Search palette** (`NoirSearchPalette`) | ⌘K / `/`: groups In your library (instant, local: Favorites, playlists, saved albums, followed artists, your songs — `utils/librarySearch.ts`) · Top result (a song, when the query names an artist and one of their songs) · Artist (first when you typed its whole name; typos and missing æ/ø/å tolerated, `utils/api/searchMatch.ts`) · Songs · Albums (Deezer, only those the query names; opens the album page). Empty: Recent searches (what you picked from search: artists, songs, albums; ✕ removes one; `utils/recentSearches.ts`), then Recently played. File upload, error/offline states. |
| **Settings** (`NoirSettingsView`) | Canvas page: Playback (crossfade, gapless, autoplay, lyrics timing), Graphics (Heat/Grain previews), Library (charts region, Export / Import library, cache, clear history). Export is one `noir-library-YYYY-MM-DD.json` (`services/libraryBackup.ts`); import only merges. Import from Spotify reads Spotify's data-export zip (`services/spotifyImport.ts`, see `design/night/spotify-import.md`). |
| **Shortcuts map** | Playback / Now Playing / Go to, on the search palette's surface. |

### Systems

- **Playback:** `PlaybackEngine` + `usePlaybackCore` — YouTube iframe players + `<audio>`, A/B constant-power crossfade, gapless preload, session restore.
- **Music graph:** Deezer (JSONP on Pages) + Last.fm + Wikipedia + MusicBrainz, cached in IndexedDB (`services/musicGraph`). Search/stream metadata via public Piped instances (single live instance; see `design/POLISH.md`).
- **Taste & mixes:** `services/listening` (events, taste profile), `services/mixes`, `services/radio`, `services/discover`.
- **Lyrics:** lrclib first, then Apple Music (`services/lyrics`), 3 s length tolerance, plain text if no synced match.
- **Graphics:** mix symbols, playlist creatures, `NoirMark`; the Heat/Grain theme sets the material of each hero's own object ([decision 006](design/decisions/006-theme-is-material.md)); D1 in `POLISH.md` says when something is dithered.
- **Type safety:** `npm run typecheck` (strict). `vite build` does not type-check.

---

## 5. Architecture & Key Files Directory

```text
src/
├── app/
│   ├── components/
│   │   ├── PlaybackEngine.tsx        # Hidden audio engine (A/B audio, YouTube players)
│   │   ├── shell/noir/               # Core NOIR UI components
│   │   │   ├── NoirArtistView.tsx    # Artist profile view
│   │   │   ├── NoirNowPlayingView.tsx# Fullscreen canvas player
│   │   │   ├── NoirHomeShelf.tsx     # Horizontal scroll shelf
│   │   │   ├── NoirRankedSongRow.tsx # Song row component
│   │   │   ├── NoirDitherCover.tsx   # Grain cover generator
│   │   │   ├── NoirSearchPalette.tsx # ⌘K search modal
│   │   │   ├── NoirToast.tsx         # Global toast system
│   │   │   └── NoirMark.tsx          # Asterisk brand mark
│   │   ├── LandingPage.tsx           # Shell container & view router
│   │   └── NoirSongMenu.tsx          # Shared context menu
│   ├── services/
│   │   ├── musicGraph/               # Deezer, Last.fm & Wikipedia graph
│   │   │   ├── deezer.ts             # Deezer REST & JSONP client
│   │   │   ├── lastfm.ts             # Last.fm audioscrobbler client
│   │   │   ├── wikipedia.ts          # Wikipedia REST summary client
│   │   │   └── cache.ts              # Local IndexedDB graph cache
│   │   └── artistIdentity/           # Disambiguation & portrait resolution
│   ├── hooks/
│   │   ├── usePlaybackCore.ts        # Audio player state machine
│   │   ├── useSearchLogic.ts         # Search, history & artist profiles
│   │   ├── useListeningRecorder.ts   # Records plays (events store lives in services/listening/)
│   │   └── useLyrics.ts              # Lyrics fetch (lrclib → Apple Music) + sync
│   ├── constants/
│   │   └── strings.ts                # Centralized UI text strings
│   ├── utils/
│   │   ├── ditherCover.ts            # Dither shaders & color palettes
│   │   └── motionPresets.ts          # Spring & transition tokens
│   └── styles/
│       └── noir-shell.css            # NOIR CSS design tokens & layouts
├── design/
│   ├── README.md                     # Doc map + status of every doc
│   ├── HANDOFF.md                    # Start here: rules, taste, do/don't
│   ├── POLISH.md                     # What is left (single punch list) + binding decisions D1–D5
│   ├── 05-visual-language.md         # Visual rules & surface tokens
│   ├── 08-craft.md                   # States, copy, motion checklist
│   └── archive/                      # Historical snapshots (tickets, old audits)
├── CLAUDE.md                         # Rules every agent session loads
└── README.md                         # Public GitHub presentation
```

---

## 6. Open work

All open work, bugs and finish items: **`design/POLISH.md`** (single punch list, binding decisions D1–D5, the last audit).
Ideas worth keeping, not scheduled:

- **Taste portrait:** your taste as one halftone/heat image (genres + top artists shape a field in their colours), possibly on Your sound. Data-made graphic, NOIR's signature.
- **Sleep timer:** only without UI noise (a quiet entry in the player menu).
- **Rediscover hero** (History): a song played often but not heard for 3+ weeks. Dropped: too little history to show.
- **Mix banners / pills:** saved for a future browse page and for filters/queue (source: commit `227eaa8d`).
- Keyboard navigation across Home shelves.

The earlier long changelog paragraph of this section is archived in `design/archive/PROJECT_STATE-changelog-2026-10-02.md`.

---

## 7. Working Rules for Agents

(The same rules, short form, load automatically from `CLAUDE.md`.)

1. **Typecheck + build before committing:** `npm run typecheck` and `npm run build`. Commit after each verified chunk, with explicit paths. Never push unless the user says so.
2. **Stage explicit paths**, not `src/` wholesale (habit from when two original images sat untracked there).
3. **No UI copy outside `strings.ts`.**
4. **Motion tokens only:** `MOTION.tap / exit / panel / scene / settle` from `motionPresets.ts`, wrapped with `withReducedMotion()`.
5. **No visual noise:** clean black, white-alpha tints, grain/dither only where it represents data. No decorative gradients, pill badges, fake counts.
6. **Verify in the browser** (:5173), with the pane **fronted** (`visibilityState` visible) before any timing or screenshot; a hidden pane throttles animations.
7. **Debugging across a reload:** write a trace to `sessionStorage` (the console is cleared by a reload).
8. **Dead code scans:** a name or CSS class is dead only if no source file mentions it, including as a prefix of a template string.
9. **Docs stay true:** see the upkeep rules in `design/README.md`. Update `PROJECT_STATE.md` §4 when a screen changes, `design/POLISH.md` when something is fixed or found.
10. **Language:** talk to the user in Danish; all in-app copy in English.

---

## 8. Decisions that still bind (from earlier rounds)

**Home vs Discover (decided 2026-10-02):** Home = built from you (your history, your artists: Jump back in, your artists, latest from your artists, your mixes, library, plus one "Because you play X" row picked daily). Discover = built from the world (charts, genres, artists like yours, new from artists like yours, the other "Because you play" rows). Familiarity does not decide it; what the content is built from does. Discover no longer repeats "New from artists you play". `loadBecauseRows` / `dailyBecauseIndex` in `discoverFeed.ts`; `NoirTrackCard` is the shared song card. Mixes and Discover genres merge tags that share a symbol ("danish" + "denmark"); daily mix cache key bumped to v5.

Home mixes are a row of cards (`.noir-home-fan-card` in the shared `NoirHomeShelf`): 168 × 224, the same column width and gap as every other Home shelf, dealt in by the shelf's reveal. The card never lifts; on hover its symbol makes one gesture that fits it (bolt flickers, heart beats, flag flutters, chain/moon/leaf tilt, sparkle twinkles, others turn — CSS `noir-symbol-*`). Clicking flies the cover into the mix page's header (`NoirCoverFlight`, clipped like the hero clips it). Until 2026-10-06 they were a fanned hand (chosen 2026-10-02 over posters, banners and pills; source in commit `227eaa8d`); see `design/decisions/008-mixes-row.md` for why it went.
