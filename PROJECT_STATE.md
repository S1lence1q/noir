# PROJECT_STATE — NOIR

> **Type:** State · **Status:** Current (update §4 in the same commit as any screen change) · **Reviewed:** 2026-10-06 · Doc map and upkeep rules: `design/README.md`.

*Last updated: 2026-10-06 (restructured; §4 now lists what exists, the changelog prose is archived)*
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

## 2. Core Design Rules & Principles (from Opus docs)

Defined in `design/01-principles.md`, `design/05-visual-language.md`, `design/08-craft.md`, and `design/HANDOFF.md`:

### Visual Language & Surfaces
1. **Clean black UI:** Base foundation is pure black. Tints are strictly **white-alpha on black** (`rgba(255,255,255, .04–.10)`). Opaque greys (`#111`, `#1a1a1a`) read as "off" and are forbidden.
2. **Floating surfaces:** `--noir-black` + `1px rgba(255,255,255, 0.12)` hairline + deep shadow (`.noir-menu`, `.noir-toast`, `.noir-search-palette`).
3. **No editorial style:** Editorial typography (giant numbers, cropped type, magazine layouts) = **NO**. UI type only.
4. **One graphic beat per screen:** Graphics only appear where they represent something (brand, what is playing, collection, data). Graphics sit next to or above content, never behind text.
5. **Color from context:** Base UI is black with off-white type. Color comes from artwork and sound identity, never from permanent SaaS marketing accents. Max one color world per cover; never gradients between worlds.

### Stability & Craft
1. **Nothing may jump:** Layouts must stay rock-solid when adding, removing, or loading items. Search fields must not move, lists must not shift under the cursor, headers must not flash.
2. **Animation matters:** No basic snap-fades. Shared-element cover flight between compact bar and canvas (`scene`), soft shuffle settle (blur/opacity ease-in), and panel entries.
3. **List separation:** Two similar-looking lists stacked = confusing. Always separate "what's in it" from "where to find more" (e.g. playlist side-panel pattern, charts without duplicate Top 10 lists).
4. **Tone of voice:** Short, dry, warm English. No exclamation marks, no marketing buzzwords. Buttons are verbs (**Add 10**, **Start radio**, **Clear**). All copy in `src/app/constants/strings.ts`.
5. **6 Mandatory states:** Every screen designs empty, loading (exact-shape skeletons, no list spinners), partial, error, offline, and done/success (toast with Undo).

---

## 3. Production & Build Health

- **Build Pipeline:** `npm run build` (`prefetch:charts` + `vite build`) completes cleanly in ~1.5 seconds.
- **Deployment:** Automated via `.github/workflows/deploy.yml` on push to `main` → https://noir.arkivet.xyz/.
- **Branch Status:** `main` clean and synchronized with `origin/main`.
- **Zero Costs:** Static build on GitHub Pages, direct CORS/JSONP APIs, local IndexedDB caching.

---

## 4. What exists (screens and systems)

*Source of truth for "what is built". Update it in the same commit that adds, removes or reshapes a screen. Finish work and bugs go in `design/POLISH.md`, not here.*

### Screens

| Screen | What it is |
|---|---|
| **Home** (`NoirHomeView`) | Built from *you*: greeting hero (time-of-day) with Continue, Jump back in, Your library, latest releases from artists you play, one daily "Because you play X" row, mix fan, artist circles. Cold start (`NoirColdStart`): pick artists to seed taste. |
| **Discover** (`NoirDiscoverView`) | Built from *the world*: Spotlight, chart cards (DK + Global → chart page), Moving now, Genres, more "Because you play" rows, Artists you might like. |
| **Library** (`NoirLibraryView`) | Collection grid (Favorites card, playlists, New playlist) with tabs Playlists · History · Your sound. Favorites and playlists are sub-pages with a back link. History is the play log grouped by day; Your sound = week/month stats, top artists/tracks, listening clock, streak, NOIR Replay story. |
| **Artist** (`NoirArtistView`) | Hero + Popular + Latest release + discography (filter) + Fans also like + About. Identity resolved before heavy loading (`services/artistIdentity`). Opens as a stacked detail overlay. |
| **Chart page / mix / album** | Detail overlays with generated cover, Play all, track list. |
| **Now Playing** (`NoirNowPlayingView`) | Cover flies from the bar (shared element). Lyrics stage mode (`L`), Next up as a right rail (`Q`), Soft Shuffle, Playing from…, Heat/Grain atmosphere. |
| **Compact bar** (`CompactPlayerBar`) | Cover, title, artist link, transport, scrubber, lyrics/queue toggles, inline volume, pending-song state. |
| **Search palette** (`NoirSearchPalette`) | ⌘K / `/`: artist card + songs, file upload, error/offline states. |
| **Settings** (`NoirSettingsView`) | Canvas page: Playback (crossfade, gapless, autoplay, lyrics timing), Graphics (Heat/Grain previews), Library (charts region, cache, clear history). |
| **Shortcuts map** | Playback / Now Playing / Go to, on the search palette's surface. |

### Systems

- **Playback:** `PlaybackEngine` + `usePlaybackCore` — YouTube iframe players + `<audio>`, A/B constant-power crossfade, gapless preload, session restore.
- **Music graph:** Deezer (JSONP on Pages) + Last.fm + Wikipedia + MusicBrainz, cached in IndexedDB (`services/musicGraph`). Search/stream metadata via public Piped instances (single live instance; see `design/POLISH.md`).
- **Taste & mixes:** `services/listening` (events, taste profile), `services/mixes`, `services/radio`, `services/discover`.
- **Lyrics:** lrclib first, then Apple Music (`services/lyrics`), 3 s length tolerance, plain text if no synced match.
- **Graphics:** dither covers, Heat/Grain "graphics theme", `NoirMark`; D1 in `POLISH.md` says when something is dithered.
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

- **Graphics theme everywhere:** Stats week hero and Artist hero only have the Heat look; give them a Grain version so the Settings choice means something on every screen.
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

Home mixes are a refined fan (`.noir-home-fan`, `.noir-home-fan-card`): a loose arc at rest, cards dealt in on mount (0.9 s, 80 ms stagger), and on hover the face of the card rises while neighbours step aside (CSS only, positions from `--i` / `--n`). The card itself never moves under the pointer, only `.noir-home-fan-face` inside it; moving the hit target made hover flicker in a loop (fixed, 0 flips measured with the pointer in a corner). Names only, no artist lines (unreadable at that size). Chosen over three other layouts tried 2026-10-02 (posters, banners, pills; source in commit `227eaa8d`, `NoirMixVariants.tsx`). Banners read as genre categories, so keep them for a future Discover/browse page; Discover's Genres list is deliberately quiet (see the comment in `NoirDiscoverView.tsx`), so revisit that rule first. Pills are saved for filters or the queue.
