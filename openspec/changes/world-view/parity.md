# Parity checklist (design D13, task 8.1)

The checks D13 asks for before the desktop default switches to the World
view, with where each stands at checkpoint 8 prep. A gap names what closes
it.

| Check | Status | Evidence |
| --- | --- | --- |
| Every Needs you action works from the World view | Passes | Needs you is the shell's (`NeedsYouTab.tsx` in `WorldControlPlane.tsx`), the same in every view: answering, Chat, Terminal, the asker's actions and attachments. Next (N, Shift+N) steps through it and flies the camera to the agent (`IslesLayer.tsx`, `IslesOverlay.dom.test.ts`). No Needs you action names a view. |
| Every Town peek action works from the World view | Passes | The World view shows Town's peek (`spatial/peek/TownPeek.tsx`) with every action, Move included: the move flow moved to `spatial/move/` (chooser, menus, team actions, confirmation and requests), and `IslesLayer.tsx` passes `onMove`. M on an agent in the list moves the agent, as M on a Town target does (`IslesOverlay.tsx`). Moving rooms within a building stays Town's (`town/townRoomPlaceActions.ts`). Tests: `isles/IslesLayer.dom.test.ts`. The peek's Next steps through Needs you only: the World view has no reception queue. |
| Every adopted place is reachable; the rest open what Town opens | Passes | Apartments, Warehouse and Shipyard open in place from the building, its label and the list tree (`IslesPlaces.dom.test.ts`); the Library, University and Post office open Town's windows, and the Observatory shows Town and opens Town's own in place, until they are adopted (task 6.2). |
| Keyboard and screen-reader journeys pass | Passes in a React DOM; real-Chrome journeys are task 8.5 | `IslesOverlay.dom.test.ts` (keys, list tree, controls, menus), `IslesCard.dom.test.ts` (focus in and back), `IslesPlaces.dom.test.ts` (each place's levels and focus), `IslesCalm.browser.test.ts`. |
| CI scale lane within its counts at both fixtures; the WebGL fallback passes | Passes | `IslesScaleTown`, `IslesScaleThirty` (draw calls, labels, programs, one context, places opened and closed) and `IslesFallback` are green on the branch's CI. |
| p95 frame time within budget on a real GPU (D2) | Passes | Measured on the preview host: AMD Radeon RX 6700 XT through ANGLE Vulkan, Chrome 158, 1440×900, 60 Hz. At rest p50 and p95 16.7 ms; with Apartments, the Warehouse or the Shipyard open p95 16.7–16.8 ms (vsync jitter), no frame over 20 ms. The scale page's two fixtures: p50 16.7 ms, p95 16.7 ms (Town) and 16.8 ms (thirty hosts). The owner's own machine, if it is another, is measured at checkpoint 8. |
| After 20 view switches: one context and stable `renderer.info` counts | Passes | The scale lane's switch step (`testing/isles-scale/islesScaleCase.ts`) asserts one context and the same geometry and texture counts after the first and the last switch. The JavaScript heap is recorded only, without a forced garbage collection, so it is not evidence either way. |

## Visual parity (task 8.5)

The checks above prove behaviour, not the look. Before the default switch
the design's ten screens (design, Screens) are retaken from the branch,
side by side with the prototype's, and reviewed by the owner.

- **Branch:** open `/world?scene=world-preview&townWarehouseFixture&shipyardFixture&apartments-preview=blocks&usageFixture&memoryFixture`
  on a preview. The scene and every switch stay in the page; all data is
  synthetic.
- **Prototype:** `docs/design/world-view/prototype.html` with its deep links
  (`docs/design/world-view/README.md`).
- **The ten screens**, branch framing first:
  1. Archipelago at dusk: the overview.
  2. An island: Buildbox from the island chooser, zoomed in once.
  3. The home island: the overview zoomed in twice.
  4. Desk close-ups: Studio's api house, zoomed in three times.
  5. Library at night: the Library.
  6. Apartments, level 1.
  7. Warehouse loading floor.
  8. The harbour (`inside=shipyard`).
  9. The Observatory (`inside=observatory&level=2`). Main's observatory (#1601)
     opens inside Town with its limits hall instead of the dome's sky chart;
     the World view shows Town for it until it is adopted.
  10. Phone, the Post office.
- **When:** after each fidelity commit and before checkpoint 8. The PR
  posts the pairs; a pair passes when the owner says it does.

| Screen | Status |
| --- | --- |
| 1–10 | First pairs posted with fidelity commit 1; the art, interiors and phone fixes (fidelity commits 2–5) come next |
| Findability | Fidelity commit 2: the town centre's ring, the empty quay with GitHub off, place names at island distance and the University's Coming soon card; screens 1 and 3 posted again |

## The switch itself (task 8.2)

Built: the root, unknown paths and invalid view values open the World view
on the desktop layout when the hardware WebGL2 probe passes, else Town, and
always Town on the phone layout; decided once per page load. The World
view's feature declares it (`features/world/mount.tsx` `opensFirst`), and
routing asks the view features (`worldViewRouting.ts` `defaultWorldView`).
On CI's software GL the probe fails, so suites that open the root still
get Town. Tests: `features/world/opensFirst.dom.test.ts`.

A desktop the probe accepted that still cannot draw (no context for
three.js, a context lost before the first frame, a chunk that does not
arrive, World updated meanwhile) opens Town in the World view's place, its
address replaced, with no error, when the page opened at the root; asked
for by `/world` or switched to, the gate says why and offers Town and
Retry (`isles/IslesGate.tsx`, `defaultOpening.ts` `inDefaultOpening`;
tests: `isles/IslesGate.dom.test.ts`).

The `shell-navigation` delta was re-checked against main on 2026-12-03:
main has not changed that capability since the branch's last merge.
