## 1. Design (this change)

- [x] 1.1 Proposal, design, requirement deltas and screens for Lamplight (`docs/design/library/`, `openspec/changes/town-library-inside/`).
- [ ] 1.2 Open questions answered (entry points outside Town; past readers of disconnected hosts).
- [x] 1.3 Design approved: Lamplight replaces v3 ([decision of 2026-12-04](https://github.com/IvoryHeart/herdr-world/pull/1609#issuecomment-7396311049)).

## 2. Service

- [x] 2.1 Per-agent counts by kind (instructions, rules, memory) in the memory catalog, derived from sources, associations and per-harness load; tests with hidden, empty and refused files.
- [x] 2.2 Past readers from Apartments residents whose harness has a memory adapter, newest first; they add no sources and show only shelves the catalog already holds.
- [x] 2.3 Add the new read-only fields to the API documentation and the CLI list output.

## 3. Town (Lamplight)

- [x] 3.1 Open the Library in place as a hall on the shared mechanism of Places that open in place, with its own header, host picker and Close (`Esc`, shared `stepTo(0)`); it stays open on zoom and pan; remove it from the place window; keep the exterior, lot, sign and Town entry points.
- [x] 3.2 Circulation desk: search focused on open, `/` and typing anywhere, results for readers, books, lines and made things with ↑/↓/Enter, match marks on the Stacks, project chips and More projects.
- [x] 3.3 Reading room: one table per project, every reader with Instructions · Rules · Memory counts (disabled with a reason where a harness has no kind), at most 12 lamps per table, the Visitors' book of past readers.
- [x] 3.4 Light and the reader's card: lit and dimmed books, card tabs and Not counted, Only X's books, Compare with… (A, B, AB; Only A, Only B, Both).
- [x] 3.5 Stacks: Yours, project and Agents cases with plaques, shelves and book rows, shut cases and Open all cases, Create and Add a note.
- [x] 3.6 The desk: open book (Read by, readers' lamps lit; Edit, Save, Delete, Load latest, read-only `.mdc`, refused files), made thing, results, and the Made by agents notice board.
- [x] 3.7 Entry points outside Town (Board's hub, agent window settings, Settings and the command box, the "Made" summaries on Desk, Town and Chat) switch to Town and open the Library at their host and reader.
- [x] 3.8 Phone and narrow laptop: Readers, Shelves and Made tabs, bottom sheets, ‹ Town, 44 px targets; the desk floating over the Stacks at 1179 px and below.
- [x] 3.9 Art per the design's rules: painter colours, integer pixel scales, dithered light, close-up readers, day and night; 190 ms rise, no loops, no animation under reduced motion; long lists in the shared in-place scroll area.
- [x] 3.10 Remove the v3 art and code Lamplight replaces.

## 4. Docs

- [x] 4.1 `world-memory` and `town` notes: code paths, controls and edge cases.
- [x] 4.2 Help entry for the Library with pictures.

## 5. Synchronize

- [x] 5.1 With task 3.1, once `town-place-windows` is archived, add a MODIFIED delta removing the library from "Town place buildings open their windows" and "One Town place window".
