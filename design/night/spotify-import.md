# Spotify import and accounts (plan + what is built)

> **Type:** Plan · **Status:** Current · Written in the night run 2026-12-08.

## Built: import from Spotify's own data export (no server, no keys)

Spotify gives every user their data: Account → Privacy → **Download your data**. The "Account data" zip arrives by mail in a few days; "Extended streaming history" (every play since the account began) takes up to 30 days. Settings → Library → **Import from Spotify** takes the zip as it arrives (or the JSON files from it; several at once).

| File in the zip | Becomes in NOIR |
|---|---|
| `YourLibrary.json` → `tracks` | Favorites (Liked Songs order kept; a song already in Favorites by title + artist is skipped) |
| `YourLibrary.json` → `artists` | Followed artists |
| `YourLibrary.json` → `albums` | Saved albums (looked up on Deezer afterwards) |
| `Playlist*.json` | Playlists with their songs and dates added (episodes and local files left out) |
| `StreamingHistory_music_*.json`, `Streaming_History_Audio_*.json` | Play history: stats, Your sound, Replay, mixes, Home's Jump back in |

How (`services/spotifyImport.ts`): the zip is read in the browser (central directory + the browser's own `DecompressionStream('deflate-raw')`, no library). Songs carry `spotify:<track id>` ids, no stream: they resolve on YouTube the first time they play, like chart songs. Covers are looked up in the background afterwards (`services/importCovers.ts`, Deezer → Last.fm per song, recents and newest favorites first, capped at 240; resumes after a reload). Plays under 5 s and plays older than NOIR's two-year retention are left out; under 30 s counts as a skip. Re-importing the same files adds nothing (stable ids). Tests: `npm run test:import`.

Saved albums (`YourLibrary.json` → `albums`, names only) are queued and looked up on Deezer in the background (album search, saved only when artist and title both match, edition words like "(Deluxe)" ignored; a miss is dropped, never guessed; up to 80; the queue survives a reload). Not imported: podcasts.

A song you played both on Spotify and in NOIR is one song in Top tracks: `tasteProfile.topTracks` files `spotify:` plays under the playable key with the same title + artist.

## Not built: live Spotify connection (Web API)

Reading a user's library live needs OAuth. The PKCE flow works with no secret and no server, **but** needs a registered Spotify app (a client id, public) and, since 2024–25, Spotify's development mode allows only 25 named users and the quota extension is closed to hobby apps. Also, Spotify removed recommendations/audio-features endpoints for new apps (Nov 2024). So: possible for the user alone (register an app, put the client id in an env var), not as a feature for others. If wanted: PKCE in the browser, scopes `user-library-read playlist-read-private user-follow-read user-top-read user-read-recently-played`, then map like the export above. Recently-played gives only the last 50 plays: the export is the better history.

## Accounts / sync (plan only)

NOIR is local-first with zero running costs. Options, cheapest first:
1. **Today:** Export / Import library (one JSON file). Works, manual.
2. **File in the user's own cloud:** File System Access API to a synced folder (iCloud Drive / Dropbox / OneDrive). NOIR writes `noir-library.json` on change and merges on start. No server, no account. Chromium only.
3. **GitHub Gist as storage:** a personal token pasted once; NOIR reads/writes a private gist. No server, but a token in localStorage.
4. **Real accounts:** needs a backend (Cloudflare D1/KV + auth). Breaks "zero running costs" only slightly (free tier), but it is a server to keep alive. Not before 2 or 3 has proven the need.

Recommendation: 2, when the user asks for sync across machines.
