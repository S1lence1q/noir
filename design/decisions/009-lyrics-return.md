# 009 — Lyrics step aside, then return when available

> **Type:** Decision (ADR) · **Status:** see below · **Reviewed:** 2026-11-04

**Status:** User-selected choreography implemented and verified locally (2026-11-04); not deployed.

## Decision

When lyrics are selected and the next song finishes loading without lyrics, give one small explanation before returning the cover to its normal composition. Show a legible 18 px “No lyrics for this song” beside the existing lyrics symbol. Hold this explanation for 1,100 ms with the cover still. Then the symbol travels to the actual player button over 500 ms as the text fades and cover/title/artist return together over 680 ms. The button receives one soft fill change, without scaling or bouncing. No banner, repeating loader or persistent empty panel.

The lyrics choice remains on. Its button stays interactive with a quiet outline while waiting, and lyrics reopen automatically on the next available song. Clicking it or pressing L can turn the choice off. The cue only happens after a different song with lyrics; no replay on an initial missing result, consecutive songs without text, or opening Now Playing on an already missing song. New results, fast skips, leaving the player and manual off cancel obsolete timers. A loading result is never treated as missing.

Reduced motion keeps the short explanation and remembered choice, with the existing reduced-motion rules removing the symbol flight and cover movement.

## Why

The previous persistent empty column occupied too much of Now Playing. An immediate collapse and disabled grey button felt abrupt and lost the meaning of the listener's choice. One quiet acknowledgement explains the change, then gives the space back to the music.

This replaces the persistent empty-column behaviour introduced during the 2026-11-03 lyrics verification; its earlier notes remain historical evidence of that check.
