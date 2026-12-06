# 010 — Artist identity is proven by songs, never guessed from a name

> **Type:** Decision (ADR) · **Status:** Binding · step 1 being built 2026-12-07 · Supersedes the identity part of [004](./004-artist-profile.md).

**User pain (2026-12-07):** search is weak because artist profiles often show the wrong artist, especially small and underground Danish acts. The user wants the best way to do this, not another patch.

## Why it goes wrong today

Opening an artist passes only a **name** (plus maybe a YouTube channel). `resolveArtistIdentity` then:
- takes the first Deezer artist whose name matches exactly (namesakes win by fan count),
- takes `mbid` and the canonical name from Last.fm **by name** (an mbid then raises confidence to "high", and bios/country/tags hang off it),
- caches the result **by name**, so one wrong answer sticks for every song by any namesake.

Measured 2026-12-07: MusicBrainz's own URL link for Deezer artist 327806 (the Danish rapper Mas) points to "MAS, lo-fi beatmaker". Name-keyed and link-keyed metadata are both unsafe for small artists; only the songs agree.

## The rule

1. **A catalog id (Deezer artist id) proven by a song is the identity.** We almost always know a song: the one playing, the search result, the history row. Deezer search for `artist + title`, match the normalized title and artist (or a featured contributor), and take that track's artist id. Tested 2026-12-07 on Mas, Gilli (incl. as a feature on Lord Siva "Lighter"), Branco, Specktors, Kim Larsen & Kjukken, and Andy & Lucas: all correct.
2. **Evidence beats memory.** If a song proves a different id than the cache or a recent-artists entry, the song wins and the cache is corrected.
3. **Search query without a song:** rank exact-name candidates by how many of their top tracks appear among the search results and the user's own history for that name. A clear winner opens. A tie shows the existing picker, and the choice is remembered.
4. **Everything hangs off the id:** portrait, Popular, discography, related artists. Caches are keyed by id, not by name.
5. **Secondary metadata must agree with the songs.** A bio, country, or tags from MusicBrainz, Last.fm, or Wikipedia are shown only if that source's artist shares release titles with the Deezer catalog. Otherwise show nothing. No bio is better than someone else's bio.
6. **Underground fallback:** if no Deezer artist is proven, the YouTube "Artist - Topic" channel is the identity. Never borrow a namesake's Deezer page.
7. **The user can correct it:** "Not this artist?" on the profile opens the candidates, and the pick is sticky.

## Steps

1. Song evidence in `resolveArtistIdentity` (+ evidence beats cache), wired from the player, Now Playing, search results, and history. *(2026-12-07)*
2. Search-query ranking by top-track overlap (rule 3).
3. Cross-checked bio/country/tags (rule 5); drop the Last.fm-by-name mbid.
4. Id-keyed discography cache, Topic-channel fallback, and "Not this artist?" (rules 4, 6, 7).
