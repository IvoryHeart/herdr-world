# Parity checklist (design D13, task 8.1)

The checks D13 asks for before the desktop default switches to the World
view, with where each stands at checkpoint 8 prep. A gap names what closes
it.

| Check | Status | Evidence |
| --- | --- | --- |
| Every Needs you action works from the World view | Passes | Needs you is the shell's (`NeedsYouTab.tsx` in `WorldControlPlane.tsx`), the same in every view: answering, Chat, Terminal, the asker's actions and attachments. Next (N, Shift+N) steps through it and flies the camera to the agent (`IslesLayer.tsx`, `IslesOverlay.dom.test.ts`). No Needs you action names a view. |
| Every Town peek action works from the World view | **Gap: Move** | The World view shows Town's peek (`spatial/peek/TownPeek.tsx`) with every action but Move ("Move the agent's desk to another place or room"). Town's move flow (`town/townMoveActions.tsx`, its chooser, menus and toasts) lives in `town/`, which the view boundary keeps out of the World view (`spatial/viewBoundary.test.ts`). Closes by moving the move flow to `spatial/` (as D6 moved the place models) and passing `onMove` from `IslesLayer.tsx`. |
| Every adopted place is reachable; the rest open what Town opens | Passes | Apartments, Warehouse and Shipyard open in place from the building, its label and the list tree (`IslesPlaces.dom.test.ts`); the Observatory, Library, University and Post office open Town's windows until they are adopted (task 6.2). |
| Keyboard and screen-reader journeys pass | Passes in a React DOM; real-Chrome journeys are task 8.5 | `IslesOverlay.dom.test.ts` (keys, list tree, controls, menus), `IslesCard.dom.test.ts` (focus in and back), `IslesPlaces.dom.test.ts` (each place's levels and focus), `IslesCalm.browser.test.ts`. |
| CI scale lane within its counts at both fixtures; the WebGL fallback passes | Passes | `IslesScaleTown`, `IslesScaleThirty` (draw calls, labels, one context, memory after 20 switches, places opened and closed) and `IslesFallback` are green on the branch's CI. |
| p95 frame time within budget on a real GPU (D2) | Passes | Measured on the preview host: AMD Radeon RX 6700 XT through ANGLE Vulkan, Chrome 158, 1440×900, 60 Hz. At rest p50 and p95 16.7 ms; with Apartments, the Warehouse or the Shipyard open p95 16.7–16.8 ms (vsync jitter), no frame over 20 ms. The scale page's two fixtures: p50 16.7 ms, p95 16.7 ms (Town) and 16.8 ms (thirty hosts). The owner's own machine, if it is another, is measured at checkpoint 8. |
| After 20 view switches: one context and stable `renderer.info` counts | Passes | The scale lane's switch step (`testing/isles-scale/islesScaleCase.ts`). |

## The switch itself (task 8.2)

Built: the root, unknown paths and invalid view values open the World view
on the desktop layout when the hardware WebGL2 probe passes, else Town, and
always Town on the phone layout; decided once per page load. The World
view's feature declares it (`features/world/mount.tsx` `opensFirst`), and
routing asks the view features (`worldViewRouting.ts` `defaultWorldView`).
On CI's software GL the probe fails, so suites that open the root still
get Town. Tests: `features/world/opensFirst.dom.test.ts`.

The `shell-navigation` delta was re-checked against main on 2026-12-03:
main has not changed that capability since the branch's last merge.
