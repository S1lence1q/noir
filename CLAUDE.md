# NOIR — rules for every session

Browser music app (React 18 + Vite + TypeScript, motion, Tailwind v4). Live: https://noir.arkivet.xyz/ · dev: `npm run dev` → http://localhost:5173 (usually already running).

## Before you work

1. Read `design/HANDOFF.md` (rules, taste, do/don't) and the part of `design/POLISH.md` that matters (open items + binding decisions D1–D5).
2. Not sure a document is current? `design/README.md` has a status table. Anything under `design/archive/` is history, never current.

## Working rules

- **Typecheck + build before committing:** `npm run typecheck` and `npm run build`. (`vite build` does not type-check.)
- **Commit each verified chunk with explicit paths** (never `git add -A` / `src/` wholesale). **Never push** unless the user says so.
- **All UI copy in `src/app/constants/strings.ts`**, English, short and dry, no exclamation marks.
- **Motion:** `MOTION.*` tokens from `src/app/utils/motionPresets.ts`, wrapped with `withReducedMotion()`.
- **Visual:** clean black, white-alpha tints, grain/dither only where it represents data. No glassmorphism, opaque greys, editorial type, or decorative gradients. Nothing may jump.
- **Verify UI in the browser.** Front the pane and check `document.visibilityState` first: a hidden pane throttles animations and gives false "slow/blank" results. Measure motion by sampling in JS; screenshots are too slow for < 600 ms.
- **Artist identity:** a song proves the Deezer artist id; never resolve an artist (or its Popular/discography/bio) from a name alone. See `design/decisions/010-artist-identity-from-songs.md`.
- **Ambition:** NOIR is measured against the best app for each thing (Spotify, Apple Music, Tidal, YouTube Music, Plexamp/Roon, SoundCloud), not against a short punch list. Never call it "nearly done".
- The user speaks Danish → answer in Danish. When something "feels off", assume a real problem and find the cause. When several options are good, decide and say why.

## Keep the docs true (non-negotiable)

- Added/removed/reshaped a screen → update `PROJECT_STATE.md` §4 **in the same commit**.
- Fixed or found something → tick or add it in `design/POLISH.md` in the same commit.
- Decided something about direction → a short `design/decisions/NNN-*.md`.
- A doc you read turns out to be wrong → fix it or move it to `design/archive/` (with the `ARCHIVED` banner) **in that turn**. Full rules: `design/README.md` → "Upkeep rules".
- Don't describe the same fact in two places; link instead.

## Out of scope unless the user raises it

Phone/mobile support, lyrics coverage (done as far as feasible), a Cloudflare proxy / YouTube Data API for streams (decided: leave the single Piped instance until it dies).
