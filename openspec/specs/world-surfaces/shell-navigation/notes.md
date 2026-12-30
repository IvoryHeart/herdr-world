# Shell Navigation notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file. **World facts:** this view only displays World's publication and derives no fact. Read each fact from the browser replica ([world-model notes](../../world-model/notes.md), [`web/src/world/worldObject.ts`](../../../../web/src/world/worldObject.ts)); send every change through [`web/src/world/worldCommands.ts`](../../../../web/src/world/worldCommands.ts) (`world.command`), `world.act`, `world.launch` or `world.create`. A missing fact joins World, not this view. Spaces and the shared shell read: names `shared/worldNames.ts`; status `shared/agentStatus.ts`; tab colours `shared/worldAppearance.ts`; hosts, the Hosts filter and host order `shared/hostGrouping.ts`; manual agent order `shared/worldAgentOrder.ts`; pins `shared/worldPins.ts`; allowed actions `shared/worldFacts.ts`.

**Surfaces:**

- View picker and canonical /world (in every view switcher, desktop and phone, Zen and the bars), /town, /board, /desk, /spaces routes reach the views.
- The shared navigator, tab strip, Hosts filter, Actions and Find or act work across views.
- Phone navigation, Zen, Back, transient menus and mobile shell commands share that frame.
- TUI/core use the same shell; unsupported target actions explain their runtime capability.

**Code:**

- `web/src/shortcutCheatSheet.ts`
- `web/src/shortcutCheatSheet.test.ts`
- `web/src/shortcutPreferences.ts`
- `server/src/config/ui-settings.test.ts`
- `web/src/useAllServerAgentSessions.ts`
- `web/src/useAllServerAgentSessions.test.ts`
- `web/src/layerStack.quick.browser.test.ts`
- `web/src/components/MobileControls.tsx`
- `web/src/appShellTopology.ts` selects exact-generation World navigation for App and annotations; status/activity updates leave the shell idle and status-bearing children subscribe independently. The shared `withAgentActivity`/`publishedPanes` projection preserves agent-list names in annotation and browser-local window labels, plus stale-host statuses. The open pane switcher reads current rows; browser-local selection stays presentation state. `web/src/components/useMobileControlsDrag.ts` measures on placement/geometry/viewport changes and drag start, never unrelated commits; it skips controls without a box (the stack hidden beside a terminal), whose stale WebKit `bottom` would move the offset on every pass (#1858). `web/src/App.tsx` (hooks in `web/src/app*.ts`; layout in `web/src/appShellLayout.tsx`, top-bar actions in `web/src/appShellChrome.tsx`), `web/src/appAppearance.ts` (existing appearance keys, pre-paint application): the hidden navigator mounts on first reveal (then keeps its state), terminal owners only when present; default-scale startup avoids a zoom probe and Town leaves file/diff prefetch to the shown surface. `web/src/settings/useSettingsHome.ts` defers its initial sign-in read until Town paint and refreshes when Menu or Settings opens.
- `web/src/world/WorldTerminalHandoff.*.test.ts`
- `web/src/world/WorldFoundationApp.tsx`; views and routes: `web/src/world/worldViewRouting.ts` (a view feature with a negative order, the World view, sits before Town), `web/src/world/WorldMobileNav.tsx` (a `phone: false` view stays out of the phone's navigation and its command box, `worldCommandBox.tsx`) Also `web/src/world/WorldControlPlane.tsx`: navigator and Inspector code load on demand; closed workspace/confirmation dialogs stay unmounted. Cold Town admission: `web/src/world/townStartup.ts`; native production regression and reveal checks: `web/src/world/TownStartup.browser.test.ts`.
- `web/src/world/visualRouteActions.ts`
- `web/src/world/isles/`: the World view (world-view change; its own notes come at merge). `IslesGate.tsx`: probe, loading and fallback; `IslesView.tsx`; `islesStage.ts`: the kept renderer, frames, context loss; a wheel or trackpad over the whole view, its labels, cards, bar and minimap too, read by `spatial/wheel.ts` as Town reads it (a pinch or notch zooms, eased about the pointer in `islesWheelZoom.ts`; two fingers pan; the page never zooms, not even under a pinch over a card portaled outside the view, as the Town master's greeting is; tests `islesWheelZoom.test.ts`, `spatial/wheel.dom.test.ts`); Escape goes back one level (`useIslesLevels.tsx` on World's `layerStack.ts`: a peek or card first, then an Inspector window a building press opened (closed through the shell's `onCloseInspector`, `spatial/spatialView.ts`, `WorldControlPlane.tsx`), then each camera level a press took, as it stood; Escape typed in a field or a terminal stays there, `useLayer`'s `fromFields`, unless the field's own layer takes it, as the search the camera flew from, `escapeLayer`; tests `IslesLayer.dom.test.ts`, `web/src/layerStack.dom.test.ts`); after a close the camera keeps to its building, desk or island (`useIslesFollow.ts`, test `IslesLayer.dom.test.ts`); an agent's peek shows on hover and a press opens the agent as Town's does, its Chat by default (a phone's press shows the peek), Open chat first on it (`useIslesPeek.ts` on `spatial/peek/usePeekHover.ts` and `spatial/agentOpens.ts`; tests `IslesLayer.dom.test.ts`, `spatial/peek/usePeekHover.dom.test.ts`); a new agent walks from the University to its office by Town's arrivals (`useIslesArrivals.ts` on `town/townArrivals.ts`, the way in `islesWalk.ts`, moved by `islesActors.ts` `walk`; tests `useIslesArrivals.dom.test.ts`, `islesWalk.test.ts`, `islesActors.test.ts`); camera, sea, sky, weather, roofs that lift close up; its counters `islesStats.ts`; an open place's framing in `islesCamera.ts` (`islesPlacePose`, closer by the stage's share of the window; `applyIslesPose` moves the view's centre to the prototype's free area, which `IslesInPlace.tsx` gives beside an open card and above the dock, and on a phone (`phoneBand`) in the band under the path and search, over the tray and a card's sheet, drawn in the width the camera rail leaves (`phoneRail`, the scale `applyIslesPose` takes); the overview frames left of the rail too (`islesFitInBand`'s `right`, measured by `IslesPhoneSummary.tsx`); the rail's rows are measured from its band on every resize and edge move (`useIslesRail.ts`, test `IslesOverlay.dom.test.ts`), tests `islesCamera.test.ts`, `IslesPlaces.dom.test.ts`); `visualQuality.ts` (the choice, with the first load) and `visualQualityWatch.ts` (profiles and Auto's frame watch, with the scene). The scene (checkpoint 3): `islesModel.ts` (bridges, lanes and gates from the published machines, house colours and lit windows, agents placed by `spatial/agentPlaces.ts`, grey islands), `islesPlaces.ts` (where desks, reception, queue and lounge stand; a house's desks in rows by tab, a tab of two or three a row of its own, `spatial/islands.ts` `islesDeskGrid`; a tower's floors are Town's rows of its room from the top, by Town's own placement (`spatial/roomDesks.ts` `townRoomRows`, passed in from `IslesView.tsx`; `spatial/islands.ts` `islesTowerCells`; tests `spatial/islands.test.ts`, `islesPlaces.test.ts`, `town/townLayout.test.ts`), its furniture at the same spots (`islesHouses.ts` reads `deskSpot`); the queue first on the bridge's deck into the gate, `IslesBeach.deck`, the rest on the beach past the pavilion), `islesGeometry.ts` (houses, towers, civic massing, benches), `islesBridges.ts` (lamp posts along both rails, a ready lane's in its label dot's teal, `islesBridges.test.ts`; at night the street lamps' and lit bridge lamps' pools of light, one additive point cloud per island and one for the bridges, `islesHalos.ts`, `islesHalos.test.ts`; each bridge's gate at its island end drawn as the prototype's gatehouse: stone towers under slate roofs, a lintel with the connection's light, flags in the gate's colour; `islesTargets.ts` labels it "<island> connection" with its state as the sign; a working agent's desk label carries its bubble, `islesTargets.ts` `islesWork`: its quest's current step from World's desk reads, `agentQuests.ts`, under the quest's source icon with its progress as Town's pennant words it, else the task its runtime publishes with its state word, shown close up as the names are, leaning away from its room's middle by `lean`, back in at the stage's edge, clear of its row's neighbours and off the other labels, laid out by `islesBubbles.ts` and placed by `IslesOverlay.tsx`), `islesActors.ts` (each agent a bean from `islesBean.ts`, its parts instanced in its look's colours (the bin bus's riders draw with the same beans, `islesBusMeshes.ts`), a lantern over its head in the mark's colour, its head's pose for its state, a waddle while it walks, and at 48 / 40 px the close-up bean from `islesFigure.ts`, one baked mesh per look and pose; tests `islesActors.test.ts`, `islesFigure.test.ts`), `islesIslands.ts` (one merged mesh per island, its roofs and its lamps' pools of light; the kit's `flat` paint, `islesKit.ts`, shown unlit in its own colour by the glow material, the sky chart's disc and stars, `islesInPlaceMeshes.ts` drawing an upper level's flat parts on a glow mesh that rises with it). Labels and access (checkpoint 4): `islesTargets.ts` (every island, gate, reception, house, agent and place in keyboard order, names with state; close up a house's **+ New**, from Town's seat rules `spatial/roomSeats.ts` `useRoomSeats`, opening the room's launcher, and each desk no agent sits at, opening what Town's desk opens, `spatial/press.ts` `townDeskPress`, both listed under their house, the + labelled only on the room the camera was brought to, `islesSeatsAt`; `islesPick` for a press, a desk's or a +'s only where its label reads, `islesLabels.ts` `islesTargetReads`), `islesLabels.ts` (which DOM labels show: priority, zoom, collision, at most 120; an island's name under the view's furniture stands just beside it instead, as does the label the keyboard is on; a crowded room's plate falls back to its name alone, `data-plain`; this machine's island names its rooms from the first view and a pressed island from any distance, the biggest first, `rankOf`; on each named island the room with Herdr's focused pane (`islesTargets.ts` `focus`) and its biggest are placed before every other label, `lead`; an island's name never covers another island's buildings or built middle, `coversAnother`; every island is named, full where it fits and compact otherwise, keeping its status words: full labels in place first, then compact names in place or walked off their own beach (`walkOf`), then walked full labels only where no other island's name needs the room, and last an insisted compact name, `settle`; the label tests also run on the `?scene=world-preview` scene (`previewScene`), and a phone's overview leaves it room by the rail, `islesCamera.ts` `islesFitInBand` with `islesNameSpans`), `IslesOverlay.tsx` (labels placed on the stage's view changes; agent pins in their mark's glyph and colour, `agentMarks.ts` and `spatial/stateColors.ts`, and the prototype's calm chips after the islands' and places' names, `islesTargets.ts` `islesPinMark`: the Town master's ★, ~ for no signal or an offline machine, z for idle, never on the minimap; a ready, your-review or failing truck's road tag, `IslesTarget.tone`, read from the island's distance; the Observatory's label with its 5-hour window nearest the limit, `places/observatory/model.ts` `townObservatoryShort`; the Bus depot's label, which opens the bin, `ISLES_BUS_DEPOT_KEY`; the Post office's red POST board while something waits on you, its counts in glyphs from the shared post counts, `places/post/usePostCounts.ts`, `IslesLayer.tsx`; the hidden list tree, one Tab stop whose arrow keys, Home and End move through it; the controls in `IslesDock.tsx`: the prototype's dock at the bottom centre (Town and Spend, the named time of day, turn, All and Next, with the Pull requests lens, zoom, the Town Master, the bin and the islands in its More; whole while a place is open, its All, Next and islands leaving the place first through `IslesOverlay.tsx` `onLeavePlace`, and the place's own close hidden, `islesDock.css`) and on a desktop its top right (Find or act through `commandBoxKey.ts` `openCommandBox`, chimes on this device through `chimes/chimeCenter.ts`, Spec opening Help at this view through `help/openHelp.ts` (apart from the views' routing, so the view reaches no other view), and Needs you with its count, opening World's list), World's edge tab, bus pill and Town Master portrait hidden in this view (`isles.css`), the bin's count on the Bus depot's sign (`IslesLayer.tsx`) and the greeting opening at the World card (`IslesPhoneSummary.tsx`); the stage keys Q/E, +/−, 1–9, N/Shift+N, L/Shift+L only while the stage has focus, which a press on the map gives it; focus back from the command box), `IslesCenter.tsx` (pressing the Town centre flies to the Town hall's steps and opens the center ring there, as the prototype's open Town hall; the Town master sits at its desk, and the ring's Town master's desk row, only when chosen, flies there and opens its peek; with none held the ring's Town master offers Choose one), a close-up room's pins after its plates in `islesLabels.ts` (`roomPin`, `PIN_COMPACT`), bridge states over their gap or planks in `islesTargets.ts` (`BRIDGE_STATE`, read and nudged in `islesLabels.ts`), a streetless island's paths to its stop in `islesStreets.ts`, a tab's panes as one desk in `islesPlaces.ts` `islesJoinsLast` (joined in `islesHouses.ts` `joinDesks`, one plate in `islesTargets.ts`), room order in `spatial/islands.ts` (`homeSlot`: one path round the home town in Herdr's order; `islandInputs` orders rooms as Town does) with Herdr's number on each house plate (`islesTargets.ts` `number`, dropped where crowded by `islesLabels.ts` `bare`; cross-view in `server/src/world/world-cross-view.test.ts` order), `IslesLayer.tsx` (the peek, Chat and terminal — the Terminal button through Town's rule, `spatial/press.ts` `openPeekTerminal` — Next through Needs you from the presented World, `spatial/next.ts` `spatialNextOrder`, as Town's, One search flying the camera), lenses in `islesLens.ts` and `useIslesLens.ts` (Attention; Spend's roof pillars from the shared spend marks, `spatial/lens.ts`; Pull requests lights the Warehouse and the harbour's quay). Delivery (checkpoint 5): `islesYard.ts` (the Warehouse yard: a lane per bay across the Warehouse plot's front, at most three trucks each and the rest in its "+N", in the repository colour `places/warehouse/model.ts` `warehouseRepoColors` gives, grey for an unknown bay), `islesHarbour.ts` (the quay off the home beach at `ISLES_HARBOUR_ANGLE`, `islesPlaces.ts` keeping its landing clear; a pier per Shipyard lane, `shipyard/shipyardLanes.ts`, all off one side of the quay and parallel, as the prototype's, each a long deck of boards on piles, 2.2 m apart, with its red-and-white lighthouse, a sailing boat per release and slipway planks, drawn in `islesDelivery.ts` with the harbour master's hut by the quay's root, `harbourMasterHut`; the Shipyard's label carries "N piers · N waiting to ship", `IslesHarbour.waiting` over every project; a merged truck's route by the alleys), `islesDelivery.ts` (one merged mesh, lamps and flashing failing lamps, instanced trucks; a truck drives only for a bay change or a merge, fades when closed, and jumps under calm), the robots (`islesRobots.ts`: three looks, lamps, cups and flags, instanced, drawn by `islesDelivery.ts`; `useIslesRobots.ts`: a checker beside each truck with checks, and each tick's way to its handler; `spatial/machines.ts`: a check result as a checker, and a tick's trips; `islesRobotTargets.ts`: what a press and a label reach; `useIslesRobotCard.tsx`: a checker's pull request card or a tick's, `IslesTickCard.tsx`; `islesRobotsPreview.ts`: the preview scene's tick, `&robots=crate|tin|trolley|all` and `&tick=ok|found|burst|failed|late`; tests beside them), `useIslesDelivery.ts` (the yard and harbour from the shared warehouse sources, `places/warehouse/fixture.ts`, and the Shipyard store, both off while GitHub is off or signed out), `IslesCard.tsx` (a truck's `PullRequestCard` and a rider's card, placed by `spatial/peek/usePeekPlacement.ts`); a closed Warehouse opens `places/IntegrationsWindow.tsx`. The bin bus (checkpoint 5): `islesBus.ts` (the bus drives the drawn roads, cut at every crossing and stop by `islesWalk.ts` `islesRoadGraph`, leaving out a stretch along a tower's wall and joining another island's gate and landings by its undrawn ring; a stop on each island's ring at its gate and, from `islesCornerStops.ts` `islesStreetStops`, one at every street corner (streets meeting, crossing or bending by 15°, or a street meeting the ring at any angle) and street end it reaches and at Apartments' door, the terminus beside the Bus depot; `islesNearestStop` picks the stop nearest a room's door by walking distance, `islesWalk.ts` `islesWalkDistances`; `islesBinRiders` places those in the bin at it through `bin/binAgents.ts`, at most four standing, the rest listed), `islesBusMeshes.ts` (the bus, the prototype's red double-decker, and instanced riders; a rider leaves the stop when the bus halts there), `useIslesBus.ts` (World's bin, the shared timeline `spatial/busDrive.ts` fitted into the published trip, once a second under calm; `islesPressBus`: the bus pressed on a trip stops, as Town's) with each island's stop sign in `islesBusMeshes.ts` and its "Bin bus stop" target in `islesTargets.ts` `islesStopTargets` (a press opens the bin); a street's stop's plate shows only while someone waits there or an agent is carried; an agent's plate dragged onto a stop or the bin chip goes in the bin through `putInBin` in `useIslesCarry.ts`, and a plate carried onto a desk or house moves, reorders or groups it by Town's rules (`spatial/move/townDropRules.ts`, run by `townMoveActions.tsx` `runCarry` through `useIslesMoves.tsx` `carry`; test `useIslesCarry.dom.test.ts`); riders are `rider:` targets in `islesTargets.ts`, listed under their island's gate (on the home island, after its reception), and their `IslesCard` has **Put back**; binned agents leave their desks (`IslesView.tsx`); binning from the World view records `world` (`features/world/mount.tsx` `binOrigin`, `shared/bin.ts`, `server/src/world/bin.ts`); there is no drop on a stop. Places (checkpoint 6): `useIslesPlaces.tsx` (pressing a civic place: Apartments, the Library, the Post office, the Observatory and the University open in place), `useIslesCivic.tsx` (the Library, Post office and Observatory read the shared state their Town places read: `memory/useLibrary.ts` with `places/library/model.ts`; `needsYou.ts` `needsYouItems` with the answer deliveries; the week's usage read, `usage/usageStore.ts`, with the shared gauges `places/observatory/model.ts` `townDomeGauges` and World's published count at work), `islesObservatory.tsx` (the prototype's dome: a gauge per harness, inner ring the 5-hour window and outer the week with a white even-use tick, a covered gauge for no reading, the agents at work under it in their looks, a budget card per gauge; above, the sky chart: one star per run this week by when it started and the tokens it read, on the week's own log scale, a hollow star where tokens were not read, a line joining the runs of one pull request and "#N · tokens" over the five that read most; the prototype's "Stars by" board over it (`islesSkyBoard.tsx`, per-browser presentation): Day, or the stars gathered into constellations by agent, project or room (the service's run groups, named by the shared rule `places/observatory/runGroups.ts` `observatoryGroupLabel`, which Town's week rows read too, with World's names `worldRunNames`), the heaviest seven and "N more", in two rows, each named with its tokens; then Table (the heaviest runs, and gathered, each constellation's totals), By role and What World can read (`shared/usageHarnesses.ts` `usageReader`), the phone's above the dome; under its horizon the runs-at-once skyline, per hour of the last 24 the most runs going at once on one harness stacked building, checking and other, from World's run read (`runs.at_once`, `shared/usageDerived.ts`), with −24 h, −12 h and now marks and the "Runs at once · last 24 h" board whose switch per harness (`islesSkyline.tsx`, `islesSkylineHarness`; per-browser presentation) names each harness's busiest moment; each switch centred on its own harness's dial, a later one a row down where two would touch (sky chart styles in `islesSkyChart.css`); a phone spreads its dials as wide as the hall's wall allows (`islesGaugeX`), wraps a long name to fit its dial, names its days by one letter and stacks the key in two lines, Table, the switches under the dials, the board's name, those with no dial and then Back to the dome in rows 44 px apart; while it is open the cutaway also keeps the dome, wider than the floor, clear of a tall room beside it (`islesCutaway.ts`, `upperWidth`) (tests in `islesObservatory.test.tsx`, `islesSkyBoard.test.tsx`, `places/observatory/runGroups.test.ts`); the preview scene's `usageFixture` defaults to `week`, `web/src/world/usage/usageFixture.ts`), `islesUniversity.tsx` (the prototype's hiring hall: every saved agent profile, `agentProfiles.ts` `useAgentProfiles`, on a pool of light in its harness's colour, in its look, with a tag whose card has **Hire** (World's launcher with the profile chosen, `requestAgentLaunch` `profileId`; disabled with World's reason, `hireWarning`) and **Edit profile**, and a **+ New agent** spot that opens the profile editor; above, the colleges from World's published harnesses as Town reads them (`colleges.ts` `useWorldColleges`, `worldCollegeHost`, `collegeTower`, `collegeFloorState`): a floor per installed harness, open, signed out (curtained) or stale, with a book per skill, a rack per MCP server lit by its state, a board of the registry's models or efforts and its saved agents seated, and one boarded Other harnesses band; each plaque (**College of …**, which also frames its floor and names it in the path, as the path's **All colleges** chooser does, `IslesCollegeChooser.tsx`; its card docks at the stage's right in compact rows, `InPlaceCard.dock`, styled in `islesUniversity.css`) and its **Library**, **Laboratory** and **Lecture hall** rooms open the University's one harness panel, Town's too (`places/university/UniversityCards.tsx` `UniversityHarness` and `UniversityNotInstalled`, loaded on first open, `compact` in the World view's docked card: state and host on a bar, the rooms' names, one short fact a row; the card's harness tile and counts from `InPlaceCard` `icon`, `tone` and `sub`, with `universityCards.css`; the limit text in `universityText.ts`); a seat edits its profile, the prototype's **+ Enrol** beside the seated students enrols one with that harness; the preview scene publishes its colleges, `previewFixture.ts` `worldPreviewHarnesses`; tests in `IslesPlaces.dom.test.ts`, `previewFixture.test.ts`), `islesLibrary.tsx` (the prototype's reading room: wall cases, readers at their projects' tables in their published looks, their cards in front, a reader's card of what it reads; All shelves above, a floor per case; over the room the prototype's Library bar, a wooden board holding All shelves, Past readers and Made by agents, whose card lists the newest eight things on World's artefact shelf, in two rows on a phone; tests in `islesLibrary.test.tsx`), `islesPost.tsx` (the prototype's counter: the Agents window lists what waits on you, the first three agents at the counter, each a tag in front whose card answers in Needs you; World reads no mail or chat, so those windows say so), `islesFigure.ts` (the close-up bean in a published look and pose: hair styles, outfits, accessories and props; its head, `islesBeanHead`, is also Apartments' sleeper on its pillow, eyes closed; a carried agent's label shows the bean flat, `islesBeanAvatar.ts`), `islesCivicInside.css` (their signs, plates and cards; card words sized to the card with container units, up to the prototype's), `islesKit.ts` `islesPrototypeFrame` (a level framed as the prototype's `viewFor`, at its pitch, `islesCamera.ts` `PLACE_ELEVATION`), `islesInPlaceMeshes.ts` `art` (a place's inside and upper level drawn with the kit), `islesPlaceController.ts` (`IslesInPlaceController`, the shared `spatial/inPlace.ts` state and motion driving the stage: the camera settles in front of the open level, `islesCamera.ts` `islesPlacePose`, and back; an open place stays open until it is closed, however the user zooms, pans or turns, and only a screen that changes shape frames its level again; another view's open place resumes when the view shows), `islesInPlaceMeshes.ts` (the open building drawn in place of its massing, `islesGeometry.ts` `IslandDress.open`: shell, a front and roof that fade with the open, inside pieces, a second level that grows upward, a warm light stronger at night; while open, a wall of its own that faces the camera comes down, `islesFacingWalls`; any other plot that stands between the camera (a turn's destination) and the open floor is cut down to its floor, `islesCutaway.ts` through `IslandDress.cut`, tested against the island's real geometry from every turn step in `islesCutaway.test.ts`; the rest of the world dims through closer fog, `islesLighting.ts` `applyIslesLight`, and a vignette), `IslesInPlace.tsx` (the open level's controls pinned over their objects, the card beside its object on a desktop, the location path rooted at World through `spatial/InPlaceChrome.tsx`, in the World view the prototype's wooden breadcrumb, the Warehouse's wooden filter board and the Shipyard's sans cards and brown Back to the harbour (`islesPlaceChrome.css`; a place's search field below the path's last row (measured, so a phone's slot rows stay clear), `spatial/InPlaceSearch.tsx` from `InPlaceNav.search`, or in the place itself where `search.inPlace` (the Library's bar, an `IslesInPlaceLabel` with `search`), its finds the place's own controls, "Search all of World" opening One search with its words through `commandBoxKey.ts` `openCommandBox({ query })`, tests `spatial/InPlaceSearch.test.ts` and `IslesPlaces.dom.test.ts`; on a phone the path's slot, Apartments' away line and block chooser, takes its own row under the breadcrumb; the Town Master's figure stepping aside while it shows; test `islesPlaceChrome.test.ts`), a bottom sheet on a phone; the card, the sheet and the view's peeks are the prototype's light glass, `islesGlass.css`, test `islesGlass.test.ts`), `islesApartments.tsx` (the shared Apartments place, `places/apartments/useApartmentsInPlace.tsx`, drawn as the prototype's: the lobby with its resident board, desk, plants and concierge; one block per published harness at its place in the building, a ground floor of mailboxes and doors and two floors of three flats, each with its pastel wall, night window, picture, bed and lamp, a resident asleep under a blanket in its colour or the bed made; tags of name and time over the flats, the block's plate over its roof; the second level keeps a block's first two days on its own floors and grows the rest above its roof, its roof lifted onto them, gold day plates beside it and the other blocks' plates in a column; a desktop's second level adds "Search everyone" (the concierge's search, `search`) and "▾ Back to the complex" (`complex`) either side of the Directory, tested in `islesApartments.test.ts`; the preview's `inside=apartments&level=2` goes up the first block, `IslesLayer.tsx` `usePreviewInside`), `islesWarehouseFloor.tsx` (a desktop's Warehouse as the prototype's: the loading floor, brick-coursed, with six bay plaques and yellow lane lines, four repositories' storeys a page so every pull request's crate stands, each bay's crates on its pallets mid-floor striped in their repository's colour and marked in their state's, the cream plinth where each bay's card lists the shared place's rows of the storeys on show; upstairs a racked aisle per repository, its floor sign standing again as the rack's plaque, and the merged-this-week shelf; the roof is in the closed building's shell, `islesCivicArt.ts`, so an open Warehouse shows its floors), `islesWarehouse.ts` (a phone's Warehouse, from the shared place, `places/warehouse/useWarehouseInPlace.tsx`: a brick hall, bay heads, two storeys a page with a crate per pull request on its bay's shelves in its state's colour, the filter board over the roof on a desktop, merged days growing above; the yard's trucks hide while it stands open, `islesDelivery.ts` `showTrucks`; GitHub off or signed out still opens Integrations), `islesShipyard.ts` (the shared harbour, `places/shipyard/useShipyardInPlace.tsx`, with no building, `IslesInPlaceDrawing.bare`: its first level the beach beside the quay's root — the camera stands inland and looks out to sea along the quay, on a desktop down over the quay and its piers (`IslesRect.pitch`, `islesCamera.ts` `islesPlacePose`) with each drawn project's board beside its pier's lighthouse and "+N" on the wall, on a phone every board in one column on the wall; the harbour master's hut, "Another repository…"; pressing the harbour opens it there, pressing a pier walks that pier (on a desktop "▾ Back to the harbour" stands on the beach by its root, `harbour`), whose stations stand along it square to a camera beside it, `IslesRect.turn`, their posts, mast lamps, crates and Worlds' cabins growing from the deck while the wall hides; a phone stacks the pier's words in one column). Tests: `IslesPlaces.dom.test.ts` (each place opened, raised, carded and closed through the view's hooks and overlay over a fake stage), `islesPlaceController.test.ts`, `islesApartments`/`islesWarehouse`/`islesShipyard` placement tests. While a place is open, presses on the world around it do nothing. Testing-only: `?apartments-preview=blocks` fills Apartments, `?townWarehouseFixture` the Warehouse, `?shipyardFixture` the harbour. Calm (checkpoint 7): `islesCalm.ts` reads Town's calm setting and reduced motion; under either the stage cuts the camera and holds the sea, sky and weather still, trucks jump, the in-place controller (`IslesInPlaceController.motion`) opens and raises levels at once, and `IslesGate.tsx` marks `.isles-view[data-calm]`, under which (and under the reduced-motion query) `isles.css` ends every CSS animation and transition at once, the newest ship marked instead; figures are placed, never walked. Tests: `IslesCalm.browser.test.ts` (the CSS, against default motion), the calm case in `islesPlaceController.test.ts`. Desktop default (task 8.2): the root, unknown paths and invalid view values open the World view on the desktop layout when the hardware WebGL2 probe passes, else Town, decided once per load: the World view's feature declares it (`features/world/mount.tsx` `opensFirst`, the gate's probe in `isles/probe.ts`) and `worldViewRouting.ts` (`defaultWorldView`) asks the view features; tests in `features/world/opensFirst.dom.test.ts`; parity in `openspec/changes/world-view/parity.md`. Opened at the root, a World view that cannot draw after all (no context, a context lost before its first frame, a chunk that does not arrive, World updated meanwhile) hands the page to Town with the address replaced and no error; asked for by `/world`, or switched to, its gate says why and offers Town and Retry (`IslesGate.tsx`, `defaultOpening.ts` `inDefaultOpening`, cleared by any view switch in `WorldFoundationApp.tsx`; tests in `IslesGate.dom.test.ts`). Moves (D13): the peek's Move and M on an agent in the list open Town's chooser through `useIslesMoves.tsx`, on the move flow shared in `spatial/move/` (tests in `IslesLayer.dom.test.ts`). Phone layout (checkpoint 7): the stage fills the screen; Pressing what you see: `useIslesAim.ts` picks what a press or a mouse hover lands on (`islesSight.ts` `islesShapePick`, rays against the figures', desks' (`islesTargets.ts` `shape`) and buildings' boxes, `islesCutaway.ts` `islesPlotBox`, else `islesTargets.ts` `islesPick` by label anchor) and judges the buildings in front of every one meant, by its walls or its label, hovered, focused or selected (`islesGhosts`; see-through before a hovered one, gone with their labels before the focused or selected room, `islesOpen.ts` `islesGhostIds`), a bin stop's label placed first while someone waits there or a plate is carried (`islesLabels.ts` `BEACON_FIRST`), a crowded numbered room's plate as its number alone on a desktop (`islesLabels.ts` `numeral`, `islesBadges.css`), a waiting stop's count badge on a phone's overview and no stop named in a close-up (`islesLabels.ts`, `islesBadges.css` `isles-stop-badge`), boarding as the bus halts at a stop (`islesBus.ts` `islesAboard`, `islesStopWaiting`), the bus's card while out, shown only with the pointer on the bus, pressed to stop it (`IslesBusTag.tsx` `islesOverBus`), the bus easing onto a new schedule (`islesBusMeshes.ts`), those it has yet to take told to the bin's tray (`useIslesBus.ts`, `binStore.ts` `setYet`), the bin's chip shown above the dock only while carrying (`islesDock.css`), the labels behind a house open close up or reached by the keyboard or a search, open or not (`islesBehind`, `useIslesAim.ts` `behindOpen`, read by `IslesOverlay.tsx` `hides`), and rings the hovered figure or desk on the floor (`islesHoverMark.ts`, `islesStage.ts` `setHoverMark`); a close-up (a room, an island) stands in a phone's free band, clear of its card, tray and rail (`islesCamera.ts` `islesPoseInBand`), which the stage draws as a screen door through a per-building `isleGhost` attribute and one uniform (`islesOpen.ts`, `islesGeometry.ts` tags each building's parts, `islesStage.ts` `setGhosts`, `rayAt`, `onHover`; tests in `islesSight.test.ts`, `islesOpen.test.ts`, `IslesLayer.dom.test.ts`). `IslesDock.tsx` `IslesDock` becomes a camera rail of five on the right edge when the shell publishes its phone controls (`spatial/StageMoreButton.tsx`): Frame all islands, turn left and right, a lenses and islands menu (`IslesMenu`: the lenses, Next, the Town Master, the bin and the islands) and the shell's More button, whose sheet then carries the view's zoom steps and sky after its own rows (`IslesMoreRows`, a portal into `.mobile-controls-stack`; the sky's panel, `spatial/TownSkyControl.tsx` with `trigger={false}`, opens beside the rail; every row of the sheet on one icon column, `components/MobileControls.css`, checked in `WorldTerminalHandoff.browser.tsx`), standing in the band between the card and the tray (`isles.css` `--isles-card`, `--isles-tray`, measured by `IslesPhoneSummary.tsx`; two columns where the band is short) while World's bottom navigation, or Zen's floating controls, stay below the tray; `IslesPhoneSummary.tsx` adds the prototype's card at the top (a desktop's at the top left, without the tray; the chevron folds its counts; a phone's tray filters World's Needs you list as the prototype's All · Asks · Done; styled in `islesSummary.css`) (World's agents and islands; Busy and Quiet from the published status counts, Needs you from World's Needs you set, Review from `needsYou.ts` `needsYouItems`) and its tray at the bottom (the count, what is to review and who works, the first question or blocked agent; pressing opens Needs you there), both hidden while a place is open, and tells the stage the band they leave free (`islesStage.ts` `setFrameBand`, `islesCamera.ts` `islesFitInBand`), where Frame all frames the islands (tests in `IslesPhoneSummary.dom.test.ts`); a desktop's minimap at the bottom left, `IslesMinimap.tsx` drawing `islesMinimapDrawing.ts` (the shown islands' coasts, names and roads, a dot per pin, machine down and failing or to-review pull request, the yard's trucks, the bin bus while it is out, `useIslesBus.ts` `busOut`; a press flies the camera there, `islesStage.ts` `fly`; the screen's outline on the sea once closer than the whole world, an island's view included, `islesCamera.ts` `islesFootprint`), with a lens's legend above it in `.isles-corner`, not on a phone nor while a place is open (tests in `islesMinimapDrawing.test.ts`, `IslesMinimap.dom.test.ts`); an open place's lamps and kept windows glow at night (`islesInPlaceMeshes.ts`, the kit's `planks` and `courses` stand in for the prototype's textures); while a place is open the Town Master's greeting waits (`useGreetingHold`, `townMasterGreeting.ts`) and the toolbar keeps only the camera's controls (the lens, Frame all and the island chooser wait, as the world's keys do, and the list tree is hidden), and the phone's rail keeps zoom and More; a search result steps out of an open place before it flies; menus are on the layer stack; pointers run on World's shared gesture machine (`isles/islesGesture.ts`, as Town's camera): one finger pans, two pinch (an open place stays open while they zoom), and a second finger never replaces the first's drag; on a phone the Shipyard's text keeps the 11 px floor; cards (the peek, a truck's, a rider's) and an open place's card are bottom sheets above the dock; in-place controls grow to Town's 24 px compact target about their centre (`IslesInPlace.tsx`); Visual quality Auto picks Low. Review fixes (checkpoint 7): leaving the view with a place open returns the kept stage to the world (`IslesInPlaceController.use`); the room light stays in the scene, dark while closed, so opening a place compiles no shader; while a place is open only the camera keys act; the walked pier's crates count through `places/warehouse/model.ts` `warehouseRepoCrates`; the places read the view's clock; a turned phone frames the open level again. The scale lane's places files open and close three places three times and checks draw calls, programs and that geometries and textures return to rest. Tests: `IslesOverlay.dom.test.ts` (the phone rail; keys while a place is open), `IslesCard.dom.test.ts` (the sheet), `islesInPlaceMeshes.test.ts` (the light). The prototype's scene, ported (port commit 1): `islesAtmosphere.ts` (the prototype's sky keys sampled at the hour Town's time of day shows, its held day, dusk and night at the prototype's hours, eased toward a new choice; Town's weather greys and dims them), `islesSky.ts` (its sky dome: sun disc, stars and moon), `islesLighting.ts` (its hemisphere light, a sun that follows the camera's target with a tight soft shadow box, its cool fill, its exposure and its haze), `islesGround.ts` (each island's land as its bevelled slabs, sand, soil and its mottled grass texture), `islesPlaces.ts` `shoreWobble` (its superellipse coastline round each island's plots, rounder for small islands, read by the land, the beach, the shallows, the bridges and the bus's ring road), `spatial/islands.ts` (each island as close to home as its slot allows: a tight cluster whose drawn coasts, `islandCoast.ts`, stand two metres of water apart, clear of the harbour's water along its quay, `ISLES_HARBOUR_ANGLE`; a one-room island is little more than its cell), `islesCamera.ts` `islesFitBox` (its `fitView`: the archipelago's or an island's box at its pitch and turn; `islesIslandPose` is its `islandView`: an island's drawn coast and a 2 m margin at the island pitch, a landscape screen keeping its 76 px tool bar free, for the stage's island flight and the preview's island links, which start from the prototype's 0.62 rad turn, `islesPreviewView.ts`) and `islesLabels.ts` (its pixels-per-unit rule for which labels read); port commit 2: `islesHouses.ts` (its house: plinth, framed windows with flower boxes, the door and its lamp, a tiled gable roof in the room's colour with a chimney, desks in two columns, each agent with its back to the street and its monitor facing it (`ISLES_SEAT_FACE` in `islesPlaces.ts`; the lit screen on the monitor's face in `islesActors.ts`; close up, each screen's face, its agent's World status and task, in `islesScreens.ts`, the faces from `IslesView.tsx` through `IslesScene.screens` and `islesWorkOf`; a desk for every terminal of every tab, never folded, from `ISLES_PRESENTATION_BOUNDS` and `islesDeskUnits` in `spatial/islands.ts` and `IslesPlotLook.units` in `islesModel.ts`; every desk's Town name close up, crowded plates a row down or up then compact, in `islesLabels.ts` `fitsOf`); each island's roads as one connected graph in `islesStreets.ts` (the home island's ring from `islesBus.ts` `islesRingPoint`), drawn by `islesDressing.ts`, test `islesStreets.test.ts`; a bridge's span (whole, being built, broken) from the published reach and machine state in `islesModel.ts` `spanOf`, drawn by `islesBridges.ts` `standing`, its gap's label in `islesTargets.ts`; the room in close-up naming its desks, and only the room looked at naming any, in `islesLabels.ts` `islesVisibleLabels` (`closeUp`, `lookedAt`); on the island view a building is named only while hovered (`hushed`, the hover from `IslesOverlay.tsx`; a touch-only screen names them as before), its house opening at a phone's set-back close-up in `islesStageTuning.ts` `islesOpensWithin`, and a phone's first room press opening the close-up only in `IslesLayer.tsx` `activate`; an agent's quest pennant from `islesTargets.ts` `islesWorkOf` on its plate (`IslesOverlay.tsx`, `.isles-quest`), and the lantern left off where the pin carries the mark (`islesActors.ts` `figureMark`), a shelf and a plant; a tower is its apartment block of brick and plaster floors with balconies and a parapet roof; `createIslesRoofMaterial`, its roof tiles) sized by `spatial/islands.ts` `houseSize`, which the layout key reads instead of a tab count; port commit 3: the labels in the prototype's styles (`IslesOverlay.tsx` `IslesLabelBody`, `isles.css`): an island's name in spaced capitals over its runtimes' lamps and its status line (busy, needs you, its machine's state, this machine), all from `islesTargets.ts`; a room's light plate with a dot a desk from its windows; a civic place's plate with its icon; a pin compact from afar and named close up (`islesLabels.ts`), and every other agent named at its desk once the houses open; `islesOpen.ts` opens the houses close up in the vertex shader (walls to a fifth, facades and a tower's front off, `islesActors.ts` panes with them) by one uniform; `islesCamera.ts` `islesHousePose` is the prototype's close-up of one room, and its nearest zoom is the prototype's; home town: `spatial/islands.ts` `ISLES_HOME_TOWN`, `ISLES_HOME_STREETS` and `homeSlot` lay the home island out as the prototype's town (civic row, plaza, avenue, house slots), `islesKit.ts` ports the prototype's `box`/`cyl`/`gableGeo` helpers into merged parts at half scale, `islesCivicArt.ts` holds each civic place's prototype exterior as a base and a shell (an open place keeps the base and fades the shell, `islesInPlaceMeshes.ts` `civic`) plus the Town hall and bus depot, and `islesCutaway.ts` cuts those two as well; the Apartments' blocks follow World's published harnesses (`useApartmentCounts`); port commit 4: `islesDressing.ts` streets in the prototype's pale cobble, a phone's overview at the prototype's steeper pitch (`islesFitBox`), and the preview scene's parity links (`islesPreviewView.ts`: `view=close:<room>`, `view=place:<id>`, and `inside=<id>&level=<1|2>` opened by `IslesLayer.tsx` `usePreviewInside`); the controls carry Town's sky menu, `spatial/TownSkyControl.tsx`, whose time of day and weather both views follow. Testing-only: `?townWarehouseFixture` and `?shipyardFixture` fill the yard and the harbour. `?scene=world-preview` (`scale/previewFixture.ts`) is a page-local synthetic World shaped like the design's prototype: its hosts answer `launcher.catalog` with a harness in each college state (`worldPreviewCatalog`: ready, logged out, not installed, not checked); it publishes a Town master through World's replica (`worldPreviewProfiles`, `worldScene.ts` `profiles`); Studio, Buildbox, Atlas and a stale Pi lab with the prototype's rooms, a nine-desk tower, chosen room colours and agents in every state; published machines with Buildbox's herdr-core still connecting and Edge with nothing installed; two agents in the bin; the prototype's fuel readings; its finished, unreviewed agents by World's rule, `sceneRuntime.ts` `finished` (`worldScene.ts` shows it instead of World's set, so they wait for review with their ✓ in both views and a review takes one out). Add `&townWarehouseFixture&shipyardFixture&apartments-preview=blocks&usageFixture&memoryFixture` to fill every place. The Apartments' preview residents live on the scene's first ready host, so its away agents offer Resume agents (`places/apartments/apartmentsPreview.ts` `previewHost`). Test: `scale/previewFixture.test.ts`. Exterior art (fidelity 3): `islesCivicArt.ts` (each civic place's silhouette on its plot, its sign lettered in the prototype's face by `islesSignType.ts`, test `islesSignType.test.ts`: the domed Observatory, the columned Library, the University's clock tower, the brick Warehouse, the Post office, the Apartments block, the Town centre's plaza and fountain), `islesDressing.ts` (paving under the plots, paths to the gate and every landing, lamps, bushes, flowers and shore rocks, and on an outer island the prototype's yard of trees, a water tower, a shed and crates, placed from the island's key), `islesParts.ts` (the merged parts every mesh builds from) and the houses' windows and doors in `islesGeometry.ts`; windows and lamp heads are each island's glow mesh (`islesIslands.ts`) in one unlit material, glass by day and amber toward night, red past 1 and blue held under it so tone mapping keeps the hue (`islesGlow.ts`, `islesGlow.test.ts`; parts in the lamps' own colour are the prototype's cream globes by day through the material's shader, which `islesOpen.ts` chains after); High draws through a bloom that follows the night and is skipped by day (`islesBloom.ts`); the sea's shader draws shallows and foam from a distance-to-shore texture built once per layout from each beach's shore (`islesShallows.ts`, `islesSea.ts` `setShores`), so their cost doesn't grow with the islands, and the haze is the prototype's fog at the camera's distance (`islesLighting.ts`). Labels: `islesLabels.ts` places a label with its sign, then without it, then (a place) nudged above, below or beside its building, so every place is named at island distance (`IslesTarget.sign`: the Warehouse's counts, or "connect GitHub" while GitHub is closed). Scale lane: `IslesScaleTown`, `IslesScaleThirty`, `IslesSwitchesTown`, `IslesSwitchesThirty` (a quarter-size window), `IslesPlacesTown`, `IslesPlacesThirty` and `IslesFallback.browser.test.ts` on `web/src/world/testing/isles-scale/` (`islesScaleCase.ts`). The view feature: `web/src/features/world/` (Visual quality in `world.settings.tsx`); layout and bridges: `web/src/world/spatial/islands.ts` (the civic places' keys and names in `spatial/civicPlaces.ts`, which Town's startup reads without the layout); published machines: `web/src/world/spatial/publishedHosts.ts`.
- The World view's keys and parts: every spatial view's shared pieces are in `web/src/world/spatial/play/` (the card, keys and selection: Find and act in the [Town notes](../town/notes.md); `usePlayKeys.ts`: the page's one key listener, with `keys.ts`: silent while typing, in a terminal, a menu, a dialog or an agent's question, and while a chat's question holds the page's keys, `web/src/pageKeys.ts`, test `web/src/components/AgentHistoryDrawer.paneChat.test.tsx`; `selection.ts`: what is selected, in page memory, with its connection and generation; `shownAt.ts`: where a spot of the layout is drawn; tests beside them and `web/src/world/isles/islesShownAt.test.ts`). `IslesLayer.tsx` puts together `islesPlayPorts.ts` (what the view gives the shared card and keys), `useIslesTargets.ts`, `useIslesFind.tsx` (One search), `IslesPeekPanel.tsx`, `useIslesHands.ts` (hover, press, carry), `useIslesOpenPlace.ts`, `useIslesDeliveryCard.tsx`, `useIslesRobotCard.tsx` (the seam for a pressed robot's card), `IslesLegend.tsx` and `useIslesNotice.ts`; `islesStage.ts` draws with `islesStageCamera.ts` (pose, flights, projection), `islesStageInput.ts` (pointer) and `islesStagePlace.ts` (the open place and its cutaway). N works with a building open: it closes it and goes. Tests: `IslesOverlay.dom.test.ts`, `IslesLayer.dom.test.ts`.
- `web/src/world/worldSearch.ts`
- One search: `web/src/world/worldFinder.ts`, `web/src/world/WorldViewToolbar.tsx`, `web/src/world/viewSearchShortcut.ts`, `web/src/commandBoxKey.ts`, `web/src/world/town/useTownSearch.ts`, `web/src/world/board/useBoardSearch.ts`
- Find any agent: `web/src/world/worldFinderBox.ts` (finds, the opening list and choosing on a map), `web/src/world/worldCommandBox.tsx` (the rows), `web/src/components/CommandCombobox.tsx`, `web/src/components/useCommandLook.ts` (the camera follows the highlight), `web/src/components/commandNumberShortcuts.ts`, `web/src/components/CommandActionItem.tsx`, `shared/harnessLabels.ts`
- herdr-core terminal in Spaces and its strip (#1390): `web/src/world/SpacesCoreTerminal.tsx`, `web/src/world/SpacesCoreStrip.tsx`, `web/src/world/spacesCore.ts`, `web/src/world/useSpacesCore.ts`, `web/src/world/spacesCoreTerminal.css`, `spacesSurface.tabs` in `web/src/appShellLayout.tsx`, `selectTab` in `web/src/appShellState.ts` (prop type in `web/src/appProps.ts`), `selectOnly` in `web/src/components/WorkspaceTree.tsx`
- `herdr-world open` (#1383): `shared/worldOpen.ts` (kinds, link), `shared/placeSettings.ts` (the Settings page of each place), `server/src/features/open/` (resolve, CLI, delivery), last sighting in `server/src/features/presence/register.ts`, `web/src/world/worldOpen.ts` through `openFound` in `WorldFoundationApp.tsx`, links via `listenForTaskNotificationActivation` in `web/src/taskNotifications.ts`, `entryId` in `web/src/world/town/TownLibraryHall.tsx`
- `web/src/layerStack.ts`
- Runtime groups and the navigator: `web/src/world/runtimeGrouping.ts`, `web/src/world/runtimeGrouping.settings.tsx`, `web/src/world/useHostGroups.ts`, `web/src/world/navigatorGroups.ts`, `web/src/world/WorldNavigator.tsx`
- Spaces rows read World's published names (#1525): `usePublishedPaneName` and `AgentRow` in `web/src/components/WorkspaceAgentRows.tsx` (agent and terminal titles, context-menu header), `nestedAgentPaneIds` in `web/src/components/WorkspaceRows.tsx`, the tab chips' desk name in `web/src/workspaceTabChips.ts` and server-session tab labels in `web/src/useAllServerAgentSessions.ts`
- `web/src/worldHosts.ts`
- `web/src/store/uiSettings.ts`
- `server/src/terminal/settings-rpc.ts`

**Tests:**

- `web/src/world/testing/shellWorldFixture.ts` publishes explicit fake-runtime edits, including split geometry, for `web/src/paneJump.browser.tsx`, `web/src/filePreviewNavigation.browser.tsx` and `web/src/annotations.browser.tsx`; `web/src/appShellState.dom.test.ts` (finish render isolation, live switcher, agent-list label/rename preservation, published focus/name and browser-local selection, wrong-generation refusal, unselected browser navigation never creates a parked terminal); `web/src/components/useMobileControlsDrag.keyboard.test.ts` (zero layout reads on unrelated commits, drag/keyboard/Composer geometry, a hidden stack's stale position); `web/src/world/WorldFoundationApp.test.ts`
- Spaces names: `web/src/components/WorkspaceAgentRows.test.ts`, `web/src/components/WorkspaceTree.servers.test.ts`; fixtures stand in for World's publication through `web/src/world/testing/publishedNames.ts` and `web/src/world/testing/fakeWorldAggregate.ts`
- `web/src/world/visualRouteActions.test.ts`
- `web/src/world/worldSearch.test.ts`
- One search: `web/src/world/worldFinder.test.ts`, `web/src/world/viewSearchShortcut.dom.test.ts`, `web/src/world/worldSearchMatches.test.ts`, `web/src/world/HostsFilter.browser.tsx` (delayed workspace arrivals publish through World for pending/timeout Inspector admission), `web/src/world/WorldTerminalHandoff.browser.tsx`
- Find: `web/src/world/spacesCore.test.ts`, `web/src/world/useSpacesCore.dom.test.ts`, `web/src/world/WorldNavigatorWorktree.browser.tsx` (core host rows), `web/src/world/worldCommandBox.test.tsx`, `web/src/commandBoxKey.dom.test.ts`, `web/src/foundTerminalReveal.dom.test.ts`; open: `server/src/features/open/open.test.ts`, `web/src/world/worldOpen.test.ts`
- `web/src/systemBack.browser.tsx`; `web/src/systemBack.ts` caps World's own Back (removing guards, a reload's leftovers) at the Navigation API's `currentEntry.index`, because at its 50-entry cap Chrome prunes entries pushed without a gesture first, so a guard's depth can count entries that are gone (`web/src/systemBack.test.ts`)
- `web/src/world/SharedViewCreation.browser.tsx` waits for the selected view's rendered effects, canonical URL and owned Back traversal before starting creation; creation must then preserve that route.
- `web/src/world/runtimeGrouping.test.ts`, `web/src/world/navigatorGroups.test.ts`, `web/src/worldHosts.test.ts`
- `server/src/terminal/runtime-grouping-*.test.ts`, `server/src/terminal/runtime-grouping-schedules.fixture.ts`
- `server/src/terminal/settings-rpc.test.ts`

**Pitfalls:**

- The Hosts filter is not the operational connection selector.
- Actions capture the explicit entity; hidden Spaces focus must never supply a target.
- Retired Office/Graph/Tree routes redirect without creating a Back loop.
- `herdr-world open` is shell navigation's only CLI and opens only through `openFound`, search's path; connection CLI ownership is in runtime-federation.

## Usage reference

- **Spaces** is the focused operational workspace: terminals, files, changes,
  annotations, worktrees, and Agent History for one selected connection.
- **Town**, **Board** and **Desk** show the aggregate of local and SSH hosts.
  **Hosts** (in the top bar; on a phone in Zen, in the corner view menu too)
  defaults to All hosts and persists an explicit host set independently
  of **Manage connections**; both places show and change one filter per
  browser. It lists one row per machine (this computer or one SSH
  destination, as Town's buildings), Herdr TUI and herdr-core together, named
  by its first runtime: `<name> · ready`, or `<name> · 1 of 2 reconnecting`
  when its runtimes differ. Checking or unchecking a machine covers all its
  runtimes; the count and "N hosts" count machines. Unchecking the last
  checked machine leaves **No hosts** (an empty selection, kept on reload);
  **All hosts** brings everything back. The selection is saved
  as connection IDs (`web/src/world/hostsFilter.ts`), so one saved before
  #1227 shows its whole machine (`hostsFilterByMachine` in
  `web/src/worldHosts.ts`). Each runtime's own state stays in **Manage
  connections**. Filtering preserves open resources and terminals;
  removed saved identities are pruned, with an explained return to All hosts
  when none remain. Offline hosts keep labelled roots; an empty catalogue offers onboarding.
- **Point the owner at something** (`herdr-world open <kind> <id>`, #1383):
  - **Kinds:** an agent (`--chat`, `--terminal` or `--files`; plain opens
    Chat, or the terminal when its harness has no Chat), a room
    (`workspace:<ID>` or its name), a question (its ask ID), a Library entry
    (a memory entry ID or path, or an artefact ID), a view, and the Settings
    page of a place of the town (`settings observatory`; `shared/placeSettings.ts`).
  - **Where it opens:** the World page that saw the owner last; with `--all`,
    every open page. It lands where choosing the element in search lands.
    Any target other than a Settings page first closes an open Settings
    (`closeSettings` in `web/src/settings/host.ts`), so it shows in front.
  - **The link:** printed every time, in the notification link format, with
    no token; `--print` prints only the link. An unverified caller opens
    nothing: it gets the link and, with `--json`, the facts below. There, `network_links` has the same link at each address
    World listens on for other computers; none when it is loopback only.
  - **Outside the browser:** for an agent on the Herdr TUI, `--json` also has
    `attach`: the program that shows its terminal in another terminal, and
    whether it runs on World's computer (`server/src/features/open/attach.ts`).
    The Herdr app view opens its desks with it, after comparing the answer's
    terminal and generation with what it showed. World never runs it.
  - **Refusals:** an unknown id exits 4; an ambiguous one exits 3 and lists
    its matches with `pane:`/`workspace:` IDs and `--connection`; an offline
    host exits 3.
  - **Spaces:** a question can't open there (no Needs you); an agent's Chat
    or Files opens its terminal, with a notice.
  - **Waiting:** a link opened as World starts waits for its host's first
    snapshot; a Library entry also waits for that host's first shelf read
    (`libraryDecided` in `web/src/world/memory/memoryTargets.ts`).

## Workspace, Tab, and Pane Navigation

- Browse workspaces and recognized agents; create, rename, focus, pin, or close
  workspaces and create, rename, colour, switch, or close tabs.
- Group linked Git worktrees under their repository. Pin workspaces/worktrees
  to the top and collapse groups; preferences stay in this browser.
- With more than one server connected, the Spaces workspace list's heading
  switches between **Current** and **All servers**. All servers lists every
  ready connection's workspaces and agents from World's shared observation,
  labels each with its server and keeps worktrees nested. Selecting a row opens
  its server; another server's menu only navigates. Stale hosts stay out, and a
  failed observation shows its error.
- A host is a machine, always. World's navigator puts this computer's Herdr
  TUI and herdr-core under one heading with a **Herdr TUI** row and a
  **herdr-core** row (each with its own tree, colour and actions); Desk's
  other-host summaries, the Hosts control (each machine's
  runtimes named inside its row) and its filter count and name machines the
  same way. A machine on its own runtime keeps a plain host row.
- **Settings → This World → Group runtimes** decides only how Town's buildings
  and Board's zones draw a machine's runtimes, for every browser: **One per machine** (the default),
  one building; **One per runtime**, one building per runtime (two
  connections to one socket are one runtime). It never changes how many
  hosts there are.
  The value lives in the service's settings (`ui.runtimeGrouping`); the
  browser keeps no copy. One browser's earlier Town buildings choice moves
  there once, as an `only_if_absent` update the service applies inside its
  settings writer. Changing it is a World command (`world.command`, entity
  `setting`) that leaves one history entry; a plain settings write of it is
  refused. The service works out both levels, hosts (machines) and Town's
  buildings, with members, order and labels (`shared/hostGrouping.ts`), and
  publishes them with the setting in one World revision; host lists read
  `hosts` through `hostGroupOf` / `groupByRuntime` in `web/src/worldHosts.ts`,
  and only Town and Board read the buildings (`groups`, Board through
  `buildingGroupOf`).
- Workspace rows show numbered tab chips with each tab's agent status, folding
  extra tabs into **+N**, and keep the server badge in the right column. In
  Spaces a chip focuses its tab; in World's navigator it selects the workspace
  without moving Herdr's focus.
- Split panes right/down, resize boundaries, focus neighbors, zoom, or close.
  Drag a pane handle onto another tab in the same workspace, onto a pane edge
  in that tab, or onto **+** to break it into a new tab. Hover a tab to open its
  panes before dropping. Overflowing desktop tab strips offer scroll controls.
- Search workspace, worktree, file, tab and pane actions in the command
  menu (`Cmd+K` on macOS, `Ctrl+K` elsewhere, or `Cmd+Option+K`/`Ctrl+Alt+K`
  from a terminal or text field). It is World's one search: `/` and
  `Cmd+F`/`Ctrl+F` open the same box, and so do a view's search button and the
  phone's **Find or act**. A workspace-relative or
  absolute path opens the file. Agents are found in its **In World** group,
  in every view (see Find or act in terminal-windows notes); Spaces has no
  separate list of its own connection's agents. The group shows 12 finds at a
  time; its **Next** and **Previous** rows page through the rest without closing
  the box, so agents that read alike stay reachable. Enter or a click goes to a
  found agent in the current view (in Town and the World view it is selected and the
  box closes, `spatial/play/playSearch.ts`; in Board the box stays open, and choosing the
  same row again opens its Inspector: `go.stays` in `worldFinderBox.ts`). With nothing
  typed the box lists who needs you, recent agents and the selection's actions with their
  keys; a state ("idle", "waiting") lists its agents before any setting. Shift+Enter or the row's **Open
  terminal** opens its terminal window in the view you are in and never changes the view
  (`openWorldFindHere`); in Spaces, a herdr-core agent shows its terminal in Spaces' terminal area in place of the Herdr tab
  (`web/src/world/SpacesCoreTerminal.tsx`); **Close** returns to the tab.
  Clicking an agent or terminal of a live herdr-core host in Spaces' navigator
  opens it the same way; those rows only choose (no menus, dragging or **New
  workspace**, which are Herdr TUI operations), and a stale host's rows stay
  inert. While a core terminal shows, the tab strip lists that host's live core
  terminals in World's room order, room names between them when there are
  several rooms, the open one marked (`SpacesCoreStrip`). An agent's tab shows
  its name; a plain terminal's shows its own herdr-core name (the pane row's
  `label` from `coreTopology` in `server/src/herdr-core/topology.ts`, which
  World's leaf label uses in every view). A click, the
  previous/next tab shortcuts (`Alt+Shift+←`/`→` by default) or the numbered
  tab shortcuts switch terminals; nothing is sent to herdr-core, and new/close tab keys do
  nothing. Like a find, choosing a tab shows its terminal over an expanded
  Inspector. A terminal that stops leaves the strip; the open one stays, struck
  through as gone. On a phone the strip scrolls and hides with one tab.
  Every terminal a find opens closes an expanded Inspector (or any Inspector
  on a phone) first, through App's `revealTerminal` request.
- Toggle **Zen mode** (`Cmd+Shift+Z` on macOS, `Ctrl+Alt+Z` elsewhere) to hide
  the topbar, tab strip, and sidebar and run the terminal flush to the window.
  Hovering the Exit Zen tab slides the topbar back, and it stays while one of its
  menus is open. The sidebar still toggles inside Zen and returns to its prior
  state on exit; split layouts keep pane borders. Every World view opens in
  Zen by default, with one choice shared by Town, Board, Desk and Spaces; the
  settings menu's **Zen mode** switch turns it off or back on. While Zen is on,
  a view picker beside Exit Zen switches between the views. On a phone, Zen
  hides the top bar and bottom navigation on every root screen, Spaces' list
  included; a corner button opens the views, **Hosts**, **Find or act** and
  **Show the bars**. **Hosts** there opens the top bar's Hosts filter in the
  menu's place, with **Manage connections**, and changes the same selection;
  Tab moves between its controls, and Tab out of it closes it, as Tab closes
  the views menu. On a short screen the menu scrolls, so every choice stays reachable.
  A terminal is a detail screen and keeps its own bar, with Back. Stored in
  this browser.

Herdr 0.9.0 uses **Local navigation** per browser/connection; legacy connections
use **Shared navigation**. Reconnect preserves live selections; reload starts
from Herdr's selection. Closing/moving a selected pane selects a remaining pane
in its tab, then a remaining tab/workspace. Topology changes, terminal sizes,
and same-tab pane focus (including `follow` cwd) remain shared.

Creation preserves Herdr's cwd policy and needs an open, connected source
terminal tab; unavailable sources show an error. An empty session can create its
first workspace directly. See [compatibility](../../../../docs/DEPLOYMENT.md#herdr-compatibility).

### Recent Pane Switcher

The switcher includes the 12 most recently focused live panes plus the current
layout, across tabs/workspaces. Entries show workspace, tab or cwd, and agent
icon/status. Closed panes leave history automatically. The keys below use the
macOS preset; see [other platform bindings](notes.md#keyboard-shortcuts).

| Key | Action |
| --- | --- |
| `Ctrl+Tab` | Open at the previous pane; hold Ctrl and repeat Tab to advance |
| `Ctrl+Shift+Tab` | Move backward |
| `Up` / `Down` | Move through entries |
| Release `Ctrl` or press `Enter` | Switch |
| `Esc` | Cancel |

### Pane Search

`Alt+K` opens search over every live pane on the selected connection, including
panes absent from the recent switcher, and agents on the other ready servers;
choosing one of those opens its server's pane. Filter by workspace, tab, cwd,
agent name, or status. Search terms can appear in any order and must all match;
results retain their recent-first order. Use Up/Down or Tab/Shift+Tab to choose,
Enter to switch, and `Alt+K` or Esc to close. Releasing the opening modifier
does not commit a search selection. Press K in the recent switcher to convert it
to search.

## Mobile and PWA

- Town Chat controls have 44 × 44 px touch targets on phones, including
  buttons drawn smaller than their tap area.
- In an ordinary mobile shell terminal, **Agent terminals** beside Message
  launches an agent in that pane with Enter. Start with an empty shell prompt
  and draft. The pencil edits each command, including arguments or an executable
  not detected on the host; preferences stay in this browser per connection and
  agent. **Reset** restores the detected default. A failed send keeps the command
  in Message. Existing agent and pad terminals do not offer the launcher.
- List panels use the command picker's borderless rows, compact headings and
  selection highlights. World's shared top app bar and managed-window Tabs
  sheet keep their existing navigation and window-restoration behavior.

The Message editor sits below each terminal in normal layout flow. Tap it to
raise the keyboard and compose; Direct explicitly enables raw terminal input.
Tabs and More stay in World's shared top app bar. If an upload finishes after its
Direct destination retires, World keeps the path in the original Message draft
and reports the failed insertion instead of sending it to another pane.

- Responsive terminals, Inspector, and viewport/keyboard handling. **Settings →
  Appearance → Layout → Display mode** offers Automatic/Mobile/Desktop.
  Automatic uses **Mobile up to (px)**: 768 by default, adjustable 320–2560 CSS
  pixels. Mobile stays mobile at any width, including after reload.
- URL overrides `?layout=mobile`, `?layout=desktop`, or `?layout=auto` beat saved
  mode. Choosing a menu mode clears that override, preserving other parameters.
- Choose **Agents on top** or **Workspaces on top** independently for each layout
  under Layout Preferences. This affects the separate Agents panel; mobile defaults
  to agents first, desktop to workspaces first.
- Touch taps and swipes read terminal output without opening the device keyboard.
  The bottom-right keyboard button (**Open terminal input**) opens the composer;
  its **Type directly into the terminal** mode sends keys straight to the pane. A
  light touch tap on the terminal dismisses the keyboard without sending input. Scrolling keeps
  input active. Mouse selection and physical-keyboard input work in either layout.
- Long-press a word directly in the terminal, drag either selection handle, then
  **Copy** or **Add comment**. Copy keeps the selection; **Done** or Escape returns
  to reading without opening the keyboard. Scroll before selecting older output:
  touch handles cover the displayed viewport. Output stays connected and the
  displayed frame freezes until selection ends, then shows pending output.
  Legacy incremental streams resume automatically at a 1 MiB buffered UTF-16
  payload limit without discarding output or a captured comment.
- Configure the floating terminal panel's `2×8` shortcut grid and up to four
  side buttons. Empty editor slots keep their positions but compact at runtime.
  Actions include Ctrl, arrows, Enter variants, full/half-page scrolling, and
  Paste (text or uploaded clipboard-image paths).
- Switch split panes or use the Tabs sheet to create/switch/close tabs when the
  strip is hidden. The composer supports native IME, dictation, multiline text,
  and images: **Insert** does not execute; **Send** adds exactly one Enter.
  Drafts stay in memory per connection/pane; closing their pane/tab/workspace
  asks before discarding them.
- A bundled glyph-only Nerd Font supplies common terminal icons. Install as a
  PWA in iOS/iPadOS Safari, macOS Safari, Chrome, or Edge to remove browser chrome.
  It still needs a reachable Herdr World process, not offline access. Use **Settings →
  Reload page** in the browser or PWA.

Mobile shortcuts and appearance stay in this browser, not Herdr configuration.

## Keyboard Shortcuts

Open **Settings → Keyboard → Keyboard shortcuts** for the searchable
list and preset editor on desktop/mobile. Lists and hints show active bindings.
See the [desktop](../../../../docs/screenshots/keyboard-shortcuts-desktop.png) and
[mobile](../../../../docs/screenshots/keyboard-shortcuts-mobile.png) editors.

- **Automatic** detects macOS/iOS, Windows, or Linux/Android; explicit presets
  override detection.
- **Edit** records/types up to three alternatives, restores defaults, or unassigns
  an action. Editing built-ins creates a custom copy. Overlapping conflicts are
  rejected while ordinary typing, IME, and dialog dismissal stay available.
- **Save as** creates named presets; **Active preset** switches them. Edits save
  immediately on the World service and follow you to every browser, even
  while the selected Herdr connection is offline. A custom preset applies only
  on the platform it was written for; elsewhere that platform's defaults
  apply. **Export/Import** transfers presets as JSON; deleting a custom preset
  returns to Automatic.
- Letter/number bindings use physical keys, unaffected by modifier-produced
  characters. Recording captures only keys the page receives; choose alternatives
  for browser/OS-reserved shortcuts, including macOS tab shortcuts.

Common defaults (Linux/Android overrides follow the table):

| Action | macOS / iOS | Windows / Linux / Android |
| --- | --- | --- |
| Command menu | `Cmd+K`; `Cmd+Option+K` in a terminal or text field | `Ctrl+K`; `Ctrl+Alt+K` in a terminal or text field |
| Sidebar | `Cmd+B` | `Ctrl+Alt+B` |
| Workspace Inspector | `Cmd+Shift+B` | `Ctrl+Alt+Shift+B` |
| Expand / restore Inspector (desktop) | `Cmd+Option+Enter` | `Ctrl+Alt+Shift+Enter` |
| Annotations | `Cmd+Option+A` | `Ctrl+Alt+A` |
| Zen mode | `Cmd+Shift+Z` | `Ctrl+Alt+Z` |
| Recent pane switcher | `Ctrl+Tab` | `Ctrl+Alt+J` |
| Pane Search | `Alt+K` | `Alt+K` |
| Find or act (World's one search, same box as the command menu) | `/` or `Cmd+F` | `/` or `Ctrl+F` |
| Create / close tab or pane | `Cmd+T` / `Cmd+W` | `Ctrl+Alt+T` / `Ctrl+Alt+W` |
| Previous / next tab | `Cmd+Option+Left/Right` | `Alt+Shift+Left/Right` |
| Focus neighboring pane | `Cmd+Ctrl+Arrow` | `Ctrl+Shift+Arrow` |
| Split right / down | `Cmd+D` / `Cmd+Shift+D` | `Ctrl+Alt+D` / `Ctrl+Alt+Shift+D` |
| Zoom / restore pane | `Cmd+Shift+Enter` | `Ctrl+Alt+Enter` |
| Arrange Single / Cascade / Columns / Rows / Grid / Restore | Unassigned; use Actions or set custom keys | Unassigned; use Actions or set custom keys |
| Numbered tab | `Ctrl+1…9` | `Ctrl+Alt+1…9` |
| Numbered command menu action | `Option+1…9` | `Alt+1…9` |
| Workspaces | `Ctrl+Shift+W` | `Ctrl+Alt+O` |
| File Explorer | `Cmd+Shift+E` | `Ctrl+Alt+E` |
| Diff Viewer | `Ctrl+Shift+G` | `Ctrl+Alt+G` |
| Agent chat | `Cmd+Shift+H` | `Ctrl+Alt+H` |
| Search raw preview / diff | `Cmd+F` | `Ctrl+F` |
| Send composer / add review comment | `Cmd+Enter` | `Ctrl+Enter` |
| Copy terminal selection | `Cmd+C` | `Ctrl+Shift+C` / `Ctrl+Insert` |
| Terminal paste | `Cmd+V` | `Ctrl+V` (also `Ctrl+Shift+V` on Linux) |
| Open terminal links / file paths | `Cmd+Click` | `Ctrl+Click` |

Linux/Android uses `Ctrl+Alt+Shift+T` to create tabs, `Ctrl+Alt+Shift+D` to
split right, and `Ctrl+Alt+Shift+S` to split down, avoiding common Linux desktop
shortcuts for launching a terminal or showing the desktop.

Terminal copy, page/half-page navigation, and modified Enter are configurable
here. Copy needs a selection; plain `Ctrl+C` remains terminal input. Native text
editing, editor search, and shell/agent keys follow those apps. Native clipboard
gestures remain; remapped paste needs the browser Clipboard API. Touch controls
use the separate **Mobile terminal shortcuts** editor.

Esc dismisses dialogs, menus, notifications, and update banners. Tab/arrows
navigate controls. The pane switcher accepts Up/Down, Enter, or release of its
opening modifier. Diff search uses Enter/Shift+Enter for next/previous. Select in
mouse-aware apps with Option-drag (macOS) or Shift-drag (elsewhere).

## Shortcut cheat sheet

On desktop, open the searchable, read-only overview of your active shortcut preset
with Cmd+Shift+K on macOS or Ctrl+Alt+Shift+K on Windows/Linux, the top-bar command
icon, Actions, or Settings → Shortcut cheat sheet. Numbered actions collapse into 1–9
rows. Customize assignments in Settings → Keyboard shortcuts.
