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
| CI scale lane within its counts at both fixtures; the WebGL fallback passes | Passes | `IslesScaleTown`, `IslesScaleThirty` (draw calls, labels, one context), `IslesSwitchesTown`, `IslesSwitchesThirty` (one context, steady memory after 20 switches), `IslesPlacesTown`, `IslesPlacesThirty` (places opened and closed) and `IslesFallback` are green on the branch's CI. |
| p95 frame time within budget on a real GPU (D2) | Passes | Measured on the preview host: AMD Radeon RX 6700 XT through ANGLE Vulkan, Chrome 158, 1440×900, 60 Hz. At rest p50 and p95 16.7 ms; with Apartments, the Warehouse or the Shipyard open p95 16.7–16.8 ms (vsync jitter), no frame over 20 ms. The scale page's two fixtures: p50 16.7 ms, p95 16.7 ms (Town) and 16.8 ms (thirty hosts). The owner's own machine, if it is another, is measured at checkpoint 8. Taken before fidelity 1's camera (35° field, 48° pitch) and fidelity 3's art; both are measured again at checkpoint 8. |
| After 20 view switches: one context and stable `renderer.info` counts | Passes | The scale lane's switch step (`testing/isles-scale/islesScaleCase.ts`) asserts one context and the same geometry and texture counts after the first and the last switch. The JavaScript heap is recorded only, without a forced garbage collection, so it is not evidence either way. |

## Visual parity (task 8.5)

The checks above prove behaviour, not the look. Before the default switch
the design's ten screens (design, Screens) and a night overview are retaken from the branch,
side by side with the prototype's, and reviewed by the owner.

- **Branch:** open `/world?scene=world-preview&townWarehouseFixture&shipyardFixture&apartments-preview=blocks&usageFixture&memoryFixture`
  on a preview. The scene and every switch stay in the page; all data is
  synthetic.
- **Prototype:** `docs/design/world-view/prototype.html` with its deep links
  (`docs/design/world-view/README.md`).
- **Framing.** Each branch screen adds a page-local `view=` to that
  address, read only under the preview scene
  (`isles/islesPreviewView.ts`): `overview`, `home`, an island's name, or
  `house:<room>`. It puts the camera on the prototype's subject with the
  prototype's turn (0.2 rad) and pitch (overview 0.92 rad, island 0.95,
  house 1.0); the World view's field of view is the prototype's 30°. An
  island, the home one too, is framed as the prototype's shot shows it:
  its depth nearly the screen's height, its front beach in view (the
  prototype's own distances are at its larger scale). The
  panel open in the prototype's shot is opened in the branch's too (Needs
  you on screen 1). What still differs is named per screen below.
- **The screens**, branch address first, then the prototype's deep link:
  1. Archipelago at dusk: `view=overview`, Needs you open, the sky at
     dusk; `#time=dusk&greet=0&calm=1`.
  2. An island: `view=buildbox`; `#view=buildbox&greet=0&tray=0&calm=1`.
  3. The home island: `view=home`; `#view=studio&greet=0&tray=0&calm=1`.
  4. Desk close-ups: `view=house:api`; `#view=api&greet=0&tray=0&calm=1`.
  5. Library at night: the Library, the sky at night;
     `#time=night&inside=library&greet=0&calm=1`.
  6. Apartments, level 1: the Apartments opened in place;
     `#inside=apartments&greet=0&calm=1`.
  7. Warehouse loading floor: the Warehouse opened in place;
     `#inside=warehouse&greet=0&calm=1`.
  8. The harbour: the Shipyard opened in place;
     `#inside=shipyard&greet=0&calm=1`.
  9. The Observatory: `#inside=observatory&level=2&greet=0&calm=1`.
  10. Phone, the Post office: `#inside=post&greet=0&calm=1` on a phone.
  11. Archipelago at night: `view=overview`, the sky at night;
      `#time=night&greet=0&tray=0&calm=1`. Added for the night lights and
      lamps (fidelity commit 3), which screen 5's window over a dimmed
      screen cannot show.
- **When:** after each fidelity commit and before checkpoint 8. The PR
  posts the pairs; a pair passes when the owner says it does. A screen the
  owner accepts as different is listed with the reason and the owner's word;
  until then it is only proposed.

| Screen | Status | Differs from the prototype |
| --- | --- | --- |
| 1. Archipelago at dusk | Posted (fidelity 1–3, 3 review) | The islands spread wide on long bridges, where the prototype's cluster is tight on short ones (fidelity 6); island names carry no status line (fidelity 5); the Town Master stands in the sky at the stage's top left, the view-neutral slot (D13), where the prototype has no figure (fidelity 5) |
| 2. An island | Posted (fidelity 1–3) | Room labels without their agents' state dots, and the island's name without its status line (fidelity 5); no water towers or other yard props; the Town Master in the sky (row 1) |
| 3. The home island | Posted (fidelity 1–3, 3 review) | The town fills the island's middle and the rest is lawn, where the prototype's town reaches its shore with varied heights (fidelity 6); civic buildings without signs on their fronts except the Warehouse's; the island's name without its status line (fidelity 5); the Town Master in the sky (row 1) |
| 4. Desk close-ups | Posted (fidelity 1–3) | Agents small, desks without their agents' names and no work bubbles over them (fidelity 5); the Town Master in the sky (row 1) |
| 5. Library at night | Posted (fidelity 1–3) | Opens the Memory Library window until the Library is adopted (fidelity 7) |
| 6. Apartments | Posted (fidelity 1–4) | Sandstone blocks with a window and a made bed in every flat, a cream balcony rail on each floor, and a lobby with a rug, plants, a board and a bell. Still different: the residents' names and times read from labels, not tags over their beds; there are no "N asleep" plates or roof signs per harness |
| 7. Warehouse | Posted (fidelity 1–4) | A brick hall with crates in their state's colour. Still different: the crates stand on shelves by repository, two storeys a page as Town's Warehouse has them (one model per place, design D6), where the prototype stacks them on the floor by bay; the filter is a board over the roof, not a strip at the top |
| 8. The harbour | Posted (fidelity 1–4) | A desktop looks down over the quay and its piers, each pier's board beside its lighthouse. Still different: the quay runs out to sea with its piers either side, where the prototype's piers run along the shore; no release labels under the ships |
| 9. The Observatory | Posted (fidelity 1–3) | Town's observatory, not the World view's, until it is adopted (fidelity 7) |
| 10. Phone, the Post office | Proposed as accepted different, awaiting the owner's word | Phones open Town at the root, and the Post office is last in D6's adoption order: the World view's phone Post office is a `/world`-only path, so the pair is Town's Post office on a phone |
| 11. Archipelago at night | Posted (fidelity 2, 3, 3 review, 3d) | The sea is the prototype's navy, and windows and lamps glow amber with a tight halo each, not white under a veil; at the overview's distance the lights are small, and the cluster is as row 1 (fidelity 6); the land is lighter under the moon than the prototype's dark green |
| Turning an open place | Fidelity 3d: from every turn step no other building covers an open place's floor, and its own wall facing the camera comes down (`islesCutaway.test.ts`, `islesInPlaceMeshes.test.ts`) | |
| Findability | Fidelity 2: the town centre's ring, the empty quay with GitHub off; the University, once a Coming soon card, now opens its hiring hall and colleges. Fidelity 3: every civic place and the Shipyard named at the home framing, a label first dropping its sign and then stepping aside before it hides (`islesTargets.test.ts`). Review of fidelity 3: from the overview each island's name stands for its places, a label moves at most one label, and the Warehouse's label carries its short sign | |

### The fidelity plan

The audit's five commits, with the review's additions as named items; each
is pushed with CI green, its pairs posted and reported as its own result.

1. The preview scene and this step. Done.
2. No dead ends. Done; the preview's Studio is this machine (its rooms on
   the home island) and its asking and blocked agents fill Needs you.
3. Exterior art: civic silhouettes; houses with windows and doors; roads,
   lamps, bushes, flowers and rocks; shallows and foam; night lights.
   Named items: **haze and glow**, the prototype's fog (120–330 at its
   scale) and its bloom at dusk and night; **labels**, "mobile" and "evals"
   apart, pier names off the bridge, and the home island named. Done, with
   the review of fidelity 2: every place named at island distance, the
   preview's Needs you with the prototype's questions and permission
   prompt, and the island framed at the prototype's distance. Its review's
   fixes: open places clear of the haze; the prototype's water (smooth,
   wide pale shallows, its day, dusk and night colours); lamps and windows
   that glow; place names only at an island's framing; the Library's
   portico, a two-plot Apartments block, a lettered Warehouse plate, a
   street grid, light stones and quieter flowers.
4. Interiors: the Apartments as a brick block with balconies and an empty
   state that reads as a home; the Warehouse and Shipyard against screens 7
   and 8.
5. Readability and phone: larger agents with every mark, the greeting sheet
   never over an open place, the island framed in the free area, a cleaner
   Pull requests highlight; island names with their status line, the home
   island's name at the overview, and the Town Master given a place rather
   than the sky.
6. Island layout and overview framing: a tight cluster with short bridges
   (`spatial/islands.ts` spacing), so screen 1 frames as the prototype's;
   a town that fills its island with varied heights (screen 3).
7. The Library, Observatory and University in place, now that main has
   them (task 6.2); screens 5 and 9 are retaken then.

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
