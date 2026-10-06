# 007 — Links: a pasted link plays what it points at

> **Type:** Decision (ADR) · **Status:** see its own Status line · **Reviewed:** 2026-10-06 · Decisions are history by nature; the Status line says if it still binds.

**Status:** Decided and built (2026-10-06): YouTube, Apple Music, Deezer, Spotify, unsupported.

## What happened

A pasted YouTube music-video link found the song, then failed with "No stream found": the player tries to swap every music-video result for an audio version, and when that search found nothing it gave up on the video the user had actually pasted. The track also kept the upload's title, "(Official Music Video)" included, which ran under the bar's buttons.

## Decision

A link is an instruction to play *that thing*, not a search query.

1. **YouTube links** (youtube.com, music.youtube.com, youtu.be, embed): play exactly that video. The track is marked `exact` and is never swapped for another version. The title drops upload noise (`videoUploadTitle`: "(Official Music Video)", "[Lyric Video]", "- Official Video"); credits stay. The artist is the uploader without Topic/VEVO. The song is not reinterpreted ("Artist - Title" is not split: the uploader is often not the artist and a wrong guess is worse than a long title).
2. **Apple Music and Deezer track links** (`utils/api/linkResolver.ts`): these name a song, not a stream. Title, artist and cover come from the catalogue's own lookup (iTunes `lookup` by the `?i=` / `/song/` id; Deezer `/track/<id>`), and the stream is found through the normal lookup, as for a chart track. Not `exact`. Album, playlist and artist links are not songs. Deezer share links (`link.deezer.com`) redirect and cannot be read from a browser: not supported.
   **Spotify track links**: Spotify's open oEmbed gives only the track name (the artist sits behind a page that blocks browsers), so the link becomes a search for that name and the results are shown; the person picks.
3. **Anything else** is not a song link. The palette says so itself, where the person is looking, with a reason: not a song (and which services work), an album/playlist ("open it and pick a song"), or a share link a browser can't read ("paste the address instead"). Never a toast (it vanishes before it is read) and never the placeholder track "Streaming Song / Unknown Artist". Links stay a quiet extra: the placeholder stays "Search songs or artists…". A Spotify result carries one line above it: "From a Spotify link. Pick the right artist."
4. **Playlist links** (`list=`) play the one video; importing a playlist is a separate feature and is not built.

## Why

The user pasted the exact video they wanted; any rule that second-guesses it feels broken. Making catalogue links resolve through search keeps one playback path.
