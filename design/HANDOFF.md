# NOIR — Handoff

> **Type:** Rules · **Status:** Current · **Reviewed:** 2026-10-06 (re-checked after batches 11–12, Now Playing hand-off, motion-check) · Rewritten 2026-10-06: the old "what is done / next" lists are gone (see `PROJECT_STATE.md` §4 and `POLISH.md`).

**Read this first in a new chat.** Then, depending on the job:

- **Building or fixing something:** `POLISH.md` (what is open + binding decisions D1–D5) → `05-visual-language.md` → `08-craft.md`.
- **Reviewing / directing design:** also `REVIEW_BRIEF.md`.
- **Wondering whether a doc is current:** `design/README.md` (status table + upkeep rules). Anything under `archive/` is history.

## Product

**NOIR** is its own music application, not an Elva redesign. The former `Elva-redesign` folder name is historical; any remaining Elva names in migration code or unused packaging are technical leftovers, not the product identity. Do not put "Elva" in chrome.

**North star:** a precise music app wrapped around expressive visual worlds. Clean black UI; graphic objects made of grain, generated from the music itself. Aiming for Spotify-level Home/Discover (personal, alive), not just a player + a chart.

**Constraints:** personal project, **browser only** (no Electron build in use), zero running costs, local-first.

## How we work

- The user speaks Danish; answer in Danish. UI copy is English.
- **Opus leads design and makes the call** (graphics, animation, UX-heavy screens); decide, don't list options. Smaller models get tightly specced, mechanical tasks.
- **Verify in the browser** (`localhost:5173`, usually already running). Front the pane and check `document.visibilityState` before measuring or taking screenshots — a hidden pane throttles animations and produces false "slow/blank" findings. Measure motion by sampling in JS, not by screenshot.
- **Motion in a browser that can't be throttled:** `node scripts/motion-check.mjs [library-export.json] [scenario…]` drives headless Chrome (no dependencies) and writes frames + per-frame rects/opacity to `motion-out/` (scenarios: np-open, np-close, np-to-artist, artist-load, skeleton; layout shifts: shifts-home/-discover/-library/-cold; `timeline-home/-discover/-library/-search/-artist/-mix/-cold` and `shifts-artist/-mix` cover the other pages; `cold-start` records the first-run screen; `timeline-*` lists when each section appears and where; `eval` runs `NOIR_EVAL` JS). Use it instead of the Claude browser pane for anything timed.
- `npm run typecheck` and `npm run build` before every commit; commit each verified chunk with **explicit paths**; **never push** unless the user says so.
- When something "feels off", assume a real problem and find the cause.

## User taste learned (honor these)

- **Clean** above all. Editorial style (giant numbers, cropped type, magazine layouts) = no.
- **Nothing may jump.** Layout must stay stable when adding/removing things (search fields must not move, lists must not shift under the cursor, headers must not flash).
- **Animation matters a lot.** "Basic" fades aren't enough; use springs, staggers, shared-element motion (see Now Playing cover flight, playlist entrance, fly-to-list). User called the Now Playing cover flight "perfect" — use it as the bar. Queue **Shuffle** = Soft settle (opacity/blur ease in from sharp, not snap-on blur) + icon spin.
- Surfaces: black + white-alpha tints, floating = black + 12% hairline. Opaque greys read as "off" (see `05-visual-language.md` → UI surfaces).
- Now Playing **artwork gradient atmosphere is wanted** (user-approved) — don't remove it.
- Two similar-looking lists stacked = confusing. Separate "what's in it" from "where to find more" (playlist side panel pattern). **Discover:** Charts cards only — no duplicate Top 10 list under the same chart.
- Favorites has its own fixed cover (ember + spray asterisk) — recognizable everywhere.
- Suggestions are fine but must not be intrusive or always in the way.
- **Similar artists** do **not** live permanently under the NP title block (parked; revisit artist-page / on-demand).
- Closing NP: fade title/queue/atmosphere immediately (`useIsPresent`); keep cover flight slot intact (no CSS transform/filter on `layoutId="np-cover"`; AppShell exit opacity stays 1). The Now Playing copy of the cover fades in 0.14 s so one cover flies, not two. **Exception — a page opened from NP** (artist, queue source): `nowPlayingHandoff` in `AppShell` fades the whole NP layer in 0.14 s with no flight, and the page is there at once (`markDetailHandoff` in `NoirDetailOverlay`).

### Graphics taste (learned by trial and rejection, 2026-09-30 → 10-02)

- **What works:** ONE simple bold shape on a flat colour field with grain, readable at 22 px (the playlist creature, the Favorites asterisk, the seed sign on first run). Data-made graphics that mean something: Your sound's heat week and halftone listening clock ("something others don't have").
- **What was rejected:** multi-part "scenes" (24 h heat line as hero, 3D plate wave, dither ribbon, halftone river, glow strands); a palette-colour "plate" or halftone bloom behind a real cover on Now Playing (it stays dark, led by the cover); borrowing one surface's graphic for another ("stolen" — each surface gets its own object); banners for mixes (read as a whole category, saved for a future browse page); six saturated squares in a row ("loud").
- **Home:** calm, ONE big graphic beat (the hero); richness comes from real cover art, not more generated graphics. **Motion is slow and soft**; fast or jumpy animation was rejected. Hover motion goes on an inner element, never the hit target (moving it made hover flicker).
- **Decisions:** when several options are good, the user wants a decision with a reason, not another list.

## Do / don't

**Do:** `--noir-*` tokens; `MOTION` tokens (`tap`, `exit`, `panel`, `scene`, `reveal`, `swap`, `pop`, `tuck`, `settle`, `stagger()`) + `withReducedMotion`; copy in `strings.ts`; toasts with Undo for reversible actions; one graphic beat per screen; keep `PlaybackEngine` mounted (audio engine).

**Don't:** glassmorphism/backdrop blur (the only blur left is the sidebar and queue over Grain Now Playing, decision 001); opaque grey surfaces; editorial type; paste JPEG graphics; text printed on covers; AnimatePresence exit-waits around shared-layout elements (caused a double title); `overflow: hidden` on ancestors of flying elements (clipped the cover flight); fade the whole NP layer on exit (kills cover flight — fade chrome only).

## Key files

| Area | Path |
|------|------|
| Shell | `src/app/components/shell/AppShell.tsx`, `AppSidebar.tsx`, `CompactPlayerBar.tsx` |
| Views | `src/app/components/shell/noir/*` (Home, Discover, Library, UserPlaylistPage, PlaylistView, ArtistView, NowPlaying, Settings, SearchPalette) |
| Graphics | `NoirDitherCover.tsx`, `NoirFavoritesCover.tsx`, `NoirMark.tsx`, `utils/ditherCover.ts` |
| Feedback | `NoirToast.tsx` (`noirToast`), `utils/hudUtils.ts` (legacy forwarder) |
| Data | `utils/playlistStore.ts`, `utils/noirStorage.ts`, `utils/localTrackStorage.ts`, `services/listening/*`, `services/musicGraph/*`, `services/discover/discoverFeed.ts`, `services/mixes/dailyMixes.ts`, `services/radio/buildRadio.ts`, `services/artistIdentity/*` |
| Lyrics | `hooks/useLyrics.ts`, `utils/lyricsUtils.ts`, `shell/noir/NoirLyricsColumn.tsx` (beside cover in NP) |
| Stats / Replay | `services/listening/statsSummary.ts`, `shell/noir/NoirStatsView.tsx`, `NoirReplayStory.tsx` (Library → Your sound) |
| Tokens / motion / copy | `src/styles/noir-shell.css`, `utils/motionPresets.ts`, `constants/strings.ts` |
| Orchestration | `src/app/App.tsx` (listens to `noir-open-favorites`, `noir-open-playlist`, `elva-open-search-palette`) |
| Hidden audio engine | `src/app/components/PlaybackEngine.tsx` + `hooks/usePlaybackCore.ts` |

## State names (legacy, still in code)

`landing` = shell · `nowPlayingOpen` = expanded player in canvas · tabs: `search` (Home), `discover`, `myhub` (Library), `settings`.

## Deploy

**Deploy:** GitHub Pages via `.github/workflows/deploy.yml` → live at https://noir.arkivet.xyz/ (repo `S1lence1q/noir`). Needs repo secret `VITE_LASTFM_API_KEY` (optional `VITE_YOUTUBE_API_KEY`). **Elva** is frozen at `S1lence1q/elva` → https://elva.arkivet.xyz/ (pre-NOIR). Do not push NOIR work to `elva`. Charts on Pages: build-time snapshots; refresh schedule, deployment gate and long-break recovery in [CHARTS.md](./CHARTS.md). Deezer on Pages: JSONP (Vite `/deezer` proxy is dev-only).

## Standing user decisions

Shell-first · Settings is a canvas page · no accent-color setting · expand never leaves NOIR · artist identity correctness before cleverness ([004](./decisions/004-artist-profile.md)) · Similar not in NP title block · Discover Charts without duplicate ranked lists · Soft shuffle for queue.
