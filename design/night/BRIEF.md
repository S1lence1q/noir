# Night run brief

You are working on NOIR alone overnight, in the cloud. The user is asleep and will review everything in the morning. Do not wait for answers: decide, build, log, move on. Use the whole budget.

## The goal

NOIR should be insanely good. Not "Spotify-level": measured against the best of each thing.
- Spotify (search, home, artist pages, speed), Apple Music (editorial calm, typography, album pages, lyrics), Tidal (credits, quality), YouTube Music (finding anything), Plexamp / Roon (craft, the "feels expensive" details), SoundCloud (underground artists).
- For each area you touch, name in the log who does it best and what exactly NOIR lacks compared to them. Then close the gap.

## Rules (these still hold)

- Read `CLAUDE.md`, `design/HANDOFF.md` and the open items + decisions in `design/POLISH.md` first. Decisions 010 and 011 (artist identity from songs, Apple splits namesakes) are binding.
- Work only on branch `night/2026-12-08`. Commit each finished chunk with explicit paths, then `git push origin night/2026-12-08`. **Never push to `main`, never merge, never touch `.github/`.** (A push to main deploys the live site.)
- Before each commit: `npm run typecheck` and `npm run build`, and the node tests (`npm run test:charts`, `npm run test:playback`) when you touched that code. A chunk that fails stays uncommitted: fix it or drop it.
- Verify behaviour the best you can: run the dev server and drive it with a headless browser (Playwright/Chromium) if the environment allows; otherwise call the modules in node or write a small script. Say in the log what you could and could not verify. External APIs (Piped, Apple, Deezer) may be blocked from the cloud: then verify the logic with recorded/fake data.
- UI copy in `src/app/constants/strings.ts`, English, short, dry. Motion via `MOTION.*` + `withReducedMotion()`. Visual rules in `CLAUDE.md` (clean black, nothing jumps, no glassmorphism or decorative gradients).
- Keep the docs true (rules in `CLAUDE.md`): tick/add items in `design/POLISH.md`, update `PROJECT_STATE.md` §4 for screen changes, a short `design/decisions/NNN-*.md` for a direction choice.
- Phone/mobile support stays out of scope.
- Imperfect is fine. Something the user may not like is fine. Keep each idea in its own commit so it can be dropped alone.

## Order of work

1. **Search, finished.** Song rows ranked well for an artist query and a song query ("trim gucci trøje", "mas signaler"); tolerate typos and missing diacritics ("hvil i bass", "noah carter brune ojne"); albums that match; fast. Compare with Spotify and YouTube Music.
2. **Artist pages, clean.** No country/tags guessed from a name (MusicBrainz by name today, see POLISH); no namesake songs in Popular (Michael Williams' "Right Here Waiting" in Deezer 603678). Small Danish acts get a page that still feels full (releases, appears-on, fans also like) without guessing.
3. **Speed.** Measure: open search, open an artist, start a song, skip. Find what waits on what and cut it (prefetch, cache, parallel requests). Write numbers before/after in the log.
4. **Full audit, then fix.** Go through every screen as a demanding user comparing with the best apps above. Write the findings in `design/audit/AUDIT_2026-12-08.md`, then fix them, biggest first.
5. **Then your own ideas.** New things that would make NOIR stand out (the user loves data-generated heat/halftone graphics: that is NOIR's edge), better details, missing features. Pick, build, log, repeat until the budget runs out.

Allowed but as separate, droppable commits: a new nav icon set offered in the existing dev icon toggle (don't replace the current one); a written plan for Spotify import and accounts (`design/night/spotify-import.md`). Build Spotify import only if it works with no server and no secret keys.

## The log

Keep `design/night/LOG.md`, written for the user in short, plain **Danish** with no technical terms. Per chunk: what you made, why, what the best app does, what you checked, the commit. At the top, a "Kig på det her først" list of the 3–5 things most worth seeing, and a "Droppet" list with why. Commit the log with each chunk.

If a previous night run already wrote to the log, continue from where it stopped: don't redo its work.
