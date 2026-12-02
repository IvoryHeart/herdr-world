## 1. Design (this change)

- [x] 1.1 Proposal, design, requirement deltas and prototype screens in `openspec/changes/archipelago-view/`.
- [ ] 1.2 Owner decisions on the design's open questions (name and icon, civic placement, quality setting).
- [ ] 1.3 Design approved.

## 2. Shell

- [ ] 2.1 Let a view feature sit before Town in the desktop switcher and `WorldMobileNav`; add the `archipelago` view feature (`web/src/features/archipelago/mount.tsx`), its `/archipelago` route in `worldViewRouting.ts`, and keep Town as the default.
- [ ] 2.2 Pin three.js; measure the lazy chunk and add the web asset budget history line; `bun run notices:generate`.

## 3. World and grammar

- [ ] 3.1 Deterministic layout in shared code (islands, plots, roads, bridges, stops) with unit tests for stability and growth at the edge.
- [ ] 3.2 Scene: islands, sea, sky dome and daylight keyframes from Town's daylight setting; merged static geometry and instancing; frame loop on `web/src/clock.ts`.
- [ ] 3.3 Hosts, health and bridges with a lane per runtime; stale hosts greyed with raised drawbridge.
- [ ] 3.4 Houses, tower blocks, window light, smoke; agents placed by state with walking and lanterns; leads with threads.
- [ ] 3.5 Trucks, check gantries, Warehouse bays and the Shipyard piers from published facts; the bus and stops from the bin.
- [ ] 3.6 DOM labels: island, house, landmark, pins with decluttering; inert when hidden.

## 4. Places

- [ ] 4.1 Shared open-in-place mechanism: shell fade, dim, level 2 growth, path, Back/Escape, zoom-out fold without jump, room lights, per-place search.
- [ ] 4.2 Library, Apartments, Warehouse, Shipyard, Observatory, University and Post office, reusing each place's Town cards and wording.
- [ ] 4.3 Close-up characters (look resolution shared with Town) with the inside poses and desk-level switch with hysteresis.

## 5. Instruments, phone and access

- [ ] 5.1 Needs you, Next, shell search, minimap, island framing keys, Spend lens.
- [ ] 5.2 Phone: choosers, bottom sheets, 44 px targets, bloom off.
- [ ] 5.3 Calm and reduced motion: nothing loops, figures arrive, levels appear.
- [ ] 5.4 WebGL2 failure and context loss fall back to Town; render pause when hidden and idle.

## 6. Verification

- [ ] 6.1 Unit tests for layout, grammar mapping (state → place, PR state → road position) and label culling.
- [ ] 6.2 Browser tests for switching views, opening each place at both levels and stepping out, and the phone choosers.
- [ ] 6.3 Performance lane: draw calls and frame time at rest and with a place open, desktop and phone profiles.
- [ ] 6.4 The cross-view test still passes unchanged (the view adds no fact).

## 7. Docs

- [ ] 7.1 `world-surfaces/archipelago` notes: code paths, controls, shortcuts and edge cases; `shell-navigation` notes for the switcher order.
