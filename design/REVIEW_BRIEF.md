# Full design review — kick-off brief

> **Type:** Brief · **Status:** Current · **Written:** 2026-10-06 · For a fresh chat running the big review. Re-check the "state of the app" section against `PROJECT_STATE.md` §4 if it is more than a few weeks old.

## Who and how

- **Run this on Opus (or Fable) at *high* reasoning, in a new chat.** It is a judgement task across many screens; deep reasoning on single details is wasted.
- **Review mode: look, judge, decide. Do not change code.** The output is a written, ranked plan. Implementation happens afterwards in separate, smaller chats (Sonnet, medium).
- Talk to the user in **Danish**; write the review document in **English** (like the other design docs).
- The user wants **decisions, not option lists**: for each finding say what to do and why. Where two good options exist, pick one.

## What to read first (in this order)

1. `CLAUDE.md` and `design/HANDOFF.md` — rules and learned taste.
2. `design/README.md` — which docs are current. **Treat `design/archive/` as history; do not review the app against it** (e.g. `09-surface-audit` describes screens that have since been redone).
3. `design/POLISH.md` — binding decisions **D1–D5**, what is already finished, and the 2026-10-04 audit (so you do not re-report solved things).
4. `design/05-visual-language.md` and `design/08-craft.md` — the standard you judge against.
5. `PROJECT_STATE.md` §4 — what screens exist.
6. Skim `design/decisions/` (esp. 003 graphics phase, 005 no Now-Playing wave) — these are things already tried and rejected.

## The goal

NOIR: *a precise music application wrapped around expressive visual worlds.* Clean black UI, grain/dither/heat graphics **generated from the user's music**, solid app chrome, atmospheric content. Ambition: Spotify-level Home/Discover (personal and alive) with a signature look that other apps don't have.

Find out, screen by screen and across the whole product:

1. **What can be better** (quality, polish, consistency, clarity).
2. **What should be extended** (features or sections that are missing or thin).
3. **What should look nicer** (layout, hierarchy, spacing, typography, colour).
4. **Where graphics are missing** — places that would earn a data-made NOIR graphic (heat, halftone, dither, the one-bold-shape-on-flat-field style) and places that have graphics that should go.
5. **Where animation should be better** (or quieter) — against the motion vocabulary in `utils/motionPresets.ts` and "slow and soft".
6. **Where the flow is weak** — navigation, how you get from A to B, dead ends, redundant steps, discoverability, first-run, empty/error/loading states.

## State of the app (so you know what to open)

Screens: Home, Discover, chart/mix/album pages, Library (Playlists · History · Your sound; Favorites and playlist sub-pages), Artist page, Now Playing (lyrics stage, Next up rail), compact bar, search palette (⌘K), Settings, shortcuts map, cold-start picker. Details in `PROJECT_STATE.md` §4.

Recently changed — do not report as new bugs: tab switches take ~140 ms (earlier "1.5 s" was a hidden-pane artefact); Discover genres no longer show artist names; the player bar's buttons were split (title / cover / artist); a namesake artist (MAS) now resolves correctly.

## How to look

- **Front the browser pane and confirm `document.visibilityState === 'visible'` before every screenshot or timing.** A hidden pane freezes animations and shows blank pages after clicks.
- App: `http://localhost:5173` (the user's profile: real history, favorites, a playlist). **Cold start / empty states:** open `http://anything.localhost:5173` (a different origin = empty storage; `127.0.0.1` is refused). Live site: https://noir.arkivet.xyz/.
- **Viewport: desktop only** (1440×900, plus 1024 wide for the narrow-window behaviour). **Skip phone/mobile** entirely — the user does not want it.
- Capture each screen in the states that matter: empty / cold, loading, normal, long-content, error/offline where reachable.
- Measure motion by sampling in JS (`getComputedStyle`, `Element.animate`), not by screenshot.
- Network: only one public Piped instance is alive, so search/artist loads can be slow or fail. That is known and accepted; judge the *design of the loading and error states*, not the backend.

## Out of scope

Phone support · lyrics coverage (done as far as feasible) · replacing the stream backend · Cloudflare proxy / YouTube Data API · anything under `electron/`.

## What to produce

Write **`design/REVIEW_<YYYY-MM-DD>.md`** (English), structured as:

1. **Verdict in ten lines:** what is strong, what is weakest, the one thing to do first.
2. **Cross-cutting themes** (e.g. consistency of headings/hierarchy, graphics strategy, motion language, navigation model) — each with a recommendation.
3. **Per-screen findings.** For every screen, a short table: *finding · lens (better / extend / nicer / graphic / animation / flow) · severity (🔴🟡⚪) · effort (S/M/L) · proposed change*. Reference the exact surface/component.
4. **Graphics map:** a list of surfaces → what graphic (if any) they should carry, following D1 and the graphics taste in `HANDOFF.md` (one object + flat field + grain; don't borrow another surface's graphic).
5. **Motion audit:** where animation is missing, too fast, too loud, or inconsistent, with concrete token/duration suggestions.
6. **Flow map:** the main journeys (first run → first song; find a song; browse an artist; build a playlist; resume yesterday's music) with the friction points.
7. **Ranked plan:** top 10–15 items in the order to build them, each sized and tagged for Opus (visual/hard) vs Sonnet (mechanical), grouped into batches that fit one chat each.
8. **Doc upkeep:** any doc in `design/` you found stale while reviewing — fix or archive it (see `design/README.md` upkeep rules).

Then add the actionable items to `design/POLISH.md` (new "Review <date>" section, unticked) so there is still **one** punch list. Do not leave findings only in the review file.

## Rules while reviewing

- Judge against *our* rules (D1–D5, `05`, `08`), not generic taste; if a rule itself looks wrong, say so and propose a change as a decision.
- Don't re-propose things already rejected (see "Graphics taste" in `HANDOFF.md` and `decisions/`).
- Say plainly what you did not see or could not verify.
- Commit the review and doc changes with explicit paths; never push.
