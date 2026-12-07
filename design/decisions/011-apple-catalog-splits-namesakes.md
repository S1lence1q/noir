# 011: Apple's catalog separates namesakes, Deezer doesn't

> **Type:** Decision (ADR) · **Status:** Binding · built 2026-12-07 · Extends [010](./010-artist-identity-from-songs.md): a song still proves the artist, but for profile content the proving catalog is Apple's.

## What we found (2026-12-07)

Deezer sometimes puts several real artists under **one artist id**. A song can prove the id, but the id itself is a mix:
- **Trim:** the Danish Trim ("Hanah Montana") shares Deezer 297176 with an Albanian, a UK grime and a pop "Trim" (98 releases). Labels are random distributor names, ISRCs are generic `QT…/QZ…` codes, and the genre is "Rap" for all of them. Nothing in Deezer splits them.
- **Michael Williams:** Deezer 603678 = the Danish rapper (Weezy, Security, *Jack* on WM Denmark) + a singer-songwriter (*Barefootloose*) + an electronic act. In this case the label does split them, but not in Trim's.

On Apple Music (iTunes Search/Lookup API, free, no key, JSONP) every one of these is a **separate artist id**: Danish Trim = 6775645540 (Gucci trøje, Hanah Montana), US Trim = 1785453625, UK = 902599599. Danish Michael Williams = 1445073648 (Nino, Hygger Mig, WILLO). MAS = 1528171184. Its song lookup comes back in roughly popularity order (MAS: Signaler, Ik Tænk, Bare Vent, …) and credits features in `artistName`.

## The rule

1. **A song proves an Apple artist id** the same way 010 proves a Deezer id: search `artist + title` (country `dk`), match the title and the artist/credit, and take `artistId`.
2. **With an Apple id, Popular and releases come from Apple** (`lookup?id=…&entity=song|album`). Deezer stays for portraits, "Fans also like", genres, and as the fallback when Apple has no match.
3. **A bare name with no song** (fresh user types "Trim"): use the search results' songs as weak evidence, then the user's history, then ask ("Not this artist?" lists Apple's namesakes with their top songs, so the choice is obvious). The pick sticks.
4. A release filter on Deezer (label/genre against the proven songs) is **not** the fix: it fails on Trim.

## As built (2026-12-07)

- `services/musicGraph/apple.ts`: search, song proof, songs, own releases (other artists' singles left out), album tracks, namesakes. Every call memoised.
- Evidence order in `resolveArtistIdentity`: the song it was opened from → "Not this artist?" pick (`noir_artist_picks_v1`) → the user's own songs by that name (history, Favorites, playlists) → search-result titles. Search titles may only choose an Apple artist when Apple has one artist with songs by that name **and** it shares a song with the Deezer id. "Michael Williams" search listed another man's song; Apple only has a different "Danjoo".
- Apple keeps empty "ghost" artists (only someone's feature credit). Namesakes count only with at least one song of their own.
- Verified: Trim (pick → Gucci trøje, Hanah Montana, Buli feature; sticks on the next search), Mas (from history → Apple), EsDeeKid, Fuck6ixty, Danjoo (Deezer, no false "Not this artist?"). Michael Williams: Popular right (Deezer), Latest release still a namesake's. Apple's Danish Michael Williams (Nino, Hygger Mig) is another rapper than the one behind Weezy/Security, who seems to be missing from Apple.

## Open questions

- Rate limit: Apple's API allows about 20 calls a minute per IP. Cache by Apple id. Only call it on profile open, never per search keystroke.
- Artwork: Apple gives covers (`artworkUrl100` → `1000x1000bb`). It gives no artist photos, so the portrait stays with Deezer, but only when the Deezer id is proven by the same song.
- The bio rule from 010 (rule 5) is unchanged.
