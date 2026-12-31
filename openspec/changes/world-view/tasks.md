## Delivery

One feature branch, `feature/world-3d`, built by one builder in parallel
with main: no separate main-first PRs. A draft PR from the branch to `main`
stays open for the branch's life, so every push runs CI.

- **Checkpoints.** Each checkpoint below ends in a review on that PR:
  independent review of the checkpoint diff, screens, the CI scale lane's
  counts, and frame time recorded on the owner's GPU machine.
- **Main.** Main is merged into the branch regularly, at least at every
  checkpoint, and conflicts are resolved there.
- **Merge.** The branch merges to `main` once, after checkpoint 8, with the
  owner's word, as a squash merge with a `feat:` title.

Tasks are ordered to build in sequence, not to be cut into separate PRs.

## 0. Design (this change)

- [x] 0.1 Proposal, design, requirement deltas, screens and reference prototype.
- [x] 0.2 Revision after the three reviews and the owner's decisions on #1624.
- [x] 0.3 Owner picks the bridge option (D4: Option A, simple for beginners); World's bus timing stays as it is (D9).
- [x] 0.4 Round-2 fixes: islands may move (D5), runtime and node states (D3, D4), frame time on the owner's GPU machine (D2), parallel build, desktop default before the D17 follow-ups.
- [ ] 0.5 Design approved.

## 1. Branch start (checkpoint 1)

- [x] 1.1 Create `feature/world-3d` from `main` and open its draft PR to `main` so every push runs CI.
- [x] 1.2 Pin three.js; raise `scripts/web-asset-budget.json` once to the design's upper estimate (about 1.1 MB raw plus the chunk's files) with a history line (owner-approved, re-measured and reviewed at merge); `bun run notices:generate`.
- [x] 1.3 Shell seam with no visible change: the `spatial` view capability and its props; capability checks instead of `view === "town"` in `WorldControlPlane.tsx`, `WorldFoundationApp.tsx` and `web/src/help/helpEvents.ts`; feature order before Town in `WORLD_VIEWS` and the switcher; a view-neutral stage slot for the setup offer and the Town master.
- [x] 1.4 Extraction with no visible change: move the view-neutral rules into `web/src/world/spatial/` (in-place state machine and path, Next order, pin order, look resolution, actionability and press rules, the out-of-fuel rule, the room urgency order, daylight, weather, bus schedule) and the place read models and cards into `web/src/world/places/`; Town behaves identically; add the import-boundary check (no `pixi.js` or Town renderer imports in the World view, no three.js in Town). Only Apartments' cards moved (`places/apartments/`); the Post office, Observatory and Warehouse cards (`TownPostOffice.tsx`, `TownObservatory.tsx`, `TownWarehouse.tsx`) stay in Town, on its renderer and layout, and move to `places/<place>/` with that place in 6.2. The old Town module paths re-export the moved code while the open Town place PRs (#1600, #1601, #1609, #1628) import them; each goes when its PR has landed here and its imports moved.
- [x] 1.5 Shared open-place presentation in the shell (place, level, selection, card) so switching views keeps the open place.

## 2. World skeleton (checkpoint 2)

- [x] 2.1 The `world` view feature (`web/src/features/world/`) and scene (`web/src/world/isles/`), `/world` route, desktop switcher entry; phone navigation unchanged.
- [x] 2.2 Deterministic layout in shared code from `host_grouping` (Group runtimes), the aggregate hosts, rooms and `TOWN_PRESENTATION_BOUNDS` (pins order desks, so they join with the desks in 3.2), with civic places on the home island (first local group, else civic places only); slots in published group order (islands may move); unit tests at 1, 9, 30 and 31 groups for determinism, removal, insertion, reorder, house-to-tower and outgrowing a slot.
- [x] 2.3 Scene: islands, sea, sky dome, daylight and weather from Town's settings; merged geometry per island per material; frames through `registerWorldFrames` with a 30 fps ambient cap and ambient sleep; keep-alive across switches and dispose on unrecoverable context loss.
- [x] 2.4 Hardware WebGL2 probe (`failIfMajorPerformanceCaveat`, injectable, with a test-only override for software GL), fallback with Town and Retry, loading and chunk-load failure states, context loss and restore, hidden-tab pause.
- [x] 2.5 Visual quality registry entry `appearance.visual-quality` (Auto, High, Low; Auto downgrade rule) and storage catalogue rows (the setting key; memory rows for caches, interiors, close-ups and camera). The stage row covers its caches and the camera; interiors and close-ups get their rows with their code (tasks 3.x).
- [x] 2.6 Scale lane fixtures (Town's fixture and 30 hosts / 300 agents), GPU-free: draw calls, visible labels, live contexts and `renderer.info` memory counts after 20 switches, heap; no frame time in CI. Record frame time on the owner's GPU machine with the same fixtures. Give the startup budget estimate for the desktop default. The lane is seven browser tests, one per case so each stays within the browser file budget (`web/src/world/isles/IslesScaleTown`, `IslesScaleThirty`, `IslesSwitchesTown`, `IslesSwitchesThirty` (a quarter-size window), `IslesPlacesTown`, `IslesPlacesThirty` and `IslesFallback.browser.test.ts`, on `web/src/world/testing/isles-scale/islesScaleCase.ts`), because `scripts/scale/` refuses to run in CI; the scale fixtures live in `web/src/world/testing/isles-scale/`.

## 3. Hosts, rooms and agents (checkpoint 3)

- [x] 3.1 Bridges per Option A (D4): one plain lane while all runtimes are ready, runtime lanes (published icons, `HostRuntime.state` mapping, absent = no lane) when they differ, past 240 px or on gate focus; the gate from `WorldHost.state` on machine islands and the runtime's own state on per-runtime islands; empty hosts. Each island bridges to the nearest shown island nearer home, so no bridge crosses an island (`islandBridges`). Lane icons and names and the gate's text come with labels (4.1); gate focus with keyboard access (4.2).
- [x] 3.1b Grey and read-only from each node's `stale` / `actionable` / `viewOnly` through the extracted press rules; whole-island grey only when every node is stale.
- [x] 3.2 Houses and tower blocks from published order, pins and presentation bounds; windows lit per desk by Town's urgency order.
- [x] 3.3 Agents from the Office projection's destination and placement with Town's marks; reception per island with Town's bound, order and overflow count; lounge (pinned desks stay seated); reception filter; Groups threads; the Town master in the view-neutral stage slot (hosted by `IslesGate.tsx` since checkpoint 2). Groups threads draw when a member or group is opened, so they come with peek and Inspector (4.3). Agents in a tower are seen only by their lit window until places open (6.1). Town's actor queue keeps its scene clock for its own order; the queue order rule and the page's waiting record are shared.
- [x] 3.4 Instanced low-detail figures; close-up characters with the 48 / 40 px switch.

## 4. Labels, access and instruments (checkpoint 4)

- [x] 4.1 DOM labels (islands, gates, receptions, houses, pins) capped and updated only on camera or fact changes; pin decluttering.
- [x] 4.2 Keyboard order, list tree, accessible names with state, visible gesture controls, shortcuts registered in the shortcut editor, focus return from the command box and places.
- [x] 4.3 Agent peek and Inspector from the World view; Needs you and Next; One search results fly the camera; island chooser.
- [x] 4.4 Lenses: Attention, then Spend and Pull requests.

## 5. Delivery and the bin (checkpoint 5)

- [x] 5.1 Trucks from published bays (repository colour, reason text, unknown mark), moving on bay changes; merges read from the Shipyard projection's merged-waiting list; closed fade; GitHub off/signed-out/error states.
- [x] 5.2 Harbour piers from the Shipyard projection (after the Shipyard pier change ships its model).
- [x] 5.3 Stops and the bus fitting its drive into the published trip; `world` in `BinView` (`shared/bin.ts`, `server/src/world/bin.ts`); Put back; no drop on stop.

## 6. Places (checkpoint 6, one review per place)

- [x] 6.1 Open in place in 3D from the shared mechanism: shell fade, dimming, level 2 growth (the Shipyard's pier rule), stepping out (Back, Escape, the path, and Close; the zoom-out fold was removed when an open place came to stay open until closed, #1665), room lights, path rooted at World, focus in and out.
- [x] 6.2 Each place, after its Town change ships its shared model: Apartments, Warehouse, Library, Observatory, Shipyard, Post office, University. Each runs its place scenarios in both views. Until a place is adopted, pressing it opens what Town opens. Adopting a place moves its cards and panels into `places/<place>/` (D6), off Town's renderer and layout.
  - All seven are adopted, each with its shared model in `places/<place>/` and its World view in `isles/` (`islesApartments.tsx`, `islesWarehouse.ts`, `islesLibrary.tsx`, `islesObservatory.tsx`, `islesShipyard.ts`, `islesPost.tsx`, `islesUniversity.tsx`). Town's place tests run on the shared models; in the World view `isles/IslesPlaces.dom.test.ts` runs each place's open, level 2, card and close scenarios through the view's own hooks and overlay. The real-Chrome places case (`IslesPlacesTown` / `IslesPlacesThirty`) opens the Apartments, Warehouse and Shipyard within their draw-call budget; real-Chrome scenarios for the other four stay with 8.5.
  - No dead ends (fidelity 2): the town centre opens the center ring, the same ring as Town's (`spatial/center/`, its Buildings listing the World view's places); with GitHub off or signed out the harbour's quay stands empty, its label the Warehouse's sign, and opens Integrations; place names outrank houses' at island distance and an island's name stands on its front beach. The University opens its hiring hall and colleges (no Coming soon card).

## 7. Calm and phone layout (checkpoint 7)

- [x] 7.1 Calm and reduced motion: arrivals without walking, cut camera, levels without growth, no loops (including CSS).
  - Calm is Town's calm setting or the system's reduced motion (`isles/islesCalm.ts`). Figures in the World view are placed, never walked, under any setting.
- [x] 7.2 Phone layout when reached by address: stage, bottom sheets, choosers, Town's target sizes, Auto picks Low.
  - The rail, the More button and the sheets above the dock are shared with Town (`spatial/StageMoreButton.tsx`, `spatial/peek/usePeekPlacement.ts`, `spatial/inPlaceChrome.css`), so Town's phone sheets moved above the dock too. Checkpoint 6 review fixes folded in: SC1 to SC4 and N1 to N5; N6 (real-Chrome place scenarios) stays with 6.2.

## 7b. Prototype port (request of 2026-12-08)

"As close to the prototype as possible in all aspects and elements", judged screen by screen against the prototype's captures (`parity.md`); each step is an "As built (port …)" entry in the design.

- [x] 7b.1 Figures: the prototype's peg figures seated at their desks in each agent's look, its lantern in the mark's colour; close-up figures at 48 / 40 px.
- [x] 7b.2 Frame: World's bar stays; the prototype's bottom glass dock (lens, time of day, turns, All, Next) and top right (Find or act, chimes, Spec, Needs you); everything else folds into the dock's More, on desktop and phone; an open place keeps the whole frame.
- [x] 7b.3 Camera: each island, place and level framed as the prototype frames it, in the free area its card, dock and (on a phone) path, search, bar and tray leave.
- [x] 7b.4 Search fields and choosers in the places: the Apartments, the harbour, the Library, the Post office and the University's colleges, each over World's published facts.
- [x] 7b.5 Minimap: the desktop's map of the archipelago at the bottom left, drawn from what the stage draws; a press flies the camera there.
- [x] 7b.6 University: the hiring hall (World's saved profiles; Hire opens World's launcher) and the colleges (a floor per published harness, its skills, MCP servers and models), its college chooser and search.
- [x] 7b.7 Work bubbles: each working agent's step over its desk, leaning as the prototype's and laid out clear of the stage's edge, its neighbours and the other labels.
- [x] 7b.8 Decided 2026-12-09: the dock's first lens keeps the name Attention; on a phone World's usual bars stay, and the view's controls are Town's camera rail with the turns (design D14), clear of the card and the tray.
- [x] 7b.9 The phone offers the World view in every switcher (bottom navigation, Zen's view menu, command box), first before Town; the root on phones still opens Town.
- [x] 7b.10 Pressing what you see (try 2): presses and hovers go to the figure, desk or building they land on, and the buildings in front of the hovered, focused or selected one are drawn see-through and let a press through, from every camera turn (design D11).
- [x] 7b.11 Every room named (try 2): a 14-tab room on a crowded island, its tower's tall plate where the island's name stood from some turns, lost its label; room plates now go before the island's name, which steps beside them, and a test names all twenty rooms from every turn (design D8).
- [x] 7b.12 Several agents at one desk (try 2): a shared desk's agents sit side by side, each pressed on its own stretch of the desk, and the peek (Town's and the World view's) lists the desk's other panes, each with its state and its own Open terminal (design D11).
- [x] 7b.13 The phone rail kept (port 44): its rows are measured from its band on every resize, so a live switch between Zen and the bars keeps it a rail; the overview frames left of it and an open place is drawn in the width it leaves; its menu is "Lenses and islands", apart from World's More options (design D14).
- [x] 7b.14 Port 45: a building's label hovered or focused draws the buildings in front of it see-through, as its walls hovered do; labels from behind a house open close up are not drawn over its floors; a hovered figure or desk is outlined on the stage; the desk list's shell pill and heading read on both peeks; a college's or the concierge's plate keeps its name whole in a place framed beside a phone's rail, which keeps one column there; an island's name at the screen's edge steps in (design D11, D14).
- [x] 7b.15 Port 46: the arrow keys on the map step into its list, and a label focused is the keyboard's target (its building fades what hides it); the hover mark is a ring with a glow on the floor under the figure or desk; a room's close-up holds the whole house on a narrow screen and stands left of a phone's rail; the Residents board keeps each block's count; the phone's Hiring hall chip clears the bottom plaque (design D11, D14).
- [x] 7b.16 Phone try 3: this machine's rooms are named from the first view and a pressed island names its rooms from any distance, the biggest first; the label the keyboard is on steps out from under the furniture; close-ups and a pressed island stand in a phone's free band and the overview holds every island beside the rail; on a phone choosing a search result closes the list; the phone rail is five, with zoom and the sky in World's More; the More sheet's rows share one icon column and label edge (design D2, D14).
- [x] 7b.17 Phone try 3, the real data: on each named island its focused room and its biggest are named before any pin or smaller room; the room the keyboard or a search reached hides the labels behind it, open or not; the More sheet has no step above Workspaces; the sky panel's options keep their columns and its glass hides the scene's labels; the dock's island rows put their number key at the row's end (design D2, D14).
- [x] 7b.18 Every island is named, full where it fits and compact (keeping its status words) otherwise, never over another island's buildings or built middle: full labels in place first, then compact names in place or walked off their own beach, then walked full labels only in room no other island's name needs, and last an island's compact name insists on its own island; a phone's overview frames the islands so that room is left by the rail (design D2, D14).
- [x] 7b.19 Owner try 4, desks face the street: every agent sits with its back to the street and its monitor faces the viewer, the lit screen on the monitor's face; a tower's agents become close-up figures once its front comes off (design: as built, owner try 4).
- [x] 7b.20 Owner try 4, screens show the status: each desk's monitor shows its agent's World status (the shared mark's glyph and word in Town's colours) and its task close up, and its mark's colour far off; a desk with no agent shows its terminal's prompt (design: as built, owner try 4).
- [x] 7b.21 Owner try 4, every desk named: close up, each desk's plate shows Town's name, its agent's while it sits there and the desk's own otherwise (an agent away included); crowded plates stand a row down or up, then compact, never unnamed (design: as built, owner try 4).
- [x] 7b.22 Owner try 4, figures: each agent at a tower desk keeps its status pin at its desk, so held agents read named with their check, as Town shows them (design: as built, owner try 4).
- [x] 7b.23 Owner try 4, every tab and every terminal: a desk and screen per pane, floors added as needed, never folded into "+N" (spec: World view rooms and desks; design: as built, owner try 4).
- [x] 7b.24 Owner try 4, roads: one connected road graph per island; the home island's ring road drawn and met by every street; every door, place and stop on it, and its bridges reached (design: as built, owner try 4).
- [x] 7b.25 Owner try 4, bridges: broken with its state on the gap while the host is unavailable or offline, being built while World reads it, else whole, from the published host grouping (design: as built, owner try 4).
- [x] 7b.26 Port 54, items 1 and 2: desk plates clipped to their desk with Town's ellipsis and kept on it, the + before the door; the room in close-up names its desks and opens on a phone, its first press there opening the close-up only (design: as built, port 54).
- [x] 7b.27 Port 54, item 3: the Town master sits at its desk, as Town shows it (ruling); the Town centre goes to it there (design: as built, port, Town hall).
- [x] 7b.28 Port 54 and 55, badges: no lantern over a figure whose pin carries its mark; a seated agent's quest pennant on its plate, as Town's (design: as built, port 54 and 55).
- [x] 7b.29 Port 54, item 4: the screen over the seated head, its word larger, every close-up desk's screen shown, offline on an offline room's screens (design: as built, port 54: screens).
- [x] 7b.30 Port 54, item 5 (P1): desk plates only for the room looked at (design: as built, port 54: only the room looked at).
- [x] 7b.31 Owner try 4, step 8: bus stops signed and labelled, opening the bin; the bus stops when pressed on a trip; an agent's plate dropped on a stop or the bin goes in the bin (design: as built, owner try 4, step 8).
- [x] 7b.32 Port 57, T2: the Town centre opens at the hall with its ring, held master or not; its desk row, chosen, goes to the master's desk (design: as built, port, Town hall).
- [x] 7b.33 Owner try 4, step 10: rooms in Herdr's order along one path, each plate numbered as Herdr numbers it; cross-view order test (design: as built, owner try 4, step 10).
- [x] 7b.34 Port 55: a tab's panes read as one desk, its desk tops joined and one plate under its screens (design: as built, port 55: a tab's panes are one desk).
- [x] 7b.35 Port 56: an island with no street walks its paths to its stop; a bridge being built reads "reading" and both bridge states read on a phone's overview (design: as built, port 56: paths and bridge states).
- [x] 7b.36 Port 57: a phone's crowded close-up names every desk; the room's pins go after its plates, leaning or clipped (design: as built, port 57: a crowded close-up names every desk).
- [x] 7b.37 Port 58: a stop reads from afar while someone waits or a plate is carried; room names stay while the bin's tray is open; Put in bin on the World view's agent peek; compact bridge chips on a phone; a house's tab of two or three terminals in one row as one desk (design: as built, port 58: the bin on one island, phone chips).
- [x] 7b.38 Port 58 (8807): a building before the room in focus drops out with its labels; a machine's core rooms one stretch after its TUI's, unnumbered as core publishes no number (design: as built, port 58).
- [x] 7b.39 Port 59: a waiting or carried-to stop's label placed first; the bin's chip above the dock while a plate is carried (design: as built, port 59).
- [x] 7b.40 Port 60: a crowded numbered room's plate shows its number alone on a desktop, so the run reads 1–6 (design: as built, port 60).
- [x] 7b.41 Port 61: the bus drives the home ring once round to its stops and back; a waiting stop is a count badge on a phone's overview and unnamed in a close-up (design: as built, port 61).
- [x] 7b.42 Port 62: no stop named in a room brought to close up; boarding as the bus halts; the bus's tag, pressed to stop it (design: as built, port 62).
- [x] 7b.43 Port 63: the bin's tray says "Waiting for the bus" until the drawn bus takes a rider at its stop, in Town and the World view (design: as built, port 63); Town's bus layer loads after Town's first frame, to keep the startup budget.
- [x] 7b.44 Owner try 5, P0 1–4: an ended desk's screen says "No terminal" by Town's rule; Put in bin by one rule in every view (core agents included); a pinch or notch zooms (eased, about the pointer) and two fingers pan over the whole World view and Town, never the page; Escape goes back one level; a bus stopped before a reload drives on; after a close the camera keeps to its building (design: as built, owner try 5).
- [x] 7b.45 Owner try 5, item 6: a tower's floors are Town's rows of its room from the top floor, left to right, by Town's own placement (`spatial/roomDesks.ts`); Escape closes an Inspector window a building press opened, as the top level (design: as built, owner try 5, item 6).
- [x] 7b.46 Owner try 5, item 7: a new agent walks from the University's door to its office along the drawn roads, by Town's arrivals (`useIslesArrivals.ts`, `islesWalk.ts`) (design: as built, owner try 5, item 7).
- [x] 7b.47 Owner try 5, item 8: carry agents' and desks' plates through Town's shared drop rules, commands and confirmations (`useIslesCarry.ts`, `spatial/move/townDropRules.ts`) (design: as built, owner try 5, item 8).
- [x] 7b.48 Port 64: towers four desks a floor (one Town row), the room's close-up plates in reading order, and a building pressed on the map is a camera level Escape leaves (`islands.ts` `ISLES_FLOOR_DESKS`, `islesLabels.ts`, `useIslesLevels.tsx` `standsAt`) (design: as built, port 64).
- [x] 7b.49 Owner try 5, item 9: a hovered agent shows its peek and a press opens its Chat, as Town's (`useIslesPeek.ts`, `spatial/peek/usePeekHover.ts`, `spatial/agentOpens.ts`); Open chat first on the shared peek (design: as built, owner try 5, item 9). FM-1848-OPEN protects the hovered label and figure's hit area and preserves agent opening if the card moves across it (IslesLayer.dom.test.ts).
- [x] 7b.50 Owner try 5, item 10: the bin bus is the prototype's red double-decker (`islesBusMeshes.ts`) (design: as built, owner try 5, item 10).
- [x] 7b.51 Owner try 5, item 11: a bin bus stop at every street corner, a drop target shown while carrying (`islesCornerStops.ts`) (design: as built, owner try 5, item 11).
- [x] 7b.52 Owner try 5, item 12: on the island view only a hovered building is named; inside offices plates stay on; touch-only screens unchanged (`islesLabels.ts`, `IslesOverlay.tsx`) (design: as built, owner try 5, item 12).
- [x] 7b.53 Owner try 5, item 13: the desktop dock zooms; the lenses and the sky move into its More (`IslesDock.tsx`) (design: as built, owner try 5, item 13).
- [x] 7b.54 Owner try 5, item 14: Room labels show setting, default only red and green marks (`spatial/roomMarks.ts`, `officePreferences.ts`, `town.settings.tsx`) (design: as built, owner try 5, item 14).
- [x] 7b.55 Port 65: names on hover from the first view; no terminal keyboard while Chat opens; tower bubbles under plates; corner signs clear of building fronts (design: as built, port 65).
- [x] 7b.56 Port 66: a new agent's walk reaches the stage; Escape closes a window a desk or agent press opened (design: as built, port 66).
- [x] 7b.57 Port 66, X16: in a tower a tab is one desk, its panes monitors side by side; a floor is one Town row (design: as built, port 66).
- [x] 7b.58 Port 67, X16 on real data: a floor holds a whole Town row of up to eight, a row of five on one floor (design: as built, port 67).
- [x] 7b.59 Port 67, X20: street zoom near a room and a touch screen's island view name no building until it is hovered or tapped (design: as built, item 12).
- [x] 7b.60 Owner try 6, items 2, 3, 4 and 6: no Inspector on a building press, the turns as their icons, no hover peek while a plate is held or carried, the lenses on the summary card (design: as built, owner try 6).
- [x] 7b.61 Owner try 6, item 1: the lounge in each island's centre, the home square or another island's garden (design: as built, owner try 6).
- [x] 7b.62 Owner try 6, items 5 and 7: Put in bin walks the agent to its stop; the bus parks at the Bus depot and its riders walk into the Apartments (design: as built, owner try 6).
- [x] 7b.63 Owner try 6, item 10 (P0): the world around an open place stays live; another building replaces it on the Escape stack (design: as built, owner try 6).
- [x] 7b.64 Owner try 6, item 8: each harness name centred on its own Observatory dial, the dials centred, the time ticks on the scale they name (design: as built, owner try 6).
- [x] 7b.65 Owner try 6, judge X25, X27 and X30: the walk to the stop at walking pace, the Bus depot beside Apartments, a building replacing another on the Escape stack (design: as built, owner try 6).
- [x] 7b.66 Owner try 6, item 11: the lounge's seats and those sitting there face its middle; its calm pins named on hover only (design: as built, owner try 6).
- [x] 7b.67 Owner try 6, items 7, 13 and 14: a stop at every corner and street end, the nearest by walking distance, the bus driving the streets to Apartments' door beside the depot; the bus faster than walkers, its card on hover only, easing onto a new schedule (design: as built, owner try 6).
- [x] 7b.68 X28: a phone's sky chart crowds nothing: its names in one row by their dials, its key in two lines, its cards apart, Back to the dome under the switches (design: as built, owner try 6).
- [x] 7b.69 Owner try 6, item 9: Apartments' floors are each block's newest days with residents, newest on top, back to the oldest in the Directory, in the service for Town and the World view; the parked bus steps aside while Apartments is open (design: as built, owner try 6).
- [x] 7b.70 Port-69 X28 and X32: the cutaway keeps the sky chart's dome in sight past a tall neighbouring room; a phone's harness names each on its own dial, its days by one letter; a stop where a street meets the ring at a shallow angle or bends (design: as built, owner try 6).
- [x] 7b.71 Item 15: a drop on a stop or the bin needs a short hold; an agent's window stays open in the bin with its countdown, who put it in and Take out of the bin; World records who put each agent in (tray, results, close record, History) (design: as built, owner try 6).
- [x] 7b.72 Port-70 X28, X29 and X32: a cut room shows no screens over the open place; Apartments' plates fit their words, older days wrap whole, the lobby frames its side plates; a stop where a landing's path leaves the ring or a street (design: as built, owner try 6).
- [x] 7b.74 Item 12 (owner's pick, "Bean"): every World view figure is the same soft round bean in its look: far and close, at desks, in the lounge, walking, at the bin's stops and on its bus, asleep in Apartments and beside a carry's label; its lantern readable at island zoom; its head under its desk's screen (design: as built, owner try 6).
- [x] 7b.73 Item 16: Put in bin asks first for the Town master and an agent whose chat is open, else goes in at once with a toast and Take out; Needs you lists who is in the bin and, for an hour, where each closed one was, when and who put it there; History keeps it; the finder shows an agent in the bin as in the bin, and readers see who by device and browser only (port-71, X34) (design: as built, owner try 6).
- [x] 7b.75 Game UX, package 5a: robots. A checker beside each truck with checks, a tick's robot that brings its handler tea in the preview scene alone, and three looks to choose from (`&robots=crate|tin|trolley|all`, design D9b).

## 7c. Game UX

- [x] 7c.1 Groundwork: the World view's keys work on load and N from an open place; the Find button shows its real key; one position function, selection and action list in `web/src/world/spatial/play/`; `IslesLayer.tsx` and `islesStage.ts` split (design: as built, game UX, groundwork).
- [x] 7c.2 Find and act: one card, one key listener and one selection in Town and the World view; find keys and their counts from one list; answering from the card; numbers, letters, the go menu, keys on a held Alt; Cmd+K selects; the phone's sheet (design: as built, game UX, find and act).
- [x] 7c.31 The town makes room for a building that opens: islands, streets, coast, sea, bridges, labels, presses, agents and the bus move by one rule; closing restores them (design D7).
- [x] 7c.32 Every office is one floor, its closed size told by its chimneys; opened, Town's own rows (design D7).
- [x] 7c.33 One camera angle at every level; a building opens from its gate at no less than 47 px a metre.
- [x] 7c.34 The University as a campus: the hiring hall at the gate, a school per harness behind it.
- [x] 7c.35 A second building opened while the first moves closes it in the same movement; reduced motion cuts.
- [x] 7c.37 One Escape closes an open building that is itself the selection; an agent selected in it is let go of first. A find opens the agent's own office.
- [ ] 7c.36 The Apartments, Library, Warehouse, Observatory and Post office on one floor (their own change).

## 8. Merge readiness (checkpoint 8, owner)

- [ ] 8.1 Parity checklist (design D13) passes, including frame time on the owner's GPU machine; places not yet adopted and the D17 follow-ups do not block it.
  - Checked in [parity.md](parity.md): every D13 check passes; Move from the peek and M closed the last gap (the move flow is in `spatial/move/`). Frame time on the owner's machine and Town's room actions without a World view path wait for checkpoint 8.
- [x] 8.2 Desktop default: root, unknown and invalid paths open the World view on the desktop layout when the probe passes, Town on phones; routing tests with an injected probe; PWA `start_url` follows the root rule; re-check the `shell-navigation` delta against main.
  - A view feature claims the default (`opensFirst`, `features/world/mount.tsx`); `worldViewRouting.ts` asks once per load. The PWA's `start_url` is the root, so it follows. The delta matches main (2026-12-03).
- [ ] 8.3 Startup budget (`STARTUP_SOURCES`) and the web asset budget reviewed with the owner.
- [ ] 8.4 Docs: `world-surfaces/town` notes, World view section (code paths, controls, shortcuts, edge cases), `shell-navigation` notes, `docs/TUTORIAL.md` step 4, README first run and Help.
- [ ] 8.5 Browser tests: switching views, each adopted place at both levels and stepping out, keyboard journeys; the scale lane green at both fixtures; published names, appearance and grouping checked with `web/src/world/testing/` helpers. Visual parity: the design's ten screens and a night overview retaken from `?scene=world-preview` with the prototype's framing side by side with the prototype's and reviewed by the owner ([parity.md](parity.md#visual-parity-task-85)).
  - The preview scene and the step are in (fidelity commit 1); the pairs are posted on the PR.
  - The review's additions (fidelity 2): the preview's own grouping (Studio is this machine) and Needs you; a `view=` framing per screen at the prototype's field of view and pitch; one status row per screen, with the Post office proposed as accepted different; the plan grows commits 6 (island layout) and 7 (Library, Observatory and University in place). Scenes refuse Board writes in the page.
  - Fidelity 3: the prototype's exterior (design D8, as built) with its haze and night glow; labels that drop their sign or step aside before they hide, so every place is named at island distance; and the review of fidelity 2: the preview's Needs you with the prototype's questions and permission prompt, islands framed at the prototype's distance, and stay-open tests for the card, Escape, pan and turn.
- [ ] 8.6 Final review and squash merge of `feature/world-3d` to `main` with a `feat:` title and the owner's word.
- [ ] 8.7 File the D17 follow-ups (drag gestures, Idle time, Quests and Harness lenses) as issues on main.
