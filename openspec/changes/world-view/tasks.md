## Delivery

One feature branch, `feature/world-3d`, built by one builder. Each checkpoint
below ends in a review on the branch (independent review of the checkpoint
diff, with screens and the scale lane). Merge `main` into the branch at every
checkpoint. The branch merges to `main` once, after checkpoint 8, with the
owner's word. Tasks are ordered to build in sequence, not to be cut into
separate PRs.

## 0. Design (this change)

- [x] 0.1 Proposal, design, requirement deltas, screens and reference prototype.
- [x] 0.2 Revision after the three reviews and the owner's decisions on #1624.
- [x] 0.3 Owner picks the bridge option (D4: Option A, simple for beginners) and the bus deadline fallback (D9: fixed default trip).
- [ ] 0.4 Design approved.

## 1. Branch start (checkpoint 1)

- [ ] 1.1 Create `feature/world-3d` from `main`.
- [ ] 1.2 Pin three.js, measure the lazy chunk in raw bytes and files, raise `scripts/web-asset-budget.json` once with a history line (owner-approved, reviewed again at merge), `bun run notices:generate`.
- [ ] 1.3 Shell seam with no visible change: the `spatial` view capability and its props; capability checks instead of `view === "town"` in `WorldControlPlane.tsx`, `WorldFoundationApp.tsx` and `web/src/help/helpEvents.ts`; feature order before Town in `WORLD_VIEWS` and the switcher; a view-neutral stage slot for the setup offer and the Town master.
- [ ] 1.4 Extraction with no visible change: move the view-neutral rules into `web/src/world/spatial/` (in-place state machine and path, Next order, pin order, look resolution, actionability, daylight, weather, bus schedule) and the place read models and cards into `web/src/world/places/`; Town behaves identically; add the import-boundary check (no `pixi.js` or Town renderer imports in the World view, no three.js in Town).
- [ ] 1.5 Shared open-place presentation in the shell (place, level, selection, card) so switching views keeps the open place.

## 2. World skeleton (checkpoint 2)

- [ ] 2.1 The `world` view feature (`web/src/features/world/`) and scene (`web/src/world/isles/`), `/world` route, desktop switcher entry; phone navigation unchanged.
- [ ] 2.2 Deterministic layout in shared code from `host_grouping` (Group runtimes), the aggregate hosts, rooms, pins and `TOWN_PRESENTATION_BOUNDS`, with civic places on the home island; unit tests at 1, 9, 30 and 31 groups, removal, reorder, house-to-tower and growth at the edge.
- [ ] 2.3 Scene: islands, sea, sky dome, daylight and weather from Town's settings; merged geometry per island per material; frames through `registerWorldFrames` with a 30 fps ambient cap and ambient sleep; keep-alive across switches and dispose on unrecoverable context loss.
- [ ] 2.4 Hardware WebGL2 probe (`failIfMajorPerformanceCaveat`, injectable), fallback with Town and Retry, chunk-load failure, context loss and restore, hidden-tab pause.
- [ ] 2.5 Visual quality registry entry (Auto, High, Low; Auto downgrade rule) and storage catalogue rows (the setting key; memory rows for caches, interiors, close-ups and camera).
- [ ] 2.6 Scale lane fixtures (Town's fixture and 30 hosts / 300 agents): draw calls, p95 frame time, visible labels, heap and GPU memory at rest, with a place open and after 20 switches.

## 3. Hosts, rooms and agents (checkpoint 3)

- [ ] 3.1 Bridges per Option A (D4): one plain lane while all runtimes are ready, runtime lanes when they differ or on zoom or gate focus, the gate from `WorldHost.state`; stale islands greyed and read-only; empty hosts.
- [ ] 3.2 Houses and tower blocks from published order, pins and presentation bounds; window light by room state.
- [ ] 3.3 Agents from the Office projection's destination and placement with Town's marks; reception per island with Town's bound, order and overflow count; lounge; reception filter; Groups threads; the Town master at the town centre.
- [ ] 3.4 Instanced low-detail figures; close-up characters with the 48 / 40 px switch.

## 4. Labels, access and instruments (checkpoint 4)

- [ ] 4.1 DOM labels (islands, gates, receptions, houses, pins) capped and updated only on camera or fact changes; pin decluttering.
- [ ] 4.2 Keyboard order, list tree, accessible names with state, visible gesture controls, shortcut rules, focus return from the command box and places.
- [ ] 4.3 Agent peek and Inspector from the World view; Needs you and Next; One search results fly the camera; island chooser.
- [ ] 4.4 Lenses: Attention, then Spend and Pull requests.

## 5. Delivery and the bin (checkpoint 5)

- [ ] 5.1 Trucks from published bays (repository colour, reason text, unknown mark), moving on bay changes; merge to the pier; closed fade; GitHub off/signed-out/error states.
- [ ] 5.2 Harbour piers from the Shipyard projection (after the Shipyard pier change ships its model).
- [ ] 5.3 Stops and the bus timed to the published deadline; `world` in `BinView` (`shared/bin.ts`, `server/src/world/bin.ts`); the fixed default trip when no route was measured (service, with a unit test); Undo; no drop on stop.

## 6. Places (checkpoint 6, one review per place)

- [ ] 6.1 Open in place in 3D from the shared mechanism: shell fade, dimming, level 2 growth (the Shipyard's pier rule), stepping out and zoom-out fold, room lights, path rooted at World, focus in and out.
- [ ] 6.2 Each place, after its Town change ships its shared model: Apartments, Warehouse, Library, Observatory, Shipyard, Post office, University. Each runs its place scenarios in both views. Until a place is adopted, pressing it opens what Town opens.

## 7. Calm and phone layout (checkpoint 7)

- [ ] 7.1 Calm and reduced motion: arrivals without walking, cut camera, levels without growth, no loops (including CSS).
- [ ] 7.2 Phone layout when reached by address: stage, bottom sheets, choosers, Town's target sizes, Auto picks Low.

## 8. Merge readiness (checkpoint 8, owner)

- [ ] 8.1 Parity checklist (design D13) passes.
- [ ] 8.2 Desktop default: root, unknown and invalid paths open the World view on the desktop layout when the probe passes; routing tests with an injected probe; PWA `start_url` behaviour.
- [ ] 8.3 Startup budget (`STARTUP_SOURCES`) and the web asset budget reviewed with the owner.
- [ ] 8.4 Docs: `world-surfaces/world-view` notes (code paths, controls, shortcuts, edge cases), `shell-navigation` notes, `docs/TUTORIAL.md` step 4, README first run and Help.
- [ ] 8.5 Browser tests: switching views, each adopted place at both levels and stepping out, keyboard journeys; the scale lane green at both fixtures; published names, appearance and grouping checked with `web/src/world/testing/` helpers.
- [ ] 8.6 Final review and merge of `feature/world-3d` to `main` with the owner's word.
