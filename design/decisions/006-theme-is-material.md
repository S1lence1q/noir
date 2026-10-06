# 006 — The graphics theme changes the material, never the object

> **Type:** Decision (ADR) · **Status:** see its own Status line · **Reviewed:** 2026-10-06 · Decisions are history by nature; the Status line says if it still binds.

**Status:** Decided and built (2026-10-06, Opus, from the design review T2). Binding.

## What happened

Settings › Graphics (Heat / Grain) started as a Now Playing choice and was then extended to the Home hero and the History hero by sharing one component, `NoirGrainField`: the playing song's cover, re-drawn as grain. In Grain, Home, History and Now Playing therefore all showed the same picture, and a pale or flat cover became a dotted textile or a smooth gradient.

## Decision

Every surface owns **one object**. The theme only decides what that object is made of:

| Surface | Object | Heat | Grain |
|---|---|---|---|
| Home hero | The NOIR mark on the playing song's field | Spray mark, turns slowly while playing | The same mark as 1-bit ordered dither (Bayer 8×8, ~4 px cells), turning at the same speed |
| History hero | This week's plays of the song: a ribbon with a bead per play | Heat ramp + grain | The same shape as ordered dither in the field's partner ink |
| Now Playing | The cover's own atmosphere (D1: atmosphere around real art) | Blurred cover + colour wash | The cover as ordered dither |
| Settings preview | The Home hero's mark | Spray | Dither |

Only Now Playing may turn the cover itself into atmosphere. Its brightness is capped by the cover's lightness so pale covers stay dark-led.

Hero fields never use Ember: an asterisk on Ember is the Favorites cover, which has to stay recognisable everywhere.

## Why

- `05-visual-language.md`, "Lesson: one object, one field": one bold shape on a flat field works; cover-derived pictures don't.
- `HANDOFF.md`: each surface gets its own object; borrowing one surface's graphic for another reads as stolen.
- The user's choice still means something on every hero (the PROJECT_STATE §6 wish), without three surfaces showing the same image.
- The dithered mark turns like the spray one (user, 2026-10-06: same object, same motion). It is redrawn as it turns — the shape rotates, the 1-bit grid stays square on the screen — because a rotated bitmap would tilt the grid and stop reading as dither.

## Code

`utils/markDither.ts` (`renderDitheredMark`, `MARK_ARMS`), `NoirHomeHero` (`material`), `NoirHistoryHeat` (`material`), `NoirSettingsView` previews, `coverLightness()` in `utils/ditherCover.ts`. `NoirGrainField` was deleted.
