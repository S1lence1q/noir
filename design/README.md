# NOIR — Design documentation

**Start here to find out what is true.** Every document has a type and a status. If a document is not in the "Current" part of the table below, do not treat it as how the app is today.

## The four types

| Type | Meaning | How to treat it |
|---|---|---|
| **State** | What exists / what is left. Kept true on every change. | Trust it. If the code disagrees, the doc is a bug: fix it. |
| **Rules** | Binding design direction and standards. | Follow them. Change only through a written decision. |
| **Reference** | Stable background (why, vocabulary, how a part works). | Read for context; verify against code before relying on a detail. |
| **Archive** | Historical snapshot, marked `ARCHIVED` at the top. | Never use as current. Read only for the reasoning behind a past choice. |

## Current documents

| Document | Type | What it is |
|---|---|---|
| [`../PROJECT_STATE.md`](../PROJECT_STATE.md) | **State** | What is built: screens, systems, key files, working rules. |
| [`POLISH.md`](./POLISH.md) | **State + Rules** | The single punch list (open bugs/finish), the latest audit, and binding decisions **D1–D5**. |
| [`CHARTS.md`](./CHARTS.md) | Reference | Chart snapshots, daily refreshes, deployment gate and recovery after a long project break. |
| [`HANDOFF.md`](./HANDOFF.md) | **Rules** | Start-here for a new chat: taste, do/don't, how we work. |
| [`05-visual-language.md`](./05-visual-language.md) | **Rules** | Locked visual direction: grain, dither, mark, surfaces. |
| [`08-craft.md`](./08-craft.md) | **Rules** | The six states, copy, motion, micro-interactions, checklist. |
| [`decisions/`](./decisions/) | **Rules** (history by nature) | One ADR per decision; each has its own Status line. Latest: [011](./decisions/011-apple-catalog-splits-namesakes.md) — Apple's catalog separates namesakes that Deezer merges, so profile content comes from an Apple id proven by a song; [010](./decisions/010-artist-identity-from-songs.md) — a song proves the artist, never a name alone; [009](./decisions/009-lyrics-return.md) — lyrics briefly explain a missing result, return the cover and remember the choice; [008](./decisions/008-mixes-row.md) — Home mixes are a row, not a fan; [007](./decisions/007-links.md) — a pasted link plays what it points at; [006](./decisions/006-theme-is-material.md) — the graphics theme changes the material, never the object. |
| [`01-principles.md`](./01-principles.md) | Reference | Creative north star, graphics hierarchy. |
| [`06-product-vision.md`](./06-product-vision.md) | Reference | The engine/features vision (largely realized). |
| [`LYRICS_ENHANCEMENT_PLAN.md`](./LYRICS_ENHANCEMENT_PLAN.md) | Reference | Read **§0 and §0b only**: lyrics sources, what was tried and ruled out, parked ideas. |
| [`night/`](./night/) | Brief + log | The 2026-12-08 night run: `BRIEF.md` (what an unattended run works on, its rules) and `LOG.md` (what it did, in Danish, for review). |
| [`REVIEW_BRIEF.md`](./REVIEW_BRIEF.md) | Brief | Kick-off brief for a full design review (what to read, how to review, what to produce). |
| [`boards/`](./boards/), [`references/`](./references/) | Reference | Direction boards (A+B chosen) and mood references. |
| [`audit/`](./audit/) | Reference | Screenshots from the 2026-09-27 audit (**old UI**); `AUDIT_2026-12-07.md`; [`AUDIT_2026-12-08.md`](./audit/AUDIT_2026-12-08.md) (night run: findings, fixed and open; open ones also in `POLISH.md`). |
| [`night/`](./night/) | Brief + log | `BRIEF.md` (the night run's task) and `LOG.md` (Danish, for the user's morning review). |

## Archive (do not use as current)

[`archive/`](./archive/) holds: `02-architecture` (the pre-build shell plan, now built), `04-north-star` (superseded goal/phases), `07-roadmap` (all phases done), `09-surface-audit` (screens that have since been redone), `REVIEW_2026-10-06` (the full design review; all its batches built), `STATES_AUDIT` (gaps since closed), `tickets/` (finished ticket specs), and the long changelog prose from the old PROJECT_STATE.

## Upkeep rules (the system)

The failure we are avoiding: a document that *looks* current but describes an older app. Four rules keep that from happening.

1. **One place per kind of truth.**
   *What exists* → `PROJECT_STATE.md` §4. *What is left, bugs, audit findings* → `POLISH.md`. *Visual/behaviour rules* → `05` / `08` / `decisions/`. Do not describe the same thing in two places; link instead.
2. **Update in the same commit as the change.**
   Add/remove/reshape a screen → `PROJECT_STATE.md` §4. Fix or find something → `POLISH.md` (tick or add). Decide something about direction → a short `decisions/NNN-*.md` (and a line in the table above if it is new).
3. **Every doc carries a banner under its title.** `Type · Status · Reviewed <date>` (living docs) or `ARCHIVED <date> — historical, not current` (archive). When you read a doc and confirm it is still right, bump *Reviewed*; when it is no longer right, fix it or archive it **in that turn** — don't leave it.
4. **Snapshots are archived, not edited.** An audit, a roadmap, a ticket log or a "done this round" list describes one moment. When it has been acted on, move it to `archive/` with the banner (`git mv`, fix links). Findings that are still open are copied into `POLISH.md` first.

**Review cadence:** at the start of any big review or redesign pass, re-read this table, check each *Current* doc's banner date, and archive or fix anything older than the last big change. (Dates on a doc are a prompt to check, not proof it is right.)

## What this documentation is not

A pixel-perfect spec, a complete design system, or a task checklist. Direction lives here; the built screens and `src/styles/` tokens are the final record once something is proven.

## Source of truth, in order of authority

1. **The running app and the code** — what actually happens.
2. **`PROJECT_STATE.md` and `POLISH.md`** — the maintained description of it.
3. **`05-visual-language.md`, `08-craft.md`, `decisions/`** — what it should look and feel like.
4. **Reference docs and boards** — background and mood.
5. **Archive** — history only.
