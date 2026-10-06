# 007 — Links: a pasted link plays what it points at

> **Type:** Decision (ADR) · **Status:** see its own Status line · **Reviewed:** 2026-10-06 · Decisions are history by nature; the Status line says if it still binds.

**Status:** Decided; part 1 built (2026-10-06), part 2 open (`POLISH.md`).

## What happened

A pasted YouTube music-video link found the song, then failed with "No stream found": the player tries to swap every music-video result for an audio version, and when that search found nothing it gave up on the video the user had actually pasted. The track also kept the upload's title, "(Official Music Video)" included, which ran under the bar's buttons.

## Decision

A link is an instruction to play *that thing*, not a search query.

1. **YouTube links** (youtube.com, music.youtube.com, youtu.be, embed): play exactly that video. The track is marked `exact` and is never swapped for another version. The title drops upload noise (`videoUploadTitle`: "(Official Music Video)", "[Lyric Video]", "- Official Video"); credits stay. The artist is the uploader without Topic/VEVO. The song is not reinterpreted ("Artist - Title" is not split: the uploader is often not the artist and a wrong guess is worse than a long title).
2. **Spotify, Apple Music and Deezer track links** (open): these name a song, not a stream. Read the title and artist from the link's own metadata (oEmbed / the catalogue's id lookup), then resolve a stream through the normal search, as a chart track does. They are not `exact`.
3. **Anything else** is not a song link. Say so in a toast ("That link is not a song"); never invent "Streaming Song / Unknown Artist" as today.
4. **Playlist links** (`list=`) play the one video; importing a playlist is a separate feature and is not built.

## Why

The user pasted the exact video they wanted; any rule that second-guesses it feels broken. Making catalogue links resolve through search keeps one playback path.
