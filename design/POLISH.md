# POLISH — the single punch list

> **Type:** State + Rules · **Status:** Current (kept true on every fix) · **Reviewed:** restart plan 2026-11-03; earlier audits retain their original dates

*Owner: Opus (creative direction). Last updated: 2026-11-03.*
Single source of truth for "not done yet". Tickets are for features; this is for finish.
Severity: 🔴 broken · 🟡 feels off · ⚪ finish. Check a box only when the surface meets the Definition of Done.

## Next up
**Now: Step 3a (lyrics) is verified locally; the follow-up fix is not pushed. Artist portraits are next, then the remaining step 3 checks one at a time.**

### Restart plan 2026-11-03

1. **Done — project folder renamed to `Noir`.** This session is running from the renamed folder; Git is intact. Noir is its own product; the old folder name is historical.
2. **Done — Discover charts restored and verified on live (2026-11-03).** Root cause confirmed in [the production deploy on 2026-10-18](https://github.com/S1lence1q/noir/actions/runs/39133568762): five Apple requests timed out; only AU/GB/DE/JP/FR were uploaded, leaving DK/US/CA/NO/SE missing. The script accepted that incomplete build. Fixed: bounded concurrency, five attempts per region (30-second timeout), validated last-known-good fallback and a complete ten-region deployment gate. The first two rollout attempts were correctly blocked at 8/10 and 9/10, prompting the larger retry budget. [The successful production deploy](https://github.com/S1lence1q/noir/actions/runs/41621944336) runs commit `71f14628`; eight tests, typecheck and build passed, with fresh Apple feeds for all ten regions. Live check: all ten chart URLs return HTTP 200 and validate as 20 tracks; visible browser shows DK + Global cards and both 20-song detail pages, no chart warnings. Screenshot: `motion-out/charts/live-discover.jpg` (local, Git-ignored). The daily workflow is active; schedule, deployment gate and the 60-day GitHub inactivity limitation are documented in [CHARTS.md](./CHARTS.md). Existing Vite large-chunk warning remains.
3. **In progress — verify the final 2026-10-06 changes in the browser.** Lyrics transitions are verified locally (follow-up below, not deployed); artist portraits are next. Focus on lyrics transitions, artist portraits, search loading, song-change motion, Follow/Save and queue insertion. Fix reproducible issues and reconcile the older open items below with the current app.

The six-point "Plan 2026-10-06" below records implemented work and verification gaps, rather than six untouched tasks. Mobile support and expanding lyrics coverage remain outside this restart plan.

The **Review 2026-10-06** batches are all built (reasoning archived in `archive/REVIEW_2026-10-06.md`). Open: three small items under **Audit 2026-10-04** below (the fourth, the stream backend, is parked). Next big pass: start from `REVIEW_BRIEF.md`.
Parked, not scheduled:
- Pause the old song the moment a new one is tapped — measured 2026-10-05: old song plays ~1.5 s, ~1 s gap, then the new one. A pause would fight the keep-alive watchdog in `usePlaybackCore`; revisit only if stream resolution gets slow again.
- Identity: two-name duos not on the `SINGLE_ACTS` list still split ("Andy & Lucas") — resolve against the graph instead of a list.
Motion vocabulary lives in `utils/motionPresets.ts` (`MOTION.tap/exit/panel/scene/settle` + the doc comment) and `utils/actionMotion.ts` (fly-to-queue, favorite burst).

### Review 2026-10-06 (full design review — reasoning and per-screen tables in `archive/REVIEW_2026-10-06.md`; all built 2026-10-06)
Batches in build order; each fits one chat. (S/M/L = effort · Opus/Sonnet = who builds it.)

**1 · Correctness** (S, Sonnet)
- [x] 🔴 Sidebar keeps a playlist `aria-current="page"` on Home/Discover/Settings after you visited it: `App.tsx:1599` passes `libraryOpenPlaylistId` regardless of tab. Pass it only when `activeTab === 'myhub'` and no overlay is open.
- [x] 🔴 Discover Spotlight at 1024 px: copy column is 0 px wide (title, Play, Open invisible). Below 1200 px stack Spotlight full width with the two chart rows under it.
- [x] 🟡 History day headings use the browser locale ("søndag"): `NoirHistoryView.tsx:33–34` → `'en-GB'`; check `favoriteUtils.ts:71` too.
- [x] ⚪ Cold start: disabled "Start listening" is full white; disabled = white-alpha .1 fill, tertiary text.
- [x] 🔴 Wrong recording: on the live site a cold-start station played an AI/impostor version of Drake's "One Dance" (user, 2026-10-06). Checked: the real video (`4IbRT6Vfl_U`, uploader "Drake") is the top Piped result; an impostor channel "Drakee" ("One Dance", 174 s) also answers, and `artistMatchesExpected` in `utils/chartPlaybackUtils.ts` matches by substring (`"drakee".includes("drake")`), so impostor uploaders pass the artist check. First log which video id the station played (sessionStorage trace) to confirm the path, then require a whole-word artist match (or uploader = artist / "- Topic" / VEVO) before a candidate can win. *Done: whole-word match (`containsPhrase`, `4bfd4b2d`); the last-resort title-only accept now also needs the artist (it let an impostor in when the real upload was missing from the results). Not done: the trace.*
- [x] 🟡 A wrong recording sticks forever: `persistResolvedVideoId` (`App.tsx:524`) stores the id in `noir_resolved_video_ids` **and** patches it into favorites/playlists, and Settings › Clear cached data doesn't touch it. Add **Wrong version?** to the shared song menu (re-resolve excluding the current id, update the stored id everywhere, toast with Undo) — 08's "Try another match" — and let Clear cached data also clear `noir_resolved_video_ids`. Don't use the Deezer length as the tie-breaker: Deezer says 174 s, the real YouTube upload is 227 s, which would favour the impostor. *Done: song menu › Wrong version? (non-local songs) re-resolves excluding the current and previously rejected ids (`noir_rejected_video_ids`), patches queue/favorites/playlists/recent/resolved map, switches playback if it is the current song, toast with Undo; Clear cached data clears both id keys.*

**2 · Playing state everywhere** (M, Sonnet)
- [x] 🟡 Mark the playing row on artist Popular, Favorites, user playlists, History, Jump back in and search results (only chart/mix/album pages do today); hero play buttons (artist, Favorites, playlist) show pause when their collection is the `queueSource`. *Done: `NoirNowPlayingContext` (App provides the loaded song, running state and `queueSource`); `NoirSongRow`/`NoirRankedSongRow` mark themselves, paused = still bars; palette results get bars over the cover; hero play buttons (artist, Favorites, user playlist, chart/mix/album) show pause and toggle when they are the `queueSource`. Artist Popular now uses the calm list. Jump back in needs nothing: it hides the loaded song by design (the hero shows it). Follow-up (Opus, review): the context value is memoised (App re-renders every playback tick, so every row re-rendered ~4×/s); Favorites rows now play Favorites from that row (they played the one song alone, so the hero never showed pause).*

**3 · Back works + one header** (M, Opus)
- [x] 🔴 Browser Back (mouse button, swipe) leaves NOIR and stops playback: push a history entry per tab / overlay / Library sub-page / Now Playing, walk back on `popstate`. *Done: `hooks/useNavigationHistory.ts` — one entry per settled navigation state (tab, Now Playing, artist overlay, mix/chart overlay, Library sub-page incl. History / Your sound), snapshots in memory, nothing in the URL. Updates within 80 ms collapse; states on the way during a restore are ignored; an artist renamed by identity resolution within 1.5 s replaces its entry. Verified: 7 steps back and forward land exactly (incl. artist overlay), Back closes Now Playing, artist → fan-also-like → Back returns to the first artist. Not done: the first entry is not guarded — Back from the first page still leaves the site (Chrome skips history entries added without a user gesture, so a guard can't be relied on).*
- [x] 🟡 One page header: title only (Library's subtitle dropped), same top offset (Discover, Library, Settings titles all at y 24); back link in one spot on every page — on the content edge, on the title line (x 308 / y 24, `noir-back-link`) — naming its destination ("← Discover", "← Favorites", an artist under a mix; `pageLabel` from App); detail overlays show their title centred in the header only after the hero has scrolled out (`MOTION.panel`). *Decided while building: the content edge, not the old overlay-header corner — the arrow then lines up with every page title. Nav labels now come from `strings.nav`.*

**4 · Own object, two materials** (L, Opus) — `decisions/006-theme-is-material.md`
- [x] 🟡 Rule: the Heat/Grain theme changes the material, never the object. Home hero Grain = the spray mark as dither on the song's field (not the cover as grain). *Done (`utils/markDither.ts`). The dithered mark turns like the spray one (48 s a turn, only while playing): `TurningDitherMark` in `NoirHomeHero` redraws it in ¼° steps so the cells stay square — measured ~30 redraws/s while playing, still on pause. Also: hero fields no longer use Ember — an asterisk on Ember read as the Favorites cover.*
- [x] 🟡 History hero gets its own object: a play-count form, Heat and Grain. No more cover grain / smooth pink gradient. *Done: the existing heat ribbon already was that form (a bead per play this week); Grain now draws the same shape as ordered dither in the partner ink on the same field. `NoirGrainField` deleted.*
- [x] 🟡 Settings › Graphics previews show the Home hero object in each material. *Done; description copy now "Spray or dither, on every picture NOIR draws".*
- [x] 🟡 Now Playing atmosphere: cap its lightness — a white cover turned the canvas mid-grey. *Done: `coverLightness()` (16 × 16 sample, cached) scales the atmosphere so opacity × cover lightness ≤ 0.14, in both materials (grain image, glow image and wash). Ordinary covers are unchanged; a pale one (SEFØLIII, L ≈ 0.5) goes 0.42 → 0.27. The existing bottom-up black gradient already keeps the lower half black-led.*

**5 · Artwork** (M, Sonnet)
- [x] 🟡 Save `thumbnail` on every listen event; lazily backfill old events (Deezer search by artist + title, cached once per song). *Done: listens store `thumbnail` + `videoId` (the last ones seen while the song played — the cover often arrives after the start); History uses known tracks → the listen's saved cover → a lookup via `getTrackImage` (4 at a time, graph-cached, Last.fm's "no image" star ignored). Rows waiting for a lookup hold a skeleton, never the fallback (D3). Measured on the user's profile: 22 of 62 rows had a cover before, 62 of 62 after ~1.5 s.*
- [x] 🟡 Song-row missing-art fallback = Ink field + small bone mark (one look); coloured fallbacks only for collections. *Done in `NoirSongRow` and `NoirRankedSongRow` (`world="ink"`).*

**6 · Discover front page** (M, Opus)
- [x] 🟡 Replace "Moving now" (chart ranks 2–7, duplicates the chart) with **Climbing**: daily snapshot of the baked charts in localStorage, the 6 biggest climbers / new entries across DK + Global with "▲ n" / "New"; hidden until a snapshot exists. Spotlight = biggest climber, fallback #1. *Done: `utils/chartMovement.ts` (first load of the day is the snapshot, 8 days kept, a new entry weighs like the places it climbed from outside the chart). Spotlight plays its own chart from its own position. Verified with a seeded yesterday: Spotlight "Great Expectation — New · Top Hits: Denmark", Climbing ▲ 9 / ▲ 8 / New with position and chart; without one the section hides and Spotlight says #1. First real movement shows tomorrow.*
- [x] 🟡 Max 2 "Because you play" rows; New-from-similar between them, Artists you might like after.
- [x] 🟡 Artist circles use real portraits (`getArtistImage`, skeleton while looking, 2.5 s cap). *Measured on an empty profile: 11 of 12 "Artists on the charts" are portraits (Kundo's own Deezer picture is a cover).*
- [x] ⚪ Discover: drop "artists" that aren't ("På Slaget 12" is an album, from Last.fm similar artists); canonical names ("Tv-2" → "TV-2"). *Done: `buildArtistsLike` keeps only candidates with an exact-name Deezer artist (`searchDeezerArtists().exactName`) and uses Deezer's spelling and portrait; no name lists. Verified on Discover: 12 cards, all Deezer artists. Note: "På Slaget 12" stays — it is a real Danish band (Deezer: 26 albums; "Jeg elsker dig som vinden blæser"); the review was wrong to call it an album. Lookups go through `getCanonicalArtist()` (graph cache, 30 days) so Discover doesn't make ~30 Deezer calls per visit. "Tv-2" on Home's "Because you play" comes from your own listening events, not this list.*

**7 · Home calm pass** (S, Opus)
- [x] 🟡 One fixed section order; daypart changes only the greeting. *Done: Jump back in · Your library · Because you play · Your mixes · Latest from artists you play · Artists you play (Your library kept, per the user).*
- [x] ⚪ Keep "Your library" (user, 2026-10-06: Home is visited more than Library) but make it more than a sidebar copy: ordered by when you last played something from each collection; New playlist tile only when you have no playlists. *Batch 8: followed artists and saved albums join it (from when you saved or last played them), 9 tiles at most.*
- [x] 🟡 Shelves: quiet ‹ › edge buttons on shelf hover, smooth one-page scroll. *Done in `NoirHomeShelf` (all shelves, Home and Discover): black + hairline, only where there is more, hidden on touch. Verified: show/hide state follows the scroll position. Not measured: the smooth scroll itself (the browser pane was hidden at the time).*
- [x] ⚪ "Start listening" empty card: copy to `strings.home`, section-heading type, the shared primary/secondary buttons; stale hero comment rewritten (batch 4).

**8 · Library: follow + save** (L, Opus design → Sonnet build)
- [x] 🟡 Follow on the artist hero, Save on album pages; Library grid adds Artists (portraits) and Albums (covers) after Favorites + playlists, filters. *Done: `utils/libraryStore.ts` (local, an album is saved with its tracks so it reopens offline); Follow / Following and Save / Saved are outline pills in the hero's ink (`.noir-field-pill`), toast with Undo. Library's first tab is now **Collection** with All · Playlists · Artists · Albums (the discography's filter tabs), shown only once something besides playlists is saved; New playlist last. Verified: follow, save, filter, open from Library ("← Library"), album under artist ("← Kundo"), Undo; test data removed.*
- [x] ⚪ "Save as playlist" on mix, genre and chart pages (they change daily): copies today's tracks under the page's name, toast with Undo. Verified: Danish Mix → playlist with 25 songs, Undo removes it.

**9 · Search scope** (M, Sonnet)
- [x] 🟡 Palette groups: In your library (local, instant: playlists, songs in favorites/playlists/history) · Artist · Songs · Albums. *Done: `utils/librarySearch.ts` matches as you type (every typed word starts a word, any order: "mas 7" → 7 DAGE OM UGEN); up to 3 collections (Favorites, playlists, saved albums, followed artists) + 3 songs; remote Songs skip what the library group shows. Albums from Deezer `/search/album` open the album page (`albumPage()` in `discoverFeed.ts`, now shared with the artist view). An artist whose whole name you typed goes first. Verified: kun / kundo / pla / kundo 24 / mas 7, Enter on Playlist #1, click on album 24.*
- [x] ⚪ "Recent" → "Recently played".

**10 · Export / Import** (M, Sonnet)
- [x] 🟡 Settings › Library: Export (one JSON: favorites, playlists, history, settings) and Import (merge, toast with count). *Done: `services/libraryBackup.ts`. Export: favorites, playlists, saved albums, followed artists, listening events (IndexedDB) and 25 preference keys (allow-list; caches stay out), with `version` and `exportedAt`; songs stored only on this device (`local_`/blob) are left out. Import merges and never overwrites: favorites by id/videoId, playlists and albums by id, artists by name, events by id; preferences only fill keys that are unset. Toast "Imported 2 songs, 1 playlist, …"; bad file → "Could not read that file". Verified in the browser with a synthetic file: counts, live sidebar update, re-import = "Nothing new to import", invalid JSON and foreign JSON = error toast; test data removed.*

**11 · Motion tokens, no blur** (M, Sonnet)
- [x] ⚪ Tokens `MOTION.reveal` (0.32 s premium), `swap` (0.26 s), `pop` (spring 500/30), `tuck` (overlay close) + `stagger(i, 0.03, cap 0.24)`; CSS `--noir-dur-tap/hover`; replace the ~98 raw durations and 20 raw springs in `components/shell`. *Done: tokens + `stagger()` in `motionPresets.ts`, CSS vars in `noir-shell.css`; the reveal/swap/pop/tuck clusters and every CSS `transition` of 0.12/0.15 s now use them. One-off durations (Now Playing choreography, exits, loops) stay raw on purpose.*
- [x] ⚪ Blur where nothing is behind it does nothing visible but costs GPU: `.noir-cold-start-bar`, `.noir-playback-loading-veil`, `.noir-stats-tile-rank`, `.noir-shortcuts-root`, the song-row menu (`SongRowOptions` `backdrop-blur-2xl`) → solid black ≈ .85 + 12 % hairline. **Keep** the sidebar + queue blur over Grain Now Playing: there it sits over real content and keeps text readable (the exception decision 001 allows). (Corrected 2026-10-06: the review counted six and missed the song menu.)

**12 · Copy sweep** (S, Sonnet)
- [x] ⚪ Settings in the sidebar never gets `aria-current="page"` (it only looks active).
- [x] ⚪ ~35 inline strings → `strings.ts` *Done: sidebar, Cueing screen, search palette, bar/row/lyrics aria-labels and tips, collection kinds, Discover fallbacks, tab bar; overlay "Back" and the Home start card were already in `strings.ts`. Unused groups `queue` and `profileHub` deleted. Verified: no `undefined` aria-labels on Home, no console errors.* (`AppSidebar` headings/tips, palette labels/aria, `NoirPlaybackLoading`, overlay "Back", bar aria-labels, Home start card); delete dead legacy groups.
- [x] ⚪ `displayTitle()` strips " - 2011 - Remaster", "(Remastered)" etc. for display (mix pages, Replay).
- [x] ⚪ Dead graphics: `NoirGraphicAccent` is imported in `NoirLibraryView` but never rendered; it is the only user of `assets/noir/brand-plate-wave.jpeg`, `empty-halftone-cloud.jpeg`, `brand-spray-asterisk.png`. Delete the component, the import and the three files. Same for `LegacySongRowOptions` in `SongRowOptions.tsx`: never rendered (the file re-exports `NoirSongMenu`). *Done: all four deleted after grep confirmed no other use; `SongRowOptions.tsx` is now only the re-export.*

- [x] ⚪ Now Playing: "Playing from X" is hidden when X is the song's own title (singles, same-name albums); with the queue rail open the line fades out in its reserved slot instead of unmounting, so the title block no longer shifts. *Verified by measuring title/meta `top` with the rail open and closed: unchanged. Fade not seen — the pane was hidden.*

- [x] ⚪ Artist profile opened from Now Playing flashed the page underneath (the overlay faded in from just below while Now Playing was already dissolving). Now the overlay arrives opaque and in place when it opens from Now Playing (`markDetailHandoff` in `NoirDetailOverlay`). *Verified in JS: overlay opacity 1, no transform at first frame. Not seen by eye — the pane was hidden; please look at it once.*

- [x] ⚪ Softer arrivals: one shared skeleton shimmer (soft highlight drifting, 2.2 s) instead of three different pulses; covers settle in over 0.55 s with a 1.5 % ease; page/shelf settle 0.56 s; the artist page's skeleton and page now cross-fade (popLayout) instead of a blank gap. *Checked in JS (skeleton unmounts, no errors); the pane ran at ~1 fps, so the feel is not judged. NP cover flight deliberately untouched ("perfect" per HANDOFF).*

- [x] ⚪ Now Playing → artist page and Now Playing close, measured in `scripts/motion-check.mjs`: (1) opening an artist left Now Playing (big cover, title, queue) ghosted over the page while the page faded up from 0 → the page is now there at once and Now Playing fades as one layer in 0.14 s with no cover flight (`nowPlayingHandoff` in `AppShell`); (2) on a normal close two cover copies flew at once, the Now Playing one stuck at x≈432 while the bar's flew to x=266 → the Now Playing copy now fades out in 0.14 s, one cover flies. Verified frame by frame.

- [x] ⚪ Artist page skeleton → page cross-fade measured (`artist-load`): skeleton 1 → 0 in ~0.25 s, shimmer travels steadily (`skeleton`). It jumped 36 px down when it lifted out (margin counted twice) → the margin now sits on a wrapper. Verified: no step at the reveal.

- [x] ⚪ Late-arriving blocks moving the page ("mixes pop in"): measured with `timeline-*` / `shifts-*`. Home: the mixes skeleton was 47 px shorter than the fan it became → now the same section, heading and 272 px height. Discover: Genres and the shelves arrived one by one and pushed the ones already there, and a 200 px skeleton above the top row vanished → everything personal now waits for charts + feed (max 5 s) behind two shelf skeletons at the bottom, and the spotlight skeleton sits inside the top row. Verified: Home 0 shifts, Discover only a chart column that is missing when the chart fetch fails (0.003); Library and cold start 0. Not covered: artist page below the fold, search results, playlist pages.

- [x] ⚪ Artist page: Popular showed a one-track list for a moment (skeleton 360 px → 72 → 442 → 368 px, Discography jumping with it) and the skeleton lacked the "Show all" line (+32 px). Now the list appears once it is five rows (or everything there is), exiting rows no longer take space (`popLayout`), and the skeleton is exactly as tall as the final list. Measured: Discography stays at one y from skeleton to list. Search palette, mix page, Library and cold start: nothing moves after first paint.
- [ ] ⚪ Found, not fixed: when the artist fetch fails (offline/slow), the warm cached discography + Latest release show first and then vanish (Discography y 879 → gone at ~3 s). Keep the stale data when the refetch fails. Also the cold-start screen is an empty black canvas for ~0.27 s before it appears, and its chart-artist skeleton is two rows, so a failed chart fetch pulls "Start listening" up by ~160 px.

- [x] 🟡 A pasted YouTube link to a music video ("… (Official Music Video)") found the song, then said "No stream found": `selectSong` tries to swap music videos for an audio version, and when that search found nothing it gave up instead of playing the video it already had. Now the swap is best-effort; the pasted video plays. *Not verified end to end — headless Chrome can't play YouTube, and it did not reproduce there either way; try the same link.*

- [x] ⚪ Links, part 1 ([decision 007](./decisions/007-links.md)): a pasted YouTube link plays exactly that video (`exact`, no audio swap), with "(Official Music Video)" etc. dropped from the title. Very long titles in the bar end in an ellipsis before the radio/heart buttons (the left column was sized to its content and ran under the transport). *Verified in headless Chrome: with a 100-character title the left column ends at x 547, the transport starts at 584; the link playback itself could not be run there.*
- [x] 🟡 Links, part 2 and 3: Apple Music and Deezer track links resolve to title + artist + cover and play through the normal lookup; Spotify links search for the track name (no artist available); anything else gives the toast "That link is not a song". Verified in the app's search palette with real links (Apple `?i=` id, Deezer track, Spotify track, example.com): results/toast as designed. Playback of the resolved tracks not run (headless cannot stream).

- [x] ⚪ Links, messages: the palette explains an unusable link itself (not a song / album or playlist / share link) instead of a toast and "No results for “https://…”"; Spotify results get one note line. Placeholder unchanged by choice. Verified with four real links.

**13 · First-song safety** (S, Sonnet)
- [x] ~~🟡 Cold start: first song sat paused~~ — user checked on noir.arkivet.xyz in a private Chrome window (2026-10-06): it starts by itself. It was the app pane's autoplay policy. Nothing to build.

**14 · Collection parity + cover flight** (M, Opus)
- [x] ⚪ Favorites and playlist pages share header and columns: no "PLAYLIST" eyebrow, Sort (Custom / Recently added / Title / Artist), Date added, duration. *Done: `NoirCollectionToolbar` uses the rows' own grid, so the headings sit over their columns (verified by measuring both pages); Favorites has no Custom (no hand-made order). Playlist tracks now get `addedAt` when added (older ones show an empty date). Durations come from the track or, mostly, from listening events (`useKnownDurations`) — all 12 here filled. A non-Custom sort is a view: no dragging, nothing rewritten.*
- [x] ⚪ Library grid: ~~New playlist last~~ (done in batch 8). Mixes without rank numbers. No row hairlines on chart/mix pages. *Done: mixes, genres and starter sets keep the cell (bars, hover play) without a number; charts rank, albums number. Hairlines gone, rows 2 px apart.*
- [x] 🟡 Cover flight: grid card / sidebar thumb → collection page header (`layoutId`, `MOTION.scene`), reverse on Back. *Done without `layoutId` (the scroll container would clip it and the grid ↔ page swap is `mode="wait"`): `NoirCoverFlight` flies a fixed ghost over `MOTION.scene` with EASE_PREMIUM, steering to the target every frame so a settling page never causes a jump at hand-off; the header takes off by itself when the page leaves (back link or Back). Measured: card → header and back land on the exact rects, ~465 ms, 56 frames; sidebar thumb (22 px) → header from Home.*
- [x] ⚪ Empty playlist panel: a "Suggested" tab once the playlist has a song (radio from its tracks). *Done: one radio per newest 3 songs, taken in turns, minus what's in the playlist; seeds fixed when the tab opens, so adding doesn't reshuffle. Missing covers use NOIR's fallback. Verified: 24 suggestions for Playlist #1.*

**15 · Small personal touches** (S, Sonnet)
- [x] ⚪ Artist hero line "N plays · since Mon" from listening data (nothing when 0). *Done: end of the meta line, "17 plays since September" (skips don't count; year added when it isn't this year) — `services/listening/artistPlays.ts`.*
- [x] ⚪ History: play button on each day heading ("Play Tuesday"). *Done: quiet round button at the end of the heading; plays the day in the order you heard it, each song once. Verified: "Play yesterday" starts with that day's first song.*
- [x] ⚪ Discography skips the item shown as Latest release; Popular "Show all N" counts after the refined fetch. *Done: discography (and its filter tabs) leave out the Latest release; "Show all" has no count any more, so it can't change under you.*
- [x] ⚪ Your sound: Top artists use portraits; Top tracks lose the rank printed on the cover; Replay scrim solid black, no blur. *Done: portrait first (`getArtistImage`), a song cover only when none is found; rank badge removed; Replay was already black .92 without blur.*

### Feel pass (2026-10-06, after the review)
- [x] 🟡 Queue faded too hard and too early (row 4 already dim, row 9 at .56 on top of the bottom mask). *Now the next five rows are full strength, then they recede to .72 at most.*
- [x] 🟡 Home mixes fan felt like too much: decision 008 — a row of cards in the shared shelf, same column rhythm as every other row.
- [x] 🟡 The mix card's hover lift read as generic ("vibe coded"). *Now the card stays still and its symbol answers with one gesture of its own (measured: chain tilts −14° → +4° → 0 in 0.8 s); clicking flies the cover into the mix page's header — the playlist cover flight, now also card → mix page (measured: 168 → 320 px in ~450 ms, the hero's crop applied progressively so nothing is cut at hand-off).*

### Plan 2026-10-06 — bugs first, then one moment per action (for Sonnet, one point per commit)
Written by Opus after the user's report. **The user verifies in the browser**; you still run `npm run typecheck` + `npm run build`, and you may use `node scripts/motion-check.mjs` for timings. Do the points in order. Tick each with a short note of what you changed and why; if a cause turns out different from the suspect named here, say so in the note.

**1 · Plain lyrics don't appear after a synced song** 🔴 ✅ (verified locally 2026-11-03; empty-state follow-up not deployed)
- Report: play a song with synced lyrics, lyrics open → next song has only plain lyrics (D1MA "family"): the skeleton shows, then the column stays empty. Close and reopen lyrics → the plain lyrics are there. Synced → synced is fine.
- What that tells us: reopening only remounts `NoirLyricsColumn` (`setShowLyrics` doesn't refetch; `useLyrics` lives in App). So the hook already had the lines; **state inside the column** hides them. Suspects, in order:
  1. Scroll position: the synced song left `.noir-lyrics-scroll` scrolled far down; the `[textKey]` effect scrolls to 0, but check the order with the skeleton → plain swap and that `scrollTop` really is 0 after the plain lines render.
  2. `plainTop`: measured once on mount + ResizeObserver (sizes, not positions). If it was measured while the stage had a different layout, the padding can push the text out of view. Log it.
  3. The `isLoading || showSkeleton ? (showSkeleton ? … : null)` branch: confirm `showSkeleton` and `isLoading` both end false.
- Find the real cause by logging the column's props/state on the broken render vs after remount; fix that cause (don't just remount the column with a `key`).
- Also decide here (Opus decision): when a song truly has **no** lyrics, the column shows one quiet line, `strings.lyrics.none` = "No lyrics for this song" (tertiary, at the plain-lyrics top), instead of an empty column — an empty column reads as broken.
- Files: `components/shell/noir/NoirLyricsColumn.tsx`, `hooks/useLyrics.ts`.
- **Done 2026-10-06 (note):** could NOT reproduce in the browser: synced → plain via Next, via search jump, uncached with a delayed lrclib answer (stubbed fetch) and with a synced-but-wrong-length version all rendered the plain text at `scrollTop` 0 with `plainTop` ≈ 94 px. Checked and ruled out: `showSkeleton`/`isLoading` branch (traced every ordering, both end false), `plainTop` (measured level with the cover). What I did find and fix, all in `NoirLyricsColumn.tsx`: (a) the synced and plain `div`s shared `key={textKey}`, so when the *same* lines turn synced → plain (the hook re-picks once the track length arrives) React reused the element — no scroll reset and no enter animation, text left under a deep scroll; `textKey` now carries synced/plain; (b) the scroll reset was a plain `useEffect` (one painted frame at the old position) — now `useLayoutEffect`; (c) `plainTop` was measured only on size changes, but the cover's top also moves with the title block — it is now re-measured per text. If it still happens: open the console on the broken render and read `.noir-lyrics-scroll` (`scrollTop`, `scrollHeight`, first child's class/opacity) and tell me. Empty state: reused the existing `strings.lyrics.unavailable` ("No lyrics for this song", same text as the planned `none`) as one tertiary line at the plain-lyrics top.

- **Restart check 2026-11-03 — verified locally, not pushed:** Live synced lyrics work; D1MA “family” currently settles without lyrics, so that song no longer reproduces a plain-only result. It does expose an integration bug: App’s `lyricsStageOn` closes the column on an empty result, making the implemented empty message unreachable and moving/growing the cover. Removed this data-dependent gate so the listener’s toggle owns the stage. The real App/player integration fixture verifies synced → plain after scrolling >2,200 px, plain → none and none → synced: scroll resets to 0, no missing column frames, cover x/y/width/height ranges all 0 px (before: ~274 px horizontal shift / ~158 px growth). The real useLyrics/NowPlaying fixture additionally verifies a 900 ms provider delay and late duration changing the same 60 synced lines into plain text after a 2,600 px scroll: skeleton → text, scroll 0 and stable cover. Keyboard L closes the empty state, respects the closed choice on the next song and reopens available lyrics. Typecheck, eight chart tests and production build pass; motion styles/timing are unchanged (OS reduced-motion preference was not separately emulated). Reproduce on a **dedicated, empty Vite origin**: `npm run dev -- --host 127.0.0.1 --port 5187`, open `/scripts/lyrics-check.html` (Favorites → Play → Lyrics, then Next), or add `?hook` for delayed-provider/late-duration controls. Text/audio are synthetic; these checks do not assert provider coverage or stream matching. Frame summaries and screenshot: `motion-out/lyrics/` (Git-ignored).

**2 · Artist portrait: no asterisk flash, no jump** 🟡 ✅
- Report: opening D1MA's profile showed NOIR's asterisk graphic as the portrait for a moment, then the real photo, with a big visible step.
- Rule D3 (no fallback flash): the fallback graphic may only show when the lookup is **finished** and there is no image. While the identity / image is still resolving, the portrait shows the exact-shape skeleton (`NoirArtwork pending`).
- Suspect: `NoirArtistView` passes `pending={isLoading}`, but the thumbnail arrives after `isLoading` is already false (identity resolution refines `artist.thumbnail` later, see the effect around line 297). Keep `pending` true until the portrait is resolved (or a timeout like the page's `REVEAL_MAX_WAIT_MS` passes with none).
- The "big step": find what moves when the image arrives (hero re-animating because of a key change? the portrait's `motion.div` initial x: 24? NoirArtwork swapping element type?). The image must fade in on the same box, nothing else moves.
- Files: `NoirArtistView.tsx`, `NoirArtwork.tsx`, `services/artistIdentity`.
- **Done 2026-10-06 (note):** cause was slightly different from the suspect. `isLoading` is not only late in the cold case — with a warm discography cache (or an artist already in memory) `isLoadingArtist` is `false` from the very first frame while the portrait is still `''`, and the identity lookup (`resolveArtistIdentity`) only fills `thumbnail` afterwards; `NoirArtwork` sees "no source, not pending" and shows the asterisk. Fix: `useSearchLogic` now exposes `isResolvingArtist` (true from `handleViewArtistProfile` until `loadProfileForIdentity` has set the resolved artist, or the candidates branch), passed `App → LandingPage → NoirArtistView` as `identityPending`; the portrait stays `pending` (and the page reveal gate waits) while it is true, up to the existing `REVEAL_MAX_WAIT_MS`. The "step": nothing moves — the portrait box measured 320×320 the whole time, no remount; the visible step was the faded-edge dither mark (it carries the left-edge mask) swapping for the hard-edged photo. With no fallback in between, it is now skeleton → photo on the same box (measured: `artwork` skeleton → `img`, never a dither cover, 320×320 throughout).

**3 · Search: skeletons and no jumping** 🟡 ✅ (built, NOT yet verified in the browser)
- Today: library rows appear at once, then Artist / Songs / Albums pop in and the palette changes height in steps; a spinner replaces the mark in the input.
- Build:
  - While a remote search runs and there are no remote results for this query yet: a **Songs** label + 5 skeleton rows of the exact row shape (40 px art, two text bars, `noir-skeleton` shimmer). If `shouldShowArtistCard(query)` is true, an artist-card skeleton (48 px circle + two bars) above it. Albums need no skeleton (they arrive with the songs).
  - The results replace the skeleton in place, in one step (rows that already exist don't re-stagger).
  - Typing a new query while results are shown: keep the old remote rows, dimmed to .45, until the new ones arrive (no empty flash in between).
  - The palette body never jumps in height: animate height changes with `MOTION.panel` (or hold the previous height until the new content is in).
  - The input's loading sign: the NOIR mark turning (as on the Home hero) instead of the generic `Loader2` spinner — same slot, no text shift.
- Files: `NoirSearchPalette.tsx`, `noir-shell.css`, strings if any.
- **Done 2026-10-06 (note):** `NoirSearchPalette.tsx` + `noir-shell.css`. While a remote search runs with no remote results yet: Songs label + 5 exact-shape skeleton rows (40 px art, two bars, `noir-skeleton-box`), plus an artist-card skeleton when `shouldShowArtistCard(query)`. Old remote rows (artist card, songs, albums) now stay while a newer query runs, dimmed to .45 — a new `resultsQuery` state ties the artist card to the query the results belong to. Results landing over skeleton/dimmed rows arrive in one step (`data-quiet` switches the row stagger off). Body height animates with `MOTION.panel` (+`withReducedMotion`) from a ResizeObserver on an inner wrapper (`.noir-search-palette-body` is now `flex: 0 1 auto`). Input slot: `Loader2` replaced by the NOIR mark with `spin`. Typecheck + build pass; I did not get to measure it (heights, no row jumps) — check in the browser or with `timeline-search`.

**4 · Song change is one moment** ⚪ ✅ (text; covers partly — see note) (start of the "one moment per action" pass; the heart already has its own — leave it)
- Today the Home hero, the bar and Now Playing each swap the song on their own timing.
- Build: one choreography for every place that shows the current song (bar cover/title/artist, Home hero text + object, Now Playing cover/title/artist): the old one leaves with `MOTION.exit`, the new one arrives with `MOTION.swap`, all starting in the same frame. **Direction-aware**: Next → the new title/cover arrive from 12 px to the right (old leaves 12 px left); Previous → the opposite; a tapped song (not next/prev) → no x, only the fade. Put the direction in one place (e.g. the playback context: `'next' | 'prev' | 'jump'`) so every surface reads it.
- No layout shift; reduced motion = fade only.
- **Done 2026-10-06 (note):** one place, `utils/songChange.ts`: `markSongChange('next'|'prev')` is called by `handleNextSong` / `handlePreviousSong` in `usePlaybackCore` (anything unmarked, or after 1.2 s, is `'jump'`), and `songSwapVariants` gives old = `MOTION.exit`, new = `MOTION.swap`, ±12 px by direction, x 0 for jump and for reduced motion. Used by the bar's title block, the Home hero's title and its small cover, and Now Playing's title block (their old own timings/delays are gone, so they start in the same frame). The Now Playing cover deck already was direction-aware by queue index; it now takes the shared direction when it is next/prev. Not done: the bar's cover (still its own opacity swap inside the layout-flight wrapper, kept alone on purpose — the cover flight is the bar the user called perfect) and the Home hero's big graphic object. Typecheck + build pass; not measured in the browser.

**5 · Follow / Save lands somewhere** ⚪ ✅ (built, not measured in the browser)
- Today: Follow (artist hero) and Save (album page) only show a toast.
- Build: on Follow, the portrait flies to the sidebar's **Library** item and that item does the one-beat `receive` pulse — reuse the ghost flight in `utils/actionMotion.ts` (`flyGhost` / `receive`, as `flyToQueue` does). On Save album, the cover does the same. The pill itself fills with the hero's ink (background wipe left → right, `MOTION.panel`) and the check draws in. Unfollow / Unsave: no flight, just the pill emptying. Toast stays (it has Undo).
- **Done 2026-10-06 (note):** `flyToLibrary(from)` in `utils/actionMotion.ts` (same `flyGhost` + `receive` as `flyToQueue`); the sidebar's Library item carries `data-fly-target="library"`. Follow flies `.noir-artist-hero-portrait .noir-artwork`, Save album flies `.noir-collection-hero-cover .noir-artwork`; unfollow/unsave: no flight. `.noir-field-pill` gets an ink wipe left → right (a `::before` scaleX, 0.28 s) with the text turning to `--hero-field` and the check's stroke drawing in; reduced motion = no wipe animation, no flight. The artist hero now sets `--hero-field`/`--hero-ink` (the playlist wrapper already did). Toast with Undo unchanged.

**6 · The queue receives songs visibly** ⚪ ✅ (built, not measured in the browser)
- Today: Play next / Add to queue fly the cover to the bar's queue button (keep that). When the queue panel is **open**, the new row should arrive in place: its height opens (layout animation) and the row fades in from x 8 px with `MOTION.reveal`; Play next lands at #1 and the accent (#1) moves to it in the same beat. Check `NoirNowPlayingView.tsx` queue rows (`.noir-queue-row`, `Reorder`) for what exists first.

### Audit 2026-10-04 (live site walk-through)
- [x] 🔴 CORS-proxy fallbacks (`allorigins`, `corsproxy.io`) removed from `robustFetch`: blocked/403, and they saw every search query. Direct fetch only. Five dead Piped/Invidious instances dropped. Checked: only `api.piped.private.coffee` answers with CORS headers, and one of its `/streams` calls returned 500.
- [ ] ⚪ (parked 2026-10-06) Piped/Invidious is a single point: only `api.piped.private.coffee` answers with CORS headers today (one `/streams` call returned 500). It has worked for ~6 months, so the user's decision is to leave it. A Cloudflare Worker CORS proxy would NOT help (checked: the other instances are shut down or need login, the live one already sends CORS). The YouTube Data API is unusable (≈100 searches/day). If it all dies: the user is open to the grey routes (own Worker on YouTube's InnerTube; Spotify `sp_dc` cookie idea is parked in `LYRICS_ENHANCEMENT_PLAN.md` §0b).
- [x] 🟡 Discover Genres showed artist names ("Kim Larsen"): tags that repeat a played artist are skipped (`isArtistNameTag`).
- [x] 🟡 Discover "Artists you might like" repeated variants of a played artist ("Kim Larsen & Kjukken", "Kim Larsen Og Bellami"): variants of a seed artist are filtered.
- [x] 🟡 ~~Library takes ~1.3 s to paint after the tab click~~ — not real. The browser pane was hidden (`visibilityState: hidden`), which throttled the exit/enter animations to a constant ~1.5 s for *every* tab switch. With the tab fronted, every switch (Home/Discover/Library) changes the page in 130–160 ms. The same throttle explains the blank screenshots taken right after a click.
- [ ] ⚪ Your sound with no listens shows "0 min · 2-day streak" and a heat figure while Top artists/tracks say "Not enough listens yet".
- [ ] ⚪ Discover: personal sections (Genres, Artists, Because you play) follow one artist after a single play; Genres/Artists stream in late and the page grows.
- [ ] ⚪ Chart title "Shakira" vs "Shakira & Burna Boy" on Discover; About text for "Kim Larsen & Kjukken" is the person's bio.
- [x] 🟡 Type safety net: `typescript` 7 + `@types/react`/`react-dom` 18 as devDependencies, `tsconfig.json` (strict, noEmit), `npm run typecheck`. First run: 32 errors, all fixed — run it before committing. Real bugs it found: the search palette's artist card had an empty sub-label (`strings.artist.goToArtist` didn't exist), `timeout: 2500` in a fetch options object was ignored (MusicBrainz lookup waited 4 s), the Library `history` section wasn't in the section-change type, a `useEffect` cleanup returned a boolean.
- [x] ⚪ `CompactPlayerBar` nested the artist `<button>` inside the "open Now Playing" `<button>` (React `validateDOMNesting` warning). Now `.noir-compact-now` is a div: the cover is a mouse-only button, the title is the keyboard/screen-reader button whose hit area is stretched over the text block (`.noir-compact-open::after`), the artist button sits above it (z-index). Verified: geometry identical (cover 64×64, title 12 px right of it), cover and title open Now Playing, the artist button wins hit-testing at its own centre, the gap between title and artist falls to the title, no new nesting warnings.
- Not reproduced: empty "Latest from artists you play" heading (shelves reveal in ~50 ms; likely a screenshot artefact). (The fan this referred to is gone: decision 008.)
- Dropped by the user: phone/iOS checks and lyrics coverage.

## Definition of Done (per surface)
All 6 states · nothing jumps · enter **and** exit motion · reduced motion · keyboard · copy in `strings.ts` · works at 1024 px wide · no fallback flash. (Phone width is out of scope.)

---

## Design decisions (binding)

### D1 — When is something dithered?
**Real objects show their real image. Dither is for what NOIR makes.**
- Real: album covers, single covers, artist portraits (search, artist page, latest release, cold start picks, queue, compact bar). Recognition beats mood.
- Dither: things NOIR generated — Daily Mixes, radio, playlists without art, Replay/Your Sound cards, the brand mark, empty states, and missing-art fallbacks.
- Atmosphere is allowed *around* real art (Now Playing canvas background may be a dithered field derived from the cover), never *on top of* it.

### D2 — Now Playing: lyrics and queue are independent
- **Lyrics = a stage mode.** Toggling lyrics moves the cover (shared layout, `MOTION.scene`) from centre to a compact left column with title/artist; lyrics fill the stage.
- **Queue = a side rail.** It slides in/out on the right (`MOTION.panel`) and **never closes because lyrics opened** (and vice versa).
- Both open: cover column · lyrics · queue rail. Below ~1200px wide the two are exclusive, and switching animates (rail slides out, stage reflows) — never snaps.
- Buttons: two adjacent toggles in the canvas controls, each with a clear on-state.

### D3 — No fallback flash
An image area shows an exact-shape skeleton until the real image has **decoded** or is **confirmed missing**, then fades in once. Never show a placeholder/dither fallback and swap it for the real image a moment later.
Page-level: above-the-fold content on a profile reveals together (hero + latest + popular), gated on data or ~600 ms, whichever first; below-fold shelves may stream in.

### D4 — Sidebar: parent/child navigation
Quick access items are shortcuts into Library. When on Favorites: Favorites is active, Library shows a quiet "parent" state. Clicking **Library** always goes to the Library overview — it is never a dead click.

### D5 — History belongs in Library, not a profile
NOIR is single-user and local-first; a "profile" has no audience. Add **History** (full chronological play log, grouped by day, playable) as a Library section. Revisit profiles only if sharing becomes a thing.

---

## Punch list

### Phase A — quick wins
- [x] 🟡 "Playing from Popular" shown twice (under Next up and under artist in the canvas). Keep it in the queue header only.
- [x] 🔴 Sidebar Library is a dead click while on Favorites (D4).
- [x] 🟡 Search is hard to find / looked like Elva. Now the first sidebar nav item (own glyph, ⌘K hint on hover), opens the palette from any page. The floating Home pill is gone.
- [x] 🟡 Artist "Latest release" card: opaque grey box (breaks white-alpha rule), orange label (accent without context), dithered cover (D1), doesn't align with Popular. Redo: no box, real cover, height aligned to the Popular list, quiet label.
- [x] 🟡 Apply D1 across covers/portraits currently dithered.

Phase A notes: Library root is now the collection grid (Favorites card first); Favorites and playlists are sub-pages with a back link. Real artwork goes through `NoirArtwork` (skeleton → decode → one fade; dither mark only as fallback). Dither kept for playlists, mixes, tags, Replay.
- [x] 🟡 Search palette dropped the first keystrokes after ⌘K / `/`. Input now focused in a layout effect (same commit as mount).
- [x] ⚪ Collection cards (discography, Library grid): no hover box; artwork dims, play appears.

### Phase B — Now Playing
- [x] 🔴 Lyrics ↔ queue flow (D2). Lyrics + Next up are two toggles side by side in the bar (quote / list icons, shared on-state). Rail animates width (spring), cover shrinks via CSS width transition, exclusive only below 1200px.
- [x] 🟡 Canvas without lyrics: the identity is centred in the stage (beside the rail when it's open) and a size up (56vh / 480 px). Centring is an animated margin, not a re-anchor, so rail/lyrics toggles glide (measured: monotonic, ≤ 16 px/frame).
- [x] ⚪ Atmosphere: Settings › Appearance › Now Playing background (Glow / Grain segmented control, `utils/atmosphere.ts`). An open Now Playing switches live; `?atmosphere=` still works.
- [x] 🔴 Lyrics started mid-song then jumped back on a new track (stale currentTime from the previous song). Index now waits until playback is near 0 (2 s grace for mid-song restore).
- [x] 🔴 Some songs out of sync: lrclib's first hit is often another version (e.g. 303 s vs the playing 262 s). Now picks the version closest in length (±5 s); none close → plain text instead of wrong timing.
- [x] 🔴 Cover hopped mid-animation when hiding lyrics: stage row re-anchored (center → flex-start) while lyrics were still exiting. Row now always centred; title size transitions.
- [x] 🔴 Lyrics mode closed itself on every song change (`useLyrics` reset `showLyrics`) and the column unmounted while loading → stage collapsed/re-opened each track. Mode now survives song changes; column stays and shows skeleton / empty state.
- [x] 🔴 Cover flash after closing Now Playing (was parked ~1/100; repro: NP → Home/Discover via sidebar). Measured: the exiting NP copy lands in the bar, then for one frame shows at full size / opacity 1 before unmount (projection lets go before React removes it). Fix: the NP cover's own opacity animates to 0 while exiting; the crossfade drives it during the flight, so nothing changes visually until that frame, which is now invisible. Needs a visible-pane re-check.
- [x] 🟡 Lyrics finish: constant weight (no rewrap), column-local scroll, active held at 38%, distance fade, breathing dots for instrumental gaps and long intros, line-rhythm loading skeleton.
- [x] 🟡 Toast primitive: one system (sonner removed, `utils/toast.ts` facade → noirToast), description line, settle-in / step-out swap, anchored to `--noir-bar-h`.
- [x] 🟡 "Queue ends soon": toast-family card, one row, Not now / Keep playing, hairline empties with the song. No checkbox: after Keep playing a toast offers **Always** (learned preference). Toasts step up while it shows.

### Phase C — Artist profile
- [x] 🔴 Load choreography (D3). Hero (name + colour) renders instantly; portrait holds a skeleton (`pending`) instead of a fallback. Popular + Latest release reveal together behind an exact-shape skeleton once tracks, albums, portrait and latest cover are decoded (max 1.2 s). Below-fold sections mount after the reveal. Previous artist's albums/fans are cleared on navigation.
- [x] ⚪ About: text only (hero owns the portrait), bio clamped by lines with Read more only when it cuts, facts column (From / Albums / Singles & EPs / Bio source).
- [x] 🟡 Hero name wraps to two balanced lines; long names step down a size.

- [x] 🔴 Profile loaded twice when hopping artists: gate was keyed on name+deezerId, and the id arrives later. Now keyed on name, refined refetch keeps the page, reveal is latched. Verified: 5 hops → exactly one skeleton each.
- [x] 🔴 Artist opened from the bar landed *under* an open mix. Detail overlays now stack by recency; closing the top one reveals the one beneath.
- [x] 🔴 Sidebar claimed Home while an artist was open, and clicking the current tab did nothing (overlay stayed). Tab / Favorites / playlist clicks now always close detail overlays; under an overlay the tab shows the D4 parent state.
- [x] 🔴 Artist → another tab flashed the old page (e.g. Favorites) while the overlay faded. A tab change made under an overlay drops the old page instantly; the overlay steps back onto the new one.
- [x] 🔴 Same flash from Now Playing (NP → Library showed Home for a beat). The drop-old-page latch now covers Now Playing too.
- [x] 🟡 Identity: "Kim Larsen & Kjukken" opened as "Kim Larsen". `getPrimaryArtist` no longer splits one act: "& The …", ", The …", "& Sons/Band/…" rules plus a short curated list (Simon & Garfunkel, Earth, Wind & Fire, Nik & Jay, …). Collabs still split ("Taylor Swift & Ed Sheeran" → Taylor Swift). Verified: the profile opens as the band, band portrait, band tracks. Known limit: two-name duos not on the list ("Andy & Lucas") still split.

### Phase D — Cold start
- [x] 🟡 Pick 1+ (cap 12 only as a guard). Floating bar: picked avatars + "Start with N"; always reachable. Search picks stay in the grid once the search clears.
- [x] 🟡 No dead wait: Home in ~30 ms (phase-1 seed is local only; top-track enrichment runs in the background, in parallel). A "Your picks" station (`buildPicksStation`: picks' top tracks round-robin, then related radio) is playing ~1.5 s after the click.
- [x] Real portraits (D1): Deezer portraits via `getArtistImage` (2.5 s timeout → chart cover). Skeletons are the exact shape (round + name line).
- [x] 🟡 More artists: home country + US + GB charts alternated (~30), "Show more". Layout: no card, owns the page, 112 px portraits, selection ring + springy check.

### Phase E — Motion pass
Principle: motion explains cause → effect (where did it go, what changed). One expressive beat per action, everything around it quiet (MOTION.panel/settle). Creation gets the "new playlist" spring; ambient things never loop for attention.
- [x] Add to queue / Play next: the pressed row's artwork arcs into the bar's Next up button (`utils/actionMotion.ts`, origin = last touched row, incl. palette rows via `data-fly-source`); button pulses on arrival; count rolls.
- [x] Favorite: the pressed heart pops and the NOIR mark (same five arms) springs from it in ember.
- [x] Play ↔ pause: `NoirPlayPauseIcon` morphs triangle halves ↔ bars (bar + Home hero).
- [x] Track change in Now Playing: deck slide by queue direction (next → from right, prev → from left).
- [x] Detail overlay close: steps back instead of dropping away like a sheet. *Changed 2026-10-01 (`75c8e394`): the page now tucks down into a rounded card (≈ 330 ms ease-in, y 7 %, scale .94); to be named `MOTION.tuck` (Review batch 11).*
- [x] Lyrics breathing dots hold mid-breath while paused (`animation-play-state`).
- [x] 🟡 "Track switch stall": not the main thread (LoAF: no frame > 50 ms on next / new track, NP + lyrics open). The new title waited behind `AnimatePresence mode="wait"` (old title's 280 ms exit first) in the bar, NP and Home hero; the bar also re-animated when the artwork URL changed. Now `popLayout` (new title in ~20 ms, fully in ~100 ms; old steps out on top in 140 ms), bar keyed on title+artist. Plus: a tapped song whose stream is still resolving shows in the bar at once (`pendingSong`, quiet sweep on the track).
- [x] Tab/page change: content settles in (fade + 8 px rise, sections staggered 40 ms). CSS primitive `noir-settle-group` (direct children stagger, capped at 240 ms) / `noir-settle` in `noir-shell.css`, `backwards` fill so motion/react transforms aren't held. On Home idle, Discover, Library (+ Favorites / playlist grid), Settings, scaffold header. Old page exits in 120 ms.
- [x] Shelves: items stagger in the first time they scroll into view (`NoirHomeShelf` `data-reveal`: on screen at mount → rides the page settle; below the fold → held, then 35 ms stagger on first intersect).
- [x] Search palette: opens with a settle (scale .98 → 1, 6 px), exits in 140 ms; a new result set staggers in 20 ms apart (`noir-stagger-rows`), rows that persist don't move.

### Phase F — Responsive shell (found in the broad pass, 2026-09-29)
- [x] 🔴 Phone width was broken: fixed 248 px sidebar ate half the screen, bar controls overlapped. Now ≥ 1024 full sidebar · 640–1023 icon rail (72 px, labels hidden) · < 640 bottom tab bar (Home, Search, Discover, Library; Settings via a gear in Library).
- [x] 🔴 Phone bar: mini-bar (cover, title, play, next, thin progress). With Now Playing open it becomes the transport again (prev, times, lyrics, queue; volume stays hidden).
- [x] 🔴 Stacked Now Playing (≤ 960): queue spilled 60 px under the bar. Stage now takes what the queue leaves; cover steps down with the queue open; lyrics fill the remaining height with cover + title side by side.

- [x] 🟡 Phone artist hero: portrait on top fading into the colour field, name below it (was text across the face).
- [x] 🟡 Song rows on touch/phone: hover-only actions reserved ≥ 96 px, so titles truncated at ~8 chars. Touch shows the always-visible More menu only; phone grid hugs it; duration hidden.
- [x] ⚪ Settings redone (2026-10-03): open sections like Home (no boxed cards or icons), one centred column max 720 px (two columns read as messy), Graphics as two live previews (Heat / Grain from a played song, painted stand-in cover when history is empty), Autoplay segmented, no Volume row (the bar has it), no Extra lyrics switch (always on), Clear play history asks inline (Delete / Cancel), Charts region one compact row defaulting to the browser's region (`readProfileCountry()`), all copy in `strings.settings`. Settings page title sits left of the centred column; the one page whose content does not start at the title's left edge.
- [x] ⚪ Settings sliders collapsed to ~0 px at tablet and phone width (a % width inside a shrink-wrapped control). Real width now (260 px, shrinks); phone stacks label over slider.
### Phase G — Platform (broad pass)
- [x] 🔴 Shortcut map promised ↑↓ volume, M mute, ←→ seek, Q queue — none were wired. Now: ←/→ seek 5 s, ⌘/Ctrl ←/→ prev/next, ⌘/Ctrl ↑/↓ volume (plain ↑/↓ keep scrolling), M mute, Q Next up, L lyrics; map rewritten to match. Relative `elva-seek-by` / `elva-volume-by` / `elva-toggle-mute` events in the core.
- [x] ⚪ Shortcut map was the old Elva modal ("Elva Power-User Map", accent glows, 32 px radius). Rebuilt on the search palette's surface, grouped Playback / Now Playing / Go to.
- [x] 🟡 Tab title shows the playing song ("Title · Artist", NOIR when paused); lock screen / OS media UI gets position (`setPositionState`).

### Open (noted 2026-10-01)
- [x] 🔴 Artist profile for **Mas** (Danish rapper, Deezer 327806) showed other acts. Cause: Popular came from Last.fm by name (an ambient namesake), the bio from the Wikipedia page "MAS" (a Bolivian party), country/tags from the first MusicBrainz hit (French/German acts). Fix: Popular comes from the resolved Deezer id (top tracks, else newest albums; Last.fm only as fallback); Wikipedia summaries must read as music pages; MusicBrainz meta only when one exact match clearly stands out (`pickMusicBrainzArtist`, gap ≥ 8 points), otherwise none. Bio/discography caches bumped. Verified: Popular = Drømmer, 7 DAGE OM UGEN, FAT DET!; no bogus bio, no wrong country. Also fixed: Settings › Clear cached data now clears the current discography cache.
- [ ] 🟡 Lyrics coverage: lrclib has few/no synced lyrics for newer Danish artists (D1ma's new songs, Wicky, Gilli, Branco, Specktors, Rasmus Seebach...). Second source added: Apple Music (via iTunes Search + Paxsenix) — see `design/LYRICS_ENHANCEMENT_PLAN.md` §0. Re-measure with real titles from the library (D1ma's new songs, Wicky...) and note what is still missing.

### Later
- [x] T22 quiet tooltips: one `NoirTooltipHost` (portal, 400 ms hover / instant keyboard focus, never touch, 40 ch). Every shell `title=` (34) moved to `data-tip` — no more native grey bubbles. Search ★ + File carry the ticket copy (`strings.tips`, no Apple Music mention). Sidebar rail items tip to the right only while labels are hidden (`data-tip-rail`).
- [x] History in Library (D5): Library › History, every listen ≥ 20 s newest first, grouped Today / Yesterday / weekday / date, play count per day; rows play from that day onward; consecutive repeats collapse; seed listens excluded; "Show earlier" pages by 120. Verified: 22 rows, no consecutive repeats, a row plays with the rest of the day queued.
- [x] Motion pass: audited shell durations/springs. Outliers (creation spring, volume charge, home object, artist hero entrance) are deliberate expressive beats — kept. Exits unified on a new `MOTION.exit` token (140 ms ease-out, step back); the vocabulary (enter / exit / page settle / popLayout text swaps / one expressive beat) is documented at the top of `MOTION`.

---
