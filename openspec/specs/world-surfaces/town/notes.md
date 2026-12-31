# Town notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file. **World facts:** this view only displays World's publication and derives no fact. Read each fact from the browser replica ([world-model notes](../../world-model/notes.md), [`web/src/world/worldObject.ts`](../../../../web/src/world/worldObject.ts)); send every change through [`web/src/world/worldCommands.ts`](../../../../web/src/world/worldCommands.ts) (`world.command`), `world.act`, `world.launch` or `world.create`. A missing fact joins World, not this view. Town reads: names `shared/worldNames.ts`; status `shared/agentStatus.ts`; colour and look `shared/worldAppearance.ts`; buildings and host order `shared/hostGrouping.ts`; teams and pods `shared/worldGroups.ts`; needs-you `shared/needsYou.ts`; pins `shared/worldPins.ts`; room and desk order `shared/worldOrder.ts`; room, terminal and host facts `shared/worldFacts.ts`. Sections per host ([towns-per-host](../../../changes/towns-per-host/design.md)): the University, Library, Observatory and Apartments (`shared/townSections.ts`, published as `sections`, each section with its member `connections`; `herdr-world ls --json` lists them per host) share one strip. The Library's strip replaces the hall's host picker (`LibraryHallDesk.tsx`, `TownLibraryHall.tsx`); the Observatory's section shows only its host's limits and paces (`townObservatorySectionRead` in `townObservatoryInsideModel.ts`), and a live one's `reason` names each harness whose limits were not read and why (`observatorySectionCounts` in `server/src/world/observatory-sections.ts`; the strip's note, `ls --json`; never read: live with no count); the Apartments' section reads its host's residents and counts (`townApartmentsQuery`'s `connections`, `townApartmentsSectionCounts` from `apartments.hosts`). Links: `/town/<place>?host=<host id>` (percent-encoded) opens that section (`web/src/world/town/townSectionLink.ts`, taken at page start by `WorldFoundationApp.tsx`); another view opens a section with `requestTownPlace(key, { host })`. Layout unchanged with 1 and 10 hosts: `web/src/world/town/townSectionsOutside.test.ts`. Search across sections: each section's bounded `names` (the Library's from `server/src/world/memory-watch.ts`, the Observatory's from `server/src/world/observatory-sections.ts`) are matched by `web/src/world/town/townSectionSearch.ts` in Town's search (labelled building and host; choosing one calls `requestTownPlace`; offline "as of", reading or unavailable "not searched" with why) and by `web/src/world/town/LibrarySectionsFound.tsx` in the Library's search (other hosts by host, "This host only"); tests `web/src/world/town/townSectionSearch.test.ts`, `server/src/world/memory-watch.test.ts`, `server/src/world/observatory-sections.test.ts`.

**Surfaces:**

- Choose Town in the view picker or open /town; use buildings, room cards and desks.
- Reception, board sign/Summary, room/table popovers and the town center ring are entry points. In the World view, a hover card stands clear of the figure and its nameplate, or hides if the stage has no room. Press an agent to select it and again (or Enter) to open it; Shell is an explicit action on its card. Find and act (Town and the World view): N steps who needs you, `,` finished work, `.` quiet, B busy (Shift goes back); F shows a letter on everything in view (F again, Escape, a press or a camera that moves puts them away; F is never a letter; once the first of two is typed only the codes it starts stay, and they follow the camera instead; Shift makes no difference; crowded ones stand beside each other with a line to their thing); arrows go to the nearest; 1–9 are the islands until Shift+number gives one to the selection (page memory only; twice brings the camera); G then a number, letter or place goes there, its menu after 0.4 s; H the town centre, 0 everything; `?` lists the keys and holding Alt shows them on the buttons. On the selection: A answer (a digit marks, Enter sends), Enter Chat, T Terminal, M Move, C New agent, I Details, E Mark done, U Team up, Delete then Enter the bin. Escape takes one step back. All are in the shortcut editor. A phone has no keys: its sheet has Answer, Chat, Next, Terminal, Move and More.
- Settings exposes lenses, calm motion and reception preferences; phones retain semantic targets.
- TUI and core share Town; core pins derive from herdr.pinned, TUI pins from World settings.
- Quiet working agents and Room labels show: Settings → Town & views; this browser's `townQuietMinutes` and `roomMarks` are stored by `officePreferences.ts`. Room labels show (search "dots") keeps red and green marks only by default, or Every desk; its rule is `spatial/roomMarks.ts` over World's agent urgencies, read by the World view's room labels (`useRoomMarks.ts` → `islesTargets.ts`).
- `browserStorage.ts` prefixes `officePreferences:v1` as localStorage key `herdr-world:foundation-v2:officePreferences:v1`.

**Code:**

- `web/src/world/town/`, including `web/src/world/town/townLens.test.ts`; the lens model is shared, `web/src/world/spatial/lens.ts`. Harness names and colours (#1690): `shared/harnessLabels.ts` holds each harness's one display name and colour (`harnessName`, `harnessColour`); Apartments' plates and resident cards, the Observatory's sign, lights and hall, the Harness lens (`web/src/world/spatial/lensHarness.ts`, whose Other agent and Plain shell groups are presentation only), the Library, usage text and `herdr-world usage` read it; `server/src/world/world-cross-view.test.ts` checks they agree.
- `web/src/world/spatial/`: rules every spatial view shares, Town's to own until the World view's capability lands (world-view design D6): in-place state and path, Next and pin order (`pinOrder.ts`, with Town's desk pins), looks, press and actionability, out of fuel, urgency order, state colours (`stateColors.ts`), quiet work, reception filter, daylight, weather, bus schedule, host groups, steps; agent places (`agentPlaces.ts`: reception queue order and bound, overflow, lounge, and the page's waiting record Town's rail, Board and the World view share), finishes (`finished.ts`), the presented office with finishes and out of fuel (`presentedOffice.ts`), published machines (`publishedHosts.ts`). The scene runtime both views' observation uses: `web/src/world/scale/sceneRuntime.ts`. `spatialView.ts` holds the props a spatial view receives; `viewBoundary.test.ts` keeps it, `places/` and the World view free of Pixi and Town modules, and Town free of three.js. Find and act: `web/src/world/spatial/play/`: `SpatialPlay.tsx` is the one card and key listener, loaded with the view; a view gives it `playPorts.ts` (Town's: `town/townPlayPorts.ts`, `town/townPlayStage.ts`; the World view's: `isles/islesPlayPorts.ts`). `playTable.ts` is the one table of actions per kind of thing, `usePlaySubject.ts` what is selected as World has it now, `selection.ts` the selection (connection and generation), `playKey.ts`/`usePlayKeys.ts` what a key means and the listener, `usePlayAnswer.ts` answering, `playNumbers.ts`, `playLetters.ts` (which letter, and where it stands clear of the others; both views say when their camera moves: `PlayPorts.onCamera`, Town's through `town/townPlayStage.ts` `TownCameraWatch`, test `townPlayStage.test.ts`), `playNearest.ts`, `playHints.ts` ("Next time", at most three per action), `PlayCard.tsx`, `PlayFinder.tsx`, `PlayOverlays.tsx`, `playSearch.ts` (what the search box asks of the map), `playKeyBadge.ts` (the key on a button while Alt is held, `data-play-key`). The four lists and their counts: `web/src/world/spatial/next.ts` `spatialQueues`. Answers share `web/src/world/agentAnswer.ts` with Needs you. Tests: `playTable.test.ts` (both views), `playKey.test.ts`, `playNumbers.test.ts`, `next.test.ts`, `SpatialPlay.dom.test.ts`; in Town, `town/townEdgeArrows.browser.ts` and `town/townSelectThenOpen.browser.ts`. Who needs you from afar, World view (`web/src/world/isles/`): roof names and bars `islesRoofSigns.ts`, `islesRoofSignMeshes.ts`; the light over a room and its question `islesRoomLightMeshes.ts`, `IslesRoomQuestions.tsx`; arrows `useIslesEdge.ts` by the rules shared with Town, `web/src/world/spatial/edgeArrows.ts`, clear of the controls by `islesKeepOut.ts`; the opening distance `islesOpening.ts`; `useIslesSigns.ts` gathers them for the stage's `islesStageSigns.ts`. What a press lands on: `islesShapes.ts`, `islesSight.ts`.
- `web/src/world/places/`: place read models every view shows: usage and limits, the post office, observatory and warehouse models; Apartments has its own notes. Town keeps only its geometry: `townPostYard.ts`, `townWarehouseYard.ts`, `townObservatoryLot.ts`, `townInPlaceBox.ts`, `townRoads.ts`, `townEdgeMarked.ts`.
- `web/src/world/scale/`: the scale preview scene and values (`?townScale=`), and the World view's preview scene (`previewFixture.ts`, `?scene=world-preview`, `scaleScene.ts` `syntheticScene`; `previewSceneSlot.ts` loads it before the page's first render, `main.tsx`, and only for that scene, so it stays out of Town's startup load), whose runtime (`sceneRuntime.ts`) also answers its bin and publishes through World's one replica (`worldScene.ts`, `sceneRuntime.ts` `publication`): its machines in place of World's, its grouping with Studio as this machine, its rooms' colours beside World's and its Needs you set, which follows its own questions (asks from `worldAsks.ts` `sharedAsksStore`). Every hook reads them from the replica alone (`useTerminalColors.ts`, `spatial/publishedHosts.ts`, `useHostGroups.ts`, `useWorldNeedsYou.ts`); `&view=` frames the World view as the prototype's deep links do (`isles/islesPreviewView.ts`, parity.md's screens). Scenes and the web fixtures (`?townWarehouseFixture`, `?shipyardFixture`, `?apartments-preview`, `?usageFixture`, `?memoryFixture`) stay reachable in a release build on purpose: they are synthetic scenes built in the page on World's one origin, so only the trusted single user who types the address sees them. A scene's runtime calls, Mark reviewed, bin and the preview's questions are answered in the page (`sceneRuntime.ts` `asksClient`: the prototype's two questions with their choices, and an answer sends its agent back to work), and every write to World's Board document (a Town desk pin or its order) is refused there (`sceneRuntime.ts` `boardClient`), so no scene ID reaches World's Board or asks. Other settings reached from a scene (Focus, the Town master's sounds) are World's real ones.
- `web/src/world/useDeskPins.ts`
- Names: `web/src/world/officeAgent.ts` (agents) and `web/src/world/officeRoom.ts` (desks, pane devices) show World's published `name` (`shared/worldNames.ts`); `web/src/world/worldSearch.ts` finds tables by it
- Observatory inside (#1591, v2): `web/src/world/town/TownObservatoryInside.tsx` (the place: `townObservatoryPlace` gives each level's controls, labels and cards: the limit boards, agents on the floor with their "+N more" plates, the plaque and caption on Limits; the week board's day bars, rows and runs on This week; `useTownObservatoryInside` opens it), `web/src/world/town/TownObservatoryBoards.tsx` (the boards drawn in design pixels into their boxes: `LimitBoard` with its bars, even-use line, resets and verdicts, `OtherBoard`, `WeekBoard` with the Tokens / Time at work split, legend, day bars and What used the most, `AllRowsCard`), `web/src/world/town/TownObservatoryCards.tsx` (budget, at-work, Other harness, not-used, runs-list, group, run and Table cards; `TownObservatoryTable.dom.test.ts`), `web/src/world/town/townObservatoryInsideModel.ts` (layout and words only: `townLimitsHall` picks the boards and the Other rows, `townLimitBoardBoxes` and `townBoardFloor` place them and the agents, `townOtherLine`, `townWeekPlaque`, `townWeekSeries` with `TOWN_WEEK_TOP` and Other, `townWeekDays`, `townWeekScale`, `townWeekRows`; every value is the read's: each board's pace one host's reading, the week's per-day tokens and time per harness, shares and unused harnesses from `shared/usageRunGroups.ts`), `web/src/world/town/townObservatoryInsidePaint.ts` (the hall's close-up art, painted at the place's art pixel), `web/src/world/town/townObservatoryInside.css` (the boards in World's sans, pixel lettering only on plates and the plaque title). Design and screens: `openspec/changes/town-observatory-inside/screens/v2/README.md`; the earlier dome and sky chart screens are history in `screens/compare/` and `screens/legibility/`. Synthetic states: `web/src/world/usage/usageFixture.ts` (`?usageFixture=busy|stale|reached|empty|many|signin`). The exterior stays `townObservatoryPaint.ts`, the sign `TownObservatory.tsx`. Opening a place from another view: `web/src/world/spatial/placeRequest.ts` (`requestTownPlace(key, entry)` keeps the request for the Town that takes it and sends `herdr-world:show-town`, on which `WorldFoundationApp.tsx` shows Town; leaving Town drops a request it could not take); the World view's Observatory opens Town's this way until it is adopted (`isles/useIslesPlaces.tsx`); `web/src/world/usage/usageOpener.ts` (`openUsage(card)` opens This week by Agent, card ids `run:<row key>` and `group:agent:<agent id>`), used by `AgentUsageLine.tsx` and `ResidentUsageLine.tsx`. The closed place: `web/src/world/town/TownObservatory.tsx`.
- Usage and observatory tests: `shared/usageDerived.test.ts`, `web/src/world/town/TownObservatoryTable.dom.test.ts`, `web/src/world/town/townObservatoryInside.test.ts`, `web/src/world/town/townObservatory.test.ts`, `web/src/world/places/apartments/ApartmentsDialog.dom.test.ts` (a resident's line opens This week), the observatory in `web/src/world/town/townPlaces.browser.ts`, and the one usage read across the observatory and the CLI in `server/src/world/world-cross-view.test.ts`
- Cold startup (#1664): `web/src/world/townStartup.ts` gates shared automatic Sources, Shipyard, Apartments and optional observability (`web/src/world/town/useTownObservability.ts`) reads until the first native Town draw crosses paint; the greeting waits too. Navigation away, no hosts and renderer failure release it. Fixed ground: `web/src/world/town/townGroundImages.ts`, `web/src/world/town/townPaint.ts` (cached tile pixel copying for fixed periods, uploaded once and reused per page; native painting for layout-dependent ground), `web/src/world/town/art/README.md` (raster verification recipe). `web/src/world/TownStartup.browser.test.ts` counts pre-frame requests/RPCs/bytes with a real production entry; `web/src/world/TownGroundImages.browser.test.ts` compares every pixel; `web/src/world/townStartup.test.ts` seals cancellation and paint boundaries. Timing recipe: `scripts/town-startup.ts` and `web/src/world/testing/town-startup/`; see `openspec/changes/archive/2026-12-05-town-cold-startup/measurement.md`. `web/src/world/TownView.tsx`; `web/src/features/setup/WorldStatus.tsx`, `web/src/features/setup/TownSetupOffer.tsx`, `web/src/features/setup/mount.tsx`, `web/src/features/setup/WorldStatus.test.ts` (existing setup panel through the Town slot; shared connection status and welcome markup); `web/src/features/town-master/` (Town-slot figure, shared greeting panel and tests); `web/src/features/FeatureHosts.tsx` (Town slot, no DOM wrapper); `web/src/world/TownMasterGreetingHost.tsx` (shared greeting placement and lifecycle)
- `web/src/world/TownView.tsx`; `web/src/features/setup/WorldStatus.tsx`, `web/src/features/setup/TownSetupOffer.tsx`, `web/src/features/setup/mount.tsx`, `web/src/features/setup/WorldStatus.test.ts` (existing setup panel through the Town slot; shared connection status and welcome markup); `web/src/features/town-master/` (Town-slot figure, shared greeting panel and tests); `web/src/features/FeatureHosts.tsx` (Town slot, no DOM wrapper); `web/src/world/TownMasterGreetingHost.tsx` (shared greeting placement and lifecycle)
- `web/src/world/town/TownCanvas.tsx`; frames: `web/src/world/town/townWorldTransform.ts` (overlay, zoom readers), `web/src/world/town/townHostRect.ts`, `web/src/world/testing/frameTrace.ts`, `web/src/world/worldFrameScheduler.ts` (typing quiet); town center: its plaque `web/src/world/town/TownCenterSign.tsx`, the ring shared with the World view's town centre `web/src/world/spatial/center/CenterRing.tsx` (`centerRing.css`), its actions `spatial/center/centerActions.ts` and Buildings `spatial/center/centerBuildings.ts`; the World view's ring `web/src/world/isles/IslesCenter.tsx`
- Room placement authority and Tidy/Undo: `web/src/world/town/townRoomMovability.ts`, `web/src/world/town/townRoomPlaceActions.ts`, `web/src/world/town/townRoomPlace.ts`, `web/src/world/town/townRoomPins.ts`.
- Room drag admission/preview: `web/src/world/town/townDrag.ts`, `web/src/world/town/scene/townInteraction.ts`. Desk and agent drops, shared with the World view: `web/src/world/spatial/move/townDropRules.ts` (what a carry picks up, where it lands, the command it asks for), run by `townMoveActions.tsx` `runCarry`; the office index and desk teams they read: `web/src/world/spatial/officeIndex.ts`, `web/src/world/spatial/move/deskTeams.ts`. Wheel and trackpad, shared with the World view: `web/src/world/spatial/wheel.ts` (`useSpatialWheelRoot` on `.town-shell`, so a pinch over a room card, sign or the zoom rail moves Town's camera and never zooms the page; a pinch or a mouse notch zooms, two fingers pan; a plain wheel over a panel that scrolls stays its own), read by `TownInteraction.wheel`; tests `spatial/wheel.dom.test.ts`, `scene/townInteraction.test.ts`.
- Saved room spots: existing `room_pins` in `web/src/world/board/boardDocument.ts`; TUI order: `web/src/world/spatial/move/townMoves.ts`.
- `web/src/world/officePreferences.ts`, `web/src/browserStorage.ts`, `web/src/world/town/town.settings.tsx`; quiet work: `web/src/world/spatial/quietWork.ts`, `web/src/world/town/useTownQuiet.ts`
- Status light: `web/src/world/town/townLighting.ts` (`townLightPlan`, `townRelighter`, per-room light values); open windows reach it as `openKeys` (`TownCanvas.tsx` from World's open terminal and agent windows, `scene/townSceneDiff.ts`); `roomLights` and `seated` in `web/src/world/town/townDiagnostics.ts`; tests `townLighting.test.ts` and the TownCanvas `extended-controls` case (`TownCanvas.browser.tsx`).
- `web/src/world/town/townRendererActors.ts`; `web/src/world/town/townRenderSurface.ts` submits raster work immediately in production; `web/src/world/testing/townRenderSurface.ts` coalesces manual-clock fixture submissions on native frames, keeping the real scene, camera, diagnostics and draw acknowledgements.
- `web/src/world/town/townRendererHandle.ts` defines the renderer handle shared by native and light renderers; `townRenderer.ts` re-exports the type for existing consumers. Lost GPU context (#1815, change `town-context-recovery`): Pixi calls `preventDefault()` on `webglcontextlost` and rebuilds its GPU resources on `webglcontextrestored`, and `townFrameLifecycle.ts` then requests a state paint. `web/src/world/town/townContextRecovery.ts` (`watchTownContext`, `TOWN_CONTEXT_RECOVERY_MS`), used by `townRenderer.ts`, hides the lost canvas so the stage's ground colour shows, and calls the renderer's `onContextGone` when the context is not restored within the wait, or at once when a hidden tab with a lost context is shown (never while hidden); `TownCanvas.tsx` then builds a new canvas and renderer (`contextGeneration`), and the camera returns to its saved pose. `contextLosses`/`contextReplacements` in `townDiagnostics.ts`. Tests: `townContextRecovery.test.ts`; `TownCanvas.context.quick.browser.test.ts` with `townContextLoss.browser.ts` reads Town's drawn pixels after a restored loss, a loss never restored, a loss while hidden and a real browser eviction (more WebGL contexts than Chrome keeps).
- `web/src/world/town/TownWorldLayer.tsx`, `web/src/world/town/TownStepBubble.tsx`, `web/src/world/town/TownBoard.tsx`, `web/src/world/town/townBoardInView.ts` (the open status board stays inside the Town's visible area and safe-area insets via shared `web/src/world/visibleArea.ts`, moves right or down clear of the navigator or a revealed top bar, never moves the status chip, and scrolls inside its border when taller than the room below it, #1602); plaques: `web/src/world/town/TownRoomPlaque.tsx`, `web/src/world/town/townPlaqueCard.ts` (one open card), `web/src/world/town/townRoomPlaque.css` (card scrollbars and overview input only when content overflows), `web/src/world/town/townCardInView.ts` (a room's, overview's or table's card moves inside the Town's visible area, clear of the navigator, top bar and Zen dock via shared `web/src/world/visibleArea.ts`; follows camera, viewport and chrome reveal events, constraining oversized cards to scroll inside the available area, #1392); runtime icons: `web/src/world/spatial/TownRuntimeIcon.tsx`, `web/src/world/town/TownRoomOverviewCard.tsx` (a room's overview card, its icon a press of its own), `web/src/world/spatial/move/townMoveMenu.ts` (menu words)
- `shared/townPlan.ts` (which places stand together and in what order: the one arrangement, published by `herdr-world ls --json` as `town` and drawn by the Herdr app view), `web/src/world/town/townCivicRow.ts` (the civic row's columns in that order), `web/src/world/town/townLayout.ts` (a room's desks in rows: `spatial/roomDesks.ts`, shared with the World view's towers); civic row on every form factor (#1351): `web/src/world/town/townLots.ts`, `web/src/world/town/townUniversityLot.ts` (the University right of the center; the library and observatory stand right of it), `web/src/world/town/townLibraryLot.ts`, `web/src/world/town/townObservatoryLot.ts`; the library and observatory signs (a phone hangs the library's below the observatory's, right of the center plaque): `web/src/world/town/townCivicSigns.ts`; places: `web/src/world/town/townPlaces.ts`, `web/src/world/PlaceWindow.tsx`; places that open in place (#1589), shared once for every place and every spatial view: `web/src/world/spatial/inPlace.ts` (`townInPlacePath`, `TownInPlaceMotion` for the wall's fade and the second level's growth, `TownInPlaceState` for the open level, target and card), `web/src/world/spatial/openPlace.ts` (the open place every spatial view shares), Town's geometry in `web/src/world/town/townInPlaceBox.ts` (the place's shape — box, optional wall, undimmed `keep` area, second-level `rise`, the building `outline` the second level overlaps and keeps undimmed, art-pixel size, door — `townDimRects`, `townDimPath` (the second level's dim as one even-odd path around that outline), `townInPlaceDimsUpper`, `townInPlaceUpper`/`townInPlaceFrame`, optional `first` frame for the first level — the harbour's top on a phone — and `part` for a second level that grows from part of the place), `web/src/world/town/TownInPlaceLayer.tsx` (`useTownInPlace(place)` for a place component inside `TownWorldLayer.tsx`, `TownInPlaceController` made by `TownCanvas.tsx`, `TownInPlaceStage` in the overlay: dim, wall fade, cached inside layers painted at `TOWN_IN_PLACE_DENSITY` art pixels per Town pixel and sampled crisp only at rest; `TownInPlaceChrome` on screen, Town's root on the shared `web/src/world/spatial/InPlaceChrome.tsx` and `inPlaceChrome.css` (any view's driver, `spatial/inPlace.ts` `InPlaceDriver`): the location path with the place's slot, the place's optional `overlay` (React over the inside, in Town pixels, faded with the wall: Apartments' walk-out), or instead of the path, controls and card a place's optional `hall` (`.town-in-place-chrome[data-hall]`: one screen-sized dialog that brings its own header and Close, `stepTo(0)`, and focuses its own first field: the Library's reading hall, `web/src/world/town/TownLibraryHall.tsx`), controls in the place's tab order, one card frame — beside its object on a desktop, risen just enough to stay inside Town's area and below the location path (`townInPlaceCardLift`, refitted when it opens, changes size or the camera moves), a bottom sheet on a phone that ends above the phone's floating controls (`--world-phone-controls-band` in `web/src/world/WorldViewPicker.css`; a phone hall ends there too), so they never cover its buttons; `requestTownPlace(key, entry)` from `web/src/world/spatial/placeRequest.ts` for another view, which switches to Town first; the stage and chrome provide `TownInPlaceContext` to the controls and cards they render, so a card can step its place (the observatory's Table opens run cards)), `web/src/world/town/townInPlace.css`; panels that scroll inside the place in every view (a card's or sheet's body, and any board or list a place wraps in it; its own themed bar, `--scroll-thumb`/`--scroll-track`/`--scroll-bar`; wheel, touch and keys stay in the place): `web/src/world/spatial/InPlaceScroll.tsx` (`TownInPlaceScroll`, styled in `spatial/inPlaceChrome.css`) with its geometry `townInPlaceScrollThumb`/`townInPlaceScrollDrag` in `spatial/inPlace.ts`; the shared card body (`spatial/InPlaceChrome.tsx` `InPlaceCardBody`) scrolls in it and takes focus when a card replaces the button that opened it. On a phone the shared sheet stands above the phone's dock (`spatial/inPlaceChrome.css`; `cover` measures from its top to the stage's foot), the peek is a bottom sheet there too (`spatial/peek/usePeekPlacement.ts`, `.town-peek-sheet`; a Town phone change from the world-view branch awaiting approval: `TOWN_PHONE_PEEK_SHEET` in `TownView.tsx` set to false keeps Town's phone peek beside the agent and leaves the sheet to the World view), and the camera group carries the shell's More button (`spatial/StageMoreButton.tsx`, shared with the World view; `spatial/stageControls.css` hides the shell's floating controls while it shows, and the bin's chip while a sheet is open). The camera uses `TownCamera.settleOn(frame, artPixel, resolution)`/`settleBack()` (`townCrispZoom`; it may go above the town while a place is open; a place requested before the renderer starts settles on its first frame); while a place is open `TownCamera.place` makes the automatic crisp settle (`townRendererCloseup.ts`) use the place's art pixel and never zoom past its fit. Entry targets and cards work at either level. An open place stays open until the user closes it (#1665): zooming, panning and presses on Town around it never close it nor step it out (its levels are layers that `stays` in `web/src/layerStack.ts`, so a press outside closes only an open card); Close leaves at once and returns focus to where it was: `web/src/world/PlaceClose.tsx` with `web/src/world/placeClose.css`, the place window's close button reused by every building (in place, `PlaceWindow` and the Town board), named "Close <place>", at the open building itself (#1791, #1802): in place it stands just outside the top-right corner of the drawn building (`townInPlaceBuilding`: the building's box, and at the second level the part it grew from with its growth, with the boards kept above it (`room.top`); never the room kept right of it for cards nor a first level's or focused floor's crop, such as the University's college with its docked card), 6 px right of the wall level with the roof, else 6 px above the corner, so it covers none of the building's signs, boards or controls, and moves with it as Town pans and zooms (`TownInPlaceController.placeClose` on every drawn frame and chrome render calls `townInPlaceCloseOn`, which writes its `translate` from the camera and sets `data-on-building`; it never reads the page's layout there, which may run inside Town's frames (`forced` in `TownFrameBudget.browser.test.ts`): a ResizeObserver on the screen part, Close, path, zoom controls and `.zen-dock` measures them; `web/src/world/town/townInPlaceCloseOn.ts` loads the first time a place opens, keeping it out of Town's startup chunk); with neither spot on screen (Town zoomed in on the building) it waits on the visible edge nearest the corner, right of the wall where it can, 12 px in and above a phone's sheet and floating controls (`townPhoneControlsBand` resolves the `calc()` band as a length; 0 where the phone's controls are not shown), and steps beside the shared location path in `spatial/InPlaceChrome.tsx`, zoom controls or a desktop's views hanging from the top (`.zen-dock`), off the building where it can (`townInPlaceClose`); the camera frames an open building clear of Town's zoom controls, with room for the Close, and above a phone's floating controls (`TownInPlaceController.reserve`, measured by the same observer, passed to `TownCamera.settleOn` as `keep`): on a desktop left of the zoom controls with the Close beside it; on a phone, whose buildings need the screen's whole width for their 44 px targets (the Harbour and its walked pier, #1594), the zoom controls tuck away while a building is open but for the shell's More in the top-right corner (`townInPlace.css`), and the building is framed below it with room for the Close above it, or beside it when the building's top is not framed (a focused floor of a tower taller than the screen); an invisible `.town-in-place-building` outline in the overlay marks the same box for tests; a hall's stands over its header and the place window's in its head; 30 px, 44 px on a phone; and Escape, Back and the path step out one level at a time; opening another place replaces it. Tests: `web/src/world/town/townInPlaceClose.dom.test.ts` (every close path), `townInPlaceController.test.ts`, `townInPlace.test.ts` (where Close stands, `townInPlaceClose`), `townInPlace.browser.ts`, `townPlaces.browser.ts` (each building's Close just outside its corner, panned off its corner, on a phone also below the bottom edge under the Views button, hit-tested and pressed, at 1440 × 900 and 390 × 844, with the real `WorldViewPicker` mounted; the University at its hall, its colleges and Codex's floor zoomed in with the tower's top off screen: the Close off the building and its controls and sign, the zoom controls over none of them, every control fully shown and pressable, `universityClear`). `townPlaces.ts` `registerInPlace` makes a building, its sign and the town center ring open in place; the walk-out goes through `noteAgentStarted({ door })` and `TownArrivalLayer.tsx`. The open level, camera and cards are per-browser presentation. The open place, its level, targets and card are shared by every spatial view in this page's memory: the view on screen keeps it current, and switching away and back (or to the World view) opens the same place at the same level with the same card; Town stops sharing before its places fold on a switch (`useTownInPlaceController`'s layout effect), resumes only the places it shows with (until its first passive effect: `TownInPlaceState.settle` forgets a kept place that is not there, so it never opens on its own later), skips the resume while another view's request is pending, and a place that leaves Town while it shows closes for every view. Testing-only switch: `?townInPlaceFixture` (`=upper` opens the second level on Room B as another view would) turns the observatory into the synthetic test place `web/src/world/town/TownInPlaceFixture.tsx`; the page removes the parameter at once. Apartments opens in place through it: `web/src/world/town/TownApartmentsInPlace.tsx` (see [Apartments notes](../apartments/notes.md)). The warehouse: `web/src/world/town/TownWarehouse.tsx` (outside, sign, yard, closed state, Integrations), `web/src/world/places/warehouse/model.ts` (parcels from World's published bay, sign counts, the in-memory filter, floor, storeys per repository and Merged by day; each bay's colour, `WAREHOUSE_BAY_COLORS`, and each repository's stripe, `warehouseRepoColors`, shared with the World view's yard; the yard: `web/src/world/town/townWarehouseYard.ts`), `web/src/world/places/warehouse/fixture.ts` (`?townWarehouseFixture`, shared with the World view), `web/src/world/town/townHarbourLot.ts` (its lot); inside (town-warehouse-inside), one model for Town and the World view: `web/src/world/places/warehouse/useWarehouseInPlace.tsx` (`useWarehouseInPlace`: its levels, controls and labels at named spots, the filter, pages, open day and docked `PullRequestCard` (`detailed`, with World's bay words as its `banner`; the World view docks it at the right with a truck tile in the bay's colour, its actions, Open on GitHub and Copy merge command at its foot); each view says how much fits, `WarehouseFit`), `web/src/world/places/warehouse/WarehouseFilterBoard.tsx`, `web/src/world/places/warehouse/warehouseInPlace.css` (text over the art keeps screen size through the `.town-warehouse-in` zoom reader, `--iz`, 1 in the World view; each piece sets its own colour so signs stay light on dark); Town's placement: `web/src/world/town/TownWarehouseInside.tsx` (`useTownWarehouseInside`: spots to boxes, the painted layers), `web/src/world/town/townWarehouseRoom.ts` (storeys, swimlanes, floor pager and Merged this week geometry; close-up painters); the World view's: `web/src/world/isles/islesWarehouse.tsx`. The bay, its reason, the unknown mark and the per-repository count and project order (`openPullRequestsByRepo`: projects with open pull requests, latest updated first, #1803; the service publishes it as `pullRequestProjects` and the warehouse's storeys read that) are World's in `shared/worldSources.ts`. A control marked `pointerOnly` in `TownInPlaceLayer.tsx` stays out of the tab order; a control's optional `hit` box takes its presses (a phone's 44 px cells) with its art at `box` inside. The controller settles again whenever the framed geometry changes (lanes arriving move a walked pier), from a new description or a frame. The harbour (town-shipyard-pier, #1594) is the place with no building, one model for Town and the World view: `web/src/world/places/shipyard/useShipyardInPlace.tsx` (`useShipyardInPlace`: its levels, the walked pier, controls and labels at named spots — lane boards, "+N", hut, "Another repository…", stations, berths, notes — their cards, release arrivals and the walked pier's art facts), `web/src/world/places/shipyard/shipyardInPlace.css` (`.town-pier-in` zoom reader, `--iz`, 1 in the World view); Town's placement: `web/src/world/town/TownShipyardPier.tsx` (`useTownShipyardPier`: spots to boxes and a phone's 44 px hits, `wall: null`, the sea as `keep`, a walked pier as the second level by lane `part`, each ship painted at its berth and launching from the slipway), `web/src/world/town/townShipyardPierArt.ts` (where it stands, how far a pier grows — `TOWN_LANE_TOP` rows — and the close-up painters); the World view's: `web/src/world/isles/islesShipyard.ts`; Town's harbour (`TownShipyard.tsx`; its project lanes and colours are `web/src/world/shipyard/shipyardLanes.ts`, shared with the World view's piers) opens it from its sign, boards, hull and ships and is inert while a pier is walked. Labels (`TownInPlaceLabel`) carry text over the art without taking presses; a level-2 layer is placed relative to the grown box. Tests `townWarehouseModel.test.ts`, `TownWarehouse.dom.test.ts` (in place from the building, sign, crate and "+N"; filter, card swap, storeys and floor pager, expiry, phone sheets, signed out), the `bays:` case of `server/src/world/world-cross-view.test.ts`. The University (agent-university): `web/src/world/town/TownUniversity.tsx` (outside: sign, keyboard target, registration), `web/src/world/town/townUniversityPaint.ts` (house, clock tower, forecourt), `web/src/world/town/townUniversitySign.css`; inside: `web/src/world/town/TownUniversityInPlace.tsx` (`useTownUniversityInPlace`: the Hiring hall's name tags and paging, + New agent, Set up agents, each floor from `townUniversityTower` (a floor per harness World's published `harnesses` lists as installed, the rest in the Other harnesses band) and `townUniversityFloorState`, and its rooms, which open the harness's panel; the walk-out), `web/src/world/town/townUniversityInside.ts` (shape, hall spots, floors bottom-up, a focused floor framed with room for its docked diploma, the Lecture hall's six seats), `web/src/world/town/townUniversityInsidePaint.ts` (the hall and floor pictures: the brass lift, library shelves, laboratory racks, lecture hall benches and seated students, and each open floor's librarian, technician and professor), `web/src/world/town/townUniversityCrown.ts` (the slate roof and clock tower over the top floor), `web/src/world/town/townUniversityPalette.ts` (the University's painted materials and plan painter), `web/src/world/town/townCollegeColours.ts` (`townCollegeColours(harness)`: any harness's colour, its `harnessColour` from `shared/harnessLabels.ts`, toned to Town), `web/src/world/places/university/UniversityCards.tsx` with `universityCards.css`, shared with the World view (hire card, New agent, the harness panel with Skills and Copy to…, MCP servers and Add server…, Saved agents, and Not installed), `web/src/world/town/townUniversity.css` (`.town-university-tag` and `.town-university-college-tag` zoom readers; a college's name keeps one size on screen at every zoom: 16 px bold beside the tower, on a chosen floor's band so the camera keeps it in view, and 14 px bold on a phone's floor edge; no University text is below 11 px); the diploma: `web/src/world/ProfileDiploma.tsx` (the whole profile on one certificate: Harness, name, degree from `diplomaDegree` in `agentProfiles.ts`, Model, Effort, Permission, Host, Skills and MCP servers checklists, Tools, Charge, Starting brief, Home room, Colour, Look and sound, Registrar's seal, Save and start, Duplicate, Remove asked in place of the actions) laid out by `web/src/world/ProfileEditor.tsx` with its own draft, `web/src/world/ProfileFields.tsx` (look and chime fields), `web/src/world/town/useTownWalker.ts` (the walk-out's frames, shared with Apartments). Harnesses come from `web/src/world/colleges.ts` (World's published `harnesses`, the one harness list; copying a skill as `world.command`); the host is the open section's. Sections per host, shared by every building (towns-per-host D1, D2): World publishes them (`universitySections` and `parseTownSections` in `shared/townSections.ts`, `sections` in `world.snapshot` from `server/src/service/world-commands.ts`, kept by `web/src/world/runtimeDecode.ts`); `web/src/world/town/townSections.ts` (`useTownSection(place)`: the Hosts filter (`useHostsFilterIds` in `web/src/world/hostsFilter.ts`), the first section, `[`/`]` as `town.sectionPrevious`/`town.sectionNext`, and the last used host per building as the browser key `townSection.v1`; `townSectionTabs`), `web/src/world/town/TownSectionStrip.tsx` with `townSectionStrip.css` (the strip, its Hosts (N) list and the open section's note); `TownInPlaceState.enter(..., { host })` names the host to open. A hire defaults to the open section's host, and the hire card notes what an agent on another host can reach without the `herdr-world` CLI (`hireReachNote`).
- Bin and bus: the drive's timeline, shared with the World view, is `web/src/world/spatial/busDrive.ts` (straight-line lengths and turns of any angle, so Town's axis-aligned streets keep exactly their Manhattan results); which agent a bin entry holds is `web/src/world/bin/binAgents.ts` (`binAgentKeys`: connection, generation and pane); `web/src/world/town/TownBusLayer.tsx` (the bus, stops and riders, loaded with Town after its first frame through `TownBus` in `web/src/world/town/townBinRiders.tsx`, which keeps what Town needs first: `useTownBin`, the agents the bin takes out, and `paintTownRider`; `web/vite.config.ts` `TOWN_LAZY_PARTS` keeps what it shares with Town in Town's chunk), `web/src/world/town/townBus.ts` (`townTourRouteM`, `townBusSign`, metres per pixel; `townBinStopOf`/`townBinStopAt`, the drop stop as a building corner), `web/src/world/town/townBinDrop.ts` and `TownCanvas.tsx` (the stop a drag was dropped on, kept as the bin entry's `stop` in `shared/bin.ts`), `web/src/world/spatial/busDrive.ts` (`townBusTimeline`, `townBusLeft`), `web/src/world/bin/binDrop.ts` (every view's drop targets and their hold, `BIN_DROP_HOLD_MS`, `binDropArmed`), `web/src/world/bin/AgentBinNotice.tsx` (an agent's window while it is in the bin, shown by `web/src/world/InspectorNotices.tsx` in the shared window), `web/src/world/bin/putInBin.ts` (`putInBin`/`putAllInBin`: the confirm, the toast, `takeOutOfBin`), `web/src/world/bin/binConfirm.tsx` (who needs a confirm: the Town master and the chats open in this page, `noteOpenChats` from `useWorldInspectorWindows.ts`; `BinConfirmHost`), `web/src/world/bin/BinToastWhen.tsx` (the toast's live line), `web/src/world/bin/NeedsYouBin.tsx` (Needs you's bin rows), `web/src/world/bin/binWords.ts` (every place's wording), `server/src/service/browser-device.ts` (who put it in, `BinEntry.by`, set by `server/src/rpc/bin.ts`), `server/src/world/bin-close-core.ts` (`binCloseChange`, each close's History entry, and `binCloseActor`), `web/src/world/bin/binStore.ts` (`binBusClock`, the countdown labels; `binEntryOf`/`binEntryCloses`, one agent's entry and when it leaves; `setYet`: those riding whom the drawn bus, Town's or the World view's, has yet to take, so the tray's `WorldBin.tsx` says "Waiting for the bus" until it does); tests `townBus.test.ts`, `townBusCountdown.dom.test.ts`, `web/src/world/bin/binStore.test.ts`, `binDrop.dom.test.ts`, `AgentBinNotice.dom.test.ts`, `binDeliberate.dom.test.ts`, `server/src/service/browser-device.test.ts`
- `server/src/world/observability.ts`
- Close-up agents: three small pieces in `web/src/world/town/townCloseup.ts`, reusable for other close scenes. The painter `townCloseup(look, dir, frame, pose, blink, { size, envelope, blanket })` draws today's `TownLook` at 4 art pixels per pixel of `townCharacter` (56 × 80; sleep 80 × 56), same feet anchor, `townCloseupFrame` caches shared frames and `townPortraitOf(look, closeup)` a front portrait, `townPortraitIsCloseup(scale, ratio)` whether a portrait shown at `scale` CSS pixels per character pixel gets the close-up (2.8 device pixels per character pixel, else today's character); `townCrispZoom(art, resolution, zoom, min, max)` finds the zoom that puts whole canvas pixels under each art pixel, and `townArtSharp(pixels)` whether art at that many canvas pixels per art pixel is sampled nearest (2 or more, or a whole number; smoothed only below 2); `createTownFrameCache({ limit, keep, evict })` is the bounded cache (`get`, `tick`, `clear`). The renderer's switch, sampling and settle: `web/src/world/town/townRendererCloseup.ts` (`createTownCloseups`: `frame(camera)`, `dress(sprite, …, onScreen)`, `settle(camera, clock, ambient)`, which runs before `frame` and judges by the zoom alone, so a zoom that jumps past the switch at once still settles; the last frame that moved or held the camera asks for the frame that settles it, and `settling` holds capture readiness until then), used by `townRenderer.ts` (desks), `townRendererActors.ts` (walkers), `townRendererDrag.ts` (dragged) and, through the handle's `closeupAt(x, y, reach)` (close-ups on and the point on screen, `townOnScreen`), `TownBusLayer.tsx`/`TownArrivalLayer.tsx` (riders and passengers only while shown and on screen); `camera.held` from `scene/townInteraction.ts`; `closeup`/`closeupFrames` in `townDiagnostics.ts`. Portraits: `townPortrait`/`useTownPortraits`/`townInspectorPortrait` in `web/src/world/spatial/portrait.ts` (the published look only) for `TownPeek.tsx`, `TownReceptionEntry.tsx`, `TownReceptionMarquee.tsx`, `TownWorldLayer.tsx` and the Inspector header (`web/src/world/WorldInspectorConversation.tsx`, `portraitSmooth`), drawn by `TownPortraitImage.tsx` (`data-closeup` smooths the close-up, today's character stays pixelated); `web/src/world/ProfileSprite.tsx` follows the same rule (profile editor, Apartments resident card, Town master figure). Tests `townCloseup.test.ts`, `townRendererCloseup.test.ts`, the `closeup` (1x laptop) and `closeup-2x` (2x phone) cases of `TownFrameBudget.browser.test.ts`; the test browser's `deviceScaleFactor` (`scripts/testing/browser-session.ts`) sets the 2x screen.

**Tests:**

- `web/src/world/town/TownCanvas.cases.ts` and `web/src/world/testing/TownCanvas.ts` register the original viewports. `TownCanvas.quick.browser.test.ts` keeps recovery; `TownCanvas.bus.quick.browser.test.ts` and `TownCanvas.reception.quick.browser.test.ts` keep both bus/reception viewports. `TownCanvas.{desktop,phone,max}-{summary,peeks,activation,lighting,moves,reflow}.test.ts` seal the long journeys at independent acceptance boundaries; extended/portrait cases retain their controls/moves/reflow groups. `scripts/balance-shards.test.ts` checks exact case retention and phase selection. `web/src/world/town/TownCanvas.fold.quick.browser.test.ts`; `web/src/world/testing/townRenderSurface.test.ts` (native submission, coalescing and disposal); `web/src/world/testing/testClock.test.ts` (timer/task/frame ordering).; `web/src/world/testing/installLightTownRenderer.ts`, `lightTownRenderer.ts`, `lightTownRenderer.test.ts` and `web/src/world/town/townRendererPort.ts`: behaviour-only renderer port, real camera/actors/DOM authority, no pixels or ambient ticker; native rendering suites retain Pixi.; `web/src/world/testing/captureReadinessBrowser.ts`: capture fixtures drive scene time until readiness, retaining native paint, layout and assets; fences include camera/topology/roof settling and discard stale receipts.
- `web/src/world/town/townCivicRow.test.ts` (real layouts against the arrangement), `web/src/world/town/townLayout.test.ts`; places: `web/src/world/town/townPlaces.test.ts`, `web/src/world/town/townPlaces.browser.ts` (TownCanvas `places` cases); the University: `web/src/world/town/townUniversityLot.test.ts`, `web/src/world/town/townUniversityInside.test.ts`, `web/src/world/places/university/UniversityCards.dom.test.tsx`, sections: `shared/townSections.test.ts`, `web/src/world/town/townSections.test.ts`, `web/src/world/town/TownSectionStrip.dom.test.tsx` (1, 3 and 10 hosts on a laptop and a phone, offline, the Hosts filter, `[`/`]`), the `sections:` case of `server/src/world/world-cross-view.test.ts`, its hall order, colleges and phone sign in `townPlaces.browser.ts`; places that open in place: `web/src/world/town/townInPlace.test.ts`, `web/src/world/spatial/InPlaceScroll.dom.test.ts`, `web/src/world/town/townInPlaceController.test.ts`, `web/src/world/spatial/openPlace.test.ts`, `web/src/world/town/townInPlaceShare.dom.test.ts` (a view switch keeps the open place), the walk-out in `web/src/world/town/townArrivals.test.ts`, `web/src/world/town/townInPlace.browser.ts` (TownCanvas `in-place` cases: desktop, phone, reduced motion), the harbour in place: `web/src/world/town/TownShipyard.dom.test.ts`, `web/src/world/town/townShipyardPierArt.test.ts`, the walked pier in `web/src/world/ShipyardLighthouse.quick.browser.test.ts`, the `in-place` case of `TownFrameBudget.browser.test.ts`; town center ring: `web/src/world/town/townCenterBuildings.dom.test.ts`
- `web/src/world/spatial/quietWork.test.ts`, `web/src/world/town/townReceptionFilter.test.ts`; plaques and top-row taps: `web/src/world/town/townRoomPlates.browser.ts` (TownCanvas `plates` cases; a table at the left edge keeps its card on screen; overview summaries in short visible areas accept native wheel input through their last row and retain hover without zooming Town); card placement maths: `web/src/world/town/townCardInView.test.ts`; status board fit: `web/src/world/town/townBoardInView.test.ts` (maths) and `web/src/world/town/TownBoardFits.browser.tsx` (laptop, phone and landscape phone frames, run by `web/src/components/VisualPreview.browser.test.ts`)
- Room moves: `web/src/world/town/townRoomMovability.test.ts` (mixed core app space/TUI, both building modes, authority subsets and Undo), `web/src/world/town/townRoomTidy.test.ts`, `web/src/world/town/scene/townInteraction.test.ts`.
- Frames: `web/src/world/town/townWorldTransform.test.ts`, `web/src/world/worldFrameScheduler.test.ts`, `web/src/world/town/TownFrameBudget.browser.test.ts` (budget on the town-scale page; every case is listed in `scripts/world-browser-timings.json`, so each runs in its own process within the runner's per-file limit)

**Pitfalls:**

- Machine buildings may combine runtimes; each room keeps its qualified runtime actions.
- Room counts cover all observed agents; drawn desks are a native-order prefix.
- Overview summaries that fit pass pointer input through to Town. If a summary exceeds the visible area, it shows a scrollbar and accepts wheel/scrollbar input; hovering the summary keeps it open after leaving the room. Leaving both hides it. Revealing chrome or resizing the viewport recomputes this from the existing card geometry. A popover in Town that Escape closes joins `web/src/layerStack.ts` (`useLayer`): the selection is a layer, so a popover with its own Escape listener never hears it.
- Pins and selection do not pull hidden desks across the fold boundary.
- Moving rooms on the canvas is separate from moving native desks; see town-moves.
- CLI desk pins/moves use their feature contracts, not canvas coordinates.
- `--z`/`--iz` are not inherited: a rule reading them needs its class in `TOWN_ZOOM_READERS` (`:focus` rules: `TOWN_ZOOM_FOCUS_READERS`).
  Never read layout inside a Town frame: use `townHostRect.ts`, or measure in a task of its own as `useTownEdgeNav.ts` does.
- Quiet-agent data: `officePreferences.ts`/`town.settings.tsx` → `TownView.tsx` → `useTownQuiet.ts`; `townRendererActors.ts` stops typing.
  `TownWorldLayer.tsx`/`TownStepBubble.tsx` draw the hourglass and elapsed time; `TownBoard.tsx` draws the count under Busy.

## Usage reference

- Capture readiness stays pending during camera flights/glides, camera changes,
  topology transitions and roof motion. Ambient actors and weather do not hold
  readiness. The acknowledged draw owns the fence; a prior scene cannot certify
  a screenshot taken during a later camera move.

- **Town** is the default view (`/town`); the root URL opens it too.
  Each host is a building, each workspace a room, each tab a team table and each
  pane a seat. Rooms resize as tabs open and close; expanded rooms stay expanded
  as they shrink, until folded. Plain terminals show prompts. Additional panes beyond the drawn
  seats remain available through the table's count and chooser. Each table's
  nameplate shows the desk's World name: its sole agent's given name when
  exactly one named agent occupies the tab, otherwise the tab's name, or
  `Tab N` if unnamed. Agents go by World's one name, the name their runtime
  gives them (`firstmate`), else their harness (`claude`), the same in every
  view and `herdr-world ls` (`shared/worldNames.ts`); window titles add the
  harness after a given name (`firstmate · claude`).
  - One machine is one building: this computer's Herdr TUI and herdr-core
    rooms stand together under one sign, each room's plate showing its
    runtime as a small icon before its name (a terminal window for **Herdr
    TUI**, a diamond for **herdr-core**; hover, focus or tap it for the name;
    the overview room cards show it too) and keeping its own controls,
    and every desk, agent and action stays on its own runtime's connection.
    **Settings → This World → Group runtimes → One per runtime** gives each
    runtime its own building again (**One per machine** is the default); the
    setting changes only Town's buildings: hosts stay machines in the navigator,
    Desk, Board and the Hosts control (`shared/hostGrouping.ts`).
    Two Herdr TUI connections to the same socket (the startup default and a
    saved profile) show its rooms once, through the writable one.
  - The Town board counts the whole town, every building, in four one-word
    columns: **Busy** (working) agents, **Waiting** (items needing
    you: blocked agents and open questions, matching the reception tray and
    **Needs you**; a blocked agent with an open question contributes two
    items), **Done** (finished) and **Quiet** agents. A line under the counts
    gives every agent in the town and its buildings (and any of unknown
    status). It shows spend when a metrics provider
    is configured. Under **FUEL**, a gauge per harness with subscription-limit
    data (from each harness's own login on the host, Codex's session logs or Claude's status line, newest first) shows a short bar per window
    (`5 h`, `week`) with the percent left; under 15 % left it turns amber and
    says **low**. A reading more than 15 minutes old shows its age under the
    bars in muted text, such as "seen 20 min ago"; past 30 minutes its levels
    dim and the age reads "as of 09:24", and a dimmed reading never turns the
    compact chip **low** on its own. A window the source did not send reads,
    for example, `5 h — not reported` instead of vanishing, and a harness with
    agents in Town but no reading from any host reads `Codex — no reading yet`
    in muted text. Hover, focus or tap a gauge for each reset time, how long
    ago the numbers were seen, their source and one line on what refreshes
    them. Old numbers (over 3 h, or past a reset) read **stale** with no level;
    with several hosts the board shows a current reading before a dimmed one,
    and among those the one with the least left. The summary window's hosts and
    Board's facts show each host's reading with the same rules, and name a
    harness with agents on that host but no reading from it.
    A harness whose login on the host must sign in again reads **needs
    sign-in** with the reason ("Needs a sign-in: …"), never zero or full; a
    stale reading adds it to the gauge's details (#1087). Only a "Needs a
    sign-in" reason makes a gauge say so; Codex keeping its login in the
    system keyring reads **not available** with its reason when there is no
    reading.
    Claude gets its own gauge within about a minute of the first answer from an
    agent started from World's launcher: its status line passes Claude Code's 5 h and week windows to
    World, and the agent's status line looks as before. World shows Claude Code's
    own figure, which can trail claude.ai by about a point. Concurrent tap
    writers keep the highest comparable reading until reset, even if one pauses
    before publication. Only confirmed process death permits lock recovery;
    contention or unknown liveness skips a reading after about half a second
    and still runs the user's status command. When Claude refused
    work at its limit, the gauge reads **reached, resets …** instead of a level.
    Every row stays inside the board at its desktop, phone and Board widths: a
    longer value takes room from its bar, **reached, resets …** wraps, and a
    long caveat line under the economy figures ends in an ellipsis (hover or tap
    it for the full text).
    Chat and quests refresh usage stops after local transcript rewrites, including
    same-size writes whose file timestamps stay unchanged.
    The board stays folded into a compact status chip at the top left: one
    icon, **!N** in amber while N items need you, and the lowest fuel percent
    (or **reached**) only when a gauge is low or reached. Hover the chip with a
    mouse, or tap, click or focus and press Enter, to open the board below it as
    a popover. A click or tap keeps it open; its Close (the one every
    building shows, beside **Summary**, kept in view while the board
    scrolls), Escape, a tap outside or another tap on the chip closes it.
    Opened by hover alone, it closes shortly after the mouse leaves the chip
    and board. The board's **Summary** button
    opens the **Town summary** window: blocked agents and
    questions you can answer in place,
    unreviewed finishes and when each was last active, every host and room
    with its counts (tap a room to go there) and its subscription limits
    (each window's percent used, reset time, source and age; stale or missing
    labelled; a Claude refusal reads "limit reached"), and spend per model ("No cost
    data" without a provider). Press **Summary** again to restore its minimized
    window or bring it to the front.
  - **Since you left**: after 30 minutes or more away (no visible World tab
    with input, on any device using this World service), the Town board sign
    starts with "Since 11:40 · away 3 h ✕" and up to four lines, most
    important first: new questions and newly blocked agents ("2 new for
    you"), who asked ("1 new question from builder"), finished work still to
    review ("5 finished"), and, with the GitHub source configured, pull
    requests merged meanwhile. Each line opens **Needs you** at its first item
    (the merged line, which names no item there, opens **Needs you** itself),
    where everything that arrived while you were away has a small "new" dot
    until you click or type in it. The recap only counts what still waits, so
    answering and reviewing shrink it; **✕** clears its lines on this browser
    without touching any item, until your next return. A phone shows it as one
    line under the summary chip ("Since 11:40: 2 for you, 5 finished ›"),
    which opens **Needs you**. Calm motion shows it without animation. The
    service remembers your last sighting in memory; after a service restart,
    each browser's own last sighting decides.
  - **Focus**: hold the interruptions for a while, then get one recap. Start
    it from the town center's ring (**Focus**), the board's **FOCUS** row,
    **Menu → Focus** or the command box ("Focus 25 m"): 25 m, 45 m, 90 m or
    **Until I stop**. While focused, chimes, browser and push notifications
    and the count on the tab title and app icon hold on every device; Town,
    marks and **Needs you** keep showing everything. The status chip shows
    headphones and the time left; tap it and choose **End now** on the board. A
    timed session ends on its own, even with no World open: each open device
    plays the "for you" chime once, opens the board and shows "While you
    focused · 45 m" with the same lines as **Since you left** over the
    session (each opens **Needs you** at its first item; **✕** clears it on
    this browser). **End now** shows the recap without a chime. The service
    keeps the session across page reloads and its own restarts. Focus never
    changes what agents see. For testing, open World with `?focusTest=1` to
    add 1-minute sessions in that tab.
  - **Tab and app icon count**: in every view, while anything needs you, the
    browser tab reads `(N) Herdr World`, its icon carries a small yellow
    badge (the number up to 9, then `9+`), and an installed World shows the
    number on its dock, taskbar or home-screen icon where the system supports
    app badges. N is the **Needs you** count. It keeps updating while the tab
    is in the background and follows answers made on another device; with
    nothing waiting the title and icon are plain again. Switch off
    **Menu → Settings → Count on tab and app icon** to stop it on this browser.
  - Each building has its reception at the top, under the front door, and a
    bar in its bottom corner. Blocked agents queue at reception oldest first.
    A queued agent without a Herdr name is labelled with its room rather than
    its harness, and its tooltip adds the desk, so the board says where each
    one waits from.
    A closed reception is a small marquee over the door, so hundreds of
    agents never bury the town under boards: the building's name, how many
    need you and the first five faces waiting (amber waiting, green done),
    with `+N` for the rest. Hover it, Tab to it, or tap it or its lobby, and
    the full board opens over it with every name, the sign, Tidy rooms and
    the expenses; it closes when the pointer or focus leaves.
    Finished agents wait there until you open their terminal or mark that
    completion reviewed, then join idle agents at the bar. Movement only
    represents state.
  - Each reception's sign shows the marks it takes: **!** Needs you, **?** Asks
    you and **✓** Done, with the ones it leaves out greyed. Press the sign to
    choose them for that building, or tick **Apply to all buildings** to give
    every building the same marks; **Reset to default** (all three) resets
    that building, or every building while **Apply to all buildings** is
    ticked. An agent whose mark its reception
    leaves out stays seated at its own desk with that mark overhead; it never
    walks to reception, the bar or anywhere else. Reception then shows a tag
    such as `✓ 4 at desks · find`: **find** opens the first of them and the
    card's **Next ›** steps through the rest. The filter moves bodies, not
    facts: marks, the Town board, room plaques, Board, Desk and Needs you
    count and list every agent as before. World saves the filter, so every
    browser and device shows the same one. Zoomed in to desks, where the
    reception boards are put away, tap a building's reception lobby to bring
    its board and sign back; any other tap or zoom level puts it away again.
  - **Tidy rooms** (Rearrange) on the reception board compacts the building's
    rooms; **Undo** in its note restores their spots. Live herdr-core rooms,
    including app spaces managed in Herdr, can move because World owns their
    spots. Live TUI rooms also follow that reading order in Spaces. Drag and
    **Move before/after** use the same movement permission. Stale rooms and
    rooms whose connections cannot reorder stay in place; Tidy and Undo name
    skipped rooms and say why. Other rooms arrange clear of those spots.
    Undo checks availability again when pressed. This works with **Settings →
    This World → Group runtimes → One per machine** and **One per runtime** alike.
  - A working agent whose session has not moved for 10 minutes looks quiet:
    it stays seated with its room's working light on and its hands stop
    typing. From the room level its step bubble adds an hourglass with how
    long it has gone quiet, such as "23m", and keeps the step's running time
    beside it; zoomed further out the hourglass shows alone. Its card says
    how long, such as "No progress for 23 m (last 14:02)". The Town board adds
    a line under **Busy**, such as "2 quiet 10 m+": it opens the first quiet
    agent's card and **Next ›** steps through the rest. The time comes from
    the agent's session file, so an agent without one never looks quiet. The
    look clears as soon as the session moves again; World never nudges or
    restarts the agent. **Quiet working agents** in Settings (search "quiet")
    sets 5, 10, 20, 30 or 60 minutes, or **Off**. Calm and reduced motion keep
    the hourglass, which never animates.
  - Town shows what the crew spends. The **City expenses** billboard stands
    on the lawn above the town center, never over it: the whole World's tokens
    and estimated cost, such as "Today · 1.2M tokens · $3.40 est.", with a
    **Today** / **7 days** toggle. Each building's reception board ends with
    its **Expenses today**: the host's tokens and cost and its three
    costliest rooms. The Town board's **Economy today · UTC · harness logs**
    shows the same Today total and price-table estimate as the city board.
    Both windows share one read, and seven days includes today. Building totals
    add up to the city; unattributed usage is already included. Detail limits
    leave totals intact and are labelled. Figures come from [harness usage](../../../../docs/usage.md). The
    boards never show a missing number as zero: without a price table they
    show tokens and say "no price table" (or "some models unpriced"); a host
    whose harness logs cannot be read says "no data"; a quiet host says
    "none recorded". Each figure has at most one short caveat line, such as
    "Partial · Stale · Missing". Hover or focus the line for one short
    explanation per notice. Click or tap to keep it open. **Hosts** on City
    expenses lists one row per computer for the selected window, even when
    Town draws a building per runtime. **Updating** means World is still
    reading a host. The total includes tokens **not tied to an agent** or
    room and entries hidden from the detail list.
    `web/src/world/town/TownExpenseBoards.tsx` and `TownExpenseCaveats.tsx`
    display the host labels and totals through `townExpenses.ts`,
    `useHostGrouping` and `shared/usageComputers.ts`.
    The boards re-read usage about once a minute and when the page
    regains focus; when re-reads fail, the last figures stay for at most five
    minutes and never past UTC midnight, then the boards read "out of date".
    The billboard is as wide as its text: its figures and caveat line keep
    one line each inside its frame at real lengths ("232.0M tokens · no price
    table", every caveat at once), within the height the camera keeps for it
    (`TOWN_CITY_BOARD_HEIGHT`; `TownCityBillboard.browser.tsx`). When the
    top bar floats over Town (Zen, a view's Back), the camera keeps its
    height clear at the top (`townHostRect.ts` `clientSize().cover`, `townViewport`),
    so the billboard opens below it. On a phone the billboard stands above the town center as
    on a wide screen; each reception's expenses fold to a sign in its title
    (a phone keeps only a few rows of yard above each building for its
    reception board); tap one to open it. Zoomed in to desks, the boards are put away with
    reception. At every zoom the reception boards keep clear of the town
    center, the post office, the warehouse, the observatory, the billboard and each other: a
    board that would cover one slides aside the least it can while staying
    over its building, else it hangs lower, below the center or the board in its way.
    The `?scene=town-scale` preview replaces every economy reader with labelled
    test data for its synthetic buildings, including the Town board and Spend lens.
  - Town's **post office** stands on the first street left of the town
    center, on a phone as on a wide screen: Town's place for what is
    addressed to you, messages and never cargo (pull requests are crates in
    the warehouse; releases are ships). Its red sign on the roof counts,
    without hovering, what **Needs you** lists, by kind with the shared
    marks: "? 2 questions", "! 1 blocked", "✓ 3 to review", and "✉ 1 to
    check" for saved answers waiting in the Outbox; with none it reads
    "Nothing for you", and its rim turns gold while a question or a blocked
    agent waits. Click it, or focus it and press Enter, to open the same
    **Needs you** tab as the top bar's counter, where you answer, withdraw
    and reach the Outbox as usual; it is not a second inbox. It counts the
    hosts the Hosts filter shows, as Needs you does. On a phone the same
    sign stands centred over the roof with its counts one to a line, so it
    stays over the house and in view at home zoom; tap it for Needs you. Each open
    question for you (from `herdr-world ask`) is a letter in its yard,
    oldest first; a letter from a caller World could not verify has a grey
    seal. Hover or focus a letter for "Letter from orbit: …"; click or tap
    it for a card with the question, its answer choices, its age and
    **Answer in Needs you**, which opens Needs you at that question.
    Answers on their way to an agent ride the mail trolley by the door, red
    when one needs checking (delivery uncertain or refused); click it to
    open the Outbox. More letters than the yard holds make a "+N" bundle
    that lists the rest. For trying it without real questions, open World
    with `?townPostFixture` (four synthetic letters, one unverified, and
    three answers on the trolley; the sign counts them), `?townPostFixture=many`
    (a bundle) or `?townPostFixture=empty` (no mail); the page drops the
    parameter at once, only the post office uses it, and a test letter's
    card has nothing to answer.
  - Town's **warehouse** stands on the shore at the first street's end, by
    the harbour, its yard on the pavement: the open pull requests World
    lists (yours, those waiting on your review or assigned to you, and
    everyone else's in the repositories those are in) as crates in its yard,
    ready to merge first. Its sign counts them without hovering, such as "2
    ready · 1 failing · 3 waiting", adding unknown and draft when there are
    some. A crate's straps and stencil show World's bay for it (published by
    the service on the work item, so every view reads one answer): green
    ready to merge, red CI failing on its head, amber waiting (for CI, a
    review, a fix or GitHub), grey for unknown and loose planks on a pallet
    for a draft. Stale or partial detail is unknown, never ready: when a
    Ready pull request's detail read expires, World moves it to Waiting,
    "details out of date", in the yard, the sign and the loading floor at
    once. Hover or focus a crate for "#123 title", its repository and its
    state in words. A merged crate is carried off toward the quay for the
    next release (with calm or reduced motion it just goes); a closed one
    fades. More than the yard holds make a "+N" pile.
  - **Inside the warehouse.** Its building, its sign, a yard crate or "+N"
    opens the warehouse in place (as every place that opens in place does;
    a level puts focus on its first control, except one a link opened
    before any press, click or key, so no control wears the keyboard's ring
    with its card closed: `InPlaceChrome.tsx`, `anyInputYet` in
    `web/src/layerStack.ts`):
    the front wall fades onto the **loading floor**, grouped by project:
    the six bays by what to do head it once along the top (**Ready**,
    **Your review**, **Failing**, **Waiting**, **Changes**, **Draft**, each
    with the floor's count), and under them a storey per repository with
    open pull requests (its
    sign plank names it with its count) with its crates on the racks under
    each head, so a storey reads across; the wall behind is plain, the
    storey signs' brown, on both levels. The storeys come in World's order,
    which the sources service publishes as `pullRequestProjects`
    (`openPullRequestsByRepo` in `shared/worldSources.ts`, called by
    `current()` in `server/src/sources/service.ts`, decoded as sent by
    `parseWorldSources`; the Warehouse never sorts projects, #1803): the
    project whose latest open pull request was updated most recently first;
    a project with no open pull request has no storey, so no empty shelf
    stands ahead of a filled one. Inside a lane the newest pull request
    comes first (**Sort**: Recently updated); **Sort** orders the crates,
    never the storeys. Each
    crate carries a paper label ("#123 title" over "author · age") and its
    state's strap; **+N more** and **Back to first** page a lane. A desktop
    shows three storeys at once and **Floors 1–3 of 5 ›** at the foot turns
    to the next; a phone shows one storey, its non-empty lanes stacked
    under their own heads, with
    **Floor 1 of 3 ›**. From the sign, the building or "+N", the first
    floor page is on show and the first storey's (the newest project's)
    most urgent pull request is already open in the docked card, today's
    pull request card with every action, confirm and refusal (**Merge…** and
    the rest), opened with its **Details** shown; it stays open going up to
    **Merged this week**; a yard crate opens with its own pull request
    docked instead, on its storey's page. Press a crate to swap the card; each pull request gets
    its own card, so an open confirm never carries to another. The
    **filter board** above the building has
    **Repository**, **Your role**, **State**, **Checks**, **Author** (You
    or a login), **Search** and **Sort**; the lanes show only the matches,
    a head's and a storey's counts read "1 of 2", a storey with no match
    folds away and the matching ones keep World's order, the board says "Showing n of m" and offers
    **Clear**; the docked pull request stays while it still matches. The
    filter lives in this browser tab only, for this visit:
    no setting, no storage and nothing another view reads. **Merged this
    week: N ↑** (**Merged today: N ↑** for a one-day window) grows the
    second level: **Merged this week** (the GitHub
    source's merged window, one board per day over a shelf of its crates,
    the open day's pull requests on a card; past seven days, the last slot
    pages to **+N older** and back to **Newest**); the filter does not
    apply there. **Loading floor ↓**, the path, Back and
    Escape step out one level at a time (the card first). No agents stand
    in the warehouse. On a phone the board is behind a **Filter** button at the
    floor's foot (under Up and **Floor 1 of n ›**) and opens as a sheet, and the docked card is a bottom sheet that covers the
    building's foot rather than shrinking it (the shape's `sheetOver`; the
    camera's `settleOn` `cover`), so the building keeps the zoom its phone
    text is sized for, its top in view (#1918). Tab walks the
    crates storey by storey, the paging buttons, the floor pager, Up and the
    card. The signs and head boards are light on dark and dark on cream,
    sized to read at the zoom the warehouse opens at.
  - The **harbour** (the Shipyard) opens in place too, from its sign: every
    pier's full board with **Walk the pier**, the harbour master's **Read
    GitHub again** and **Another repository…**, under one line saying what
    each pier shows. A board, the hull or a ship
    walks that project's pier: it grows up over Town's own sea with **Main's
    checks** (each run's state, failing first in red), the lighthouse,
    signal mast, slipway, crates, ships and Worlds board, each with its card
    in the Shipyard's words; the crates count your open pull requests in
    that repository and open the warehouse. Escape folds the pier, then
    leaves. Town no longer opens **Work → Releases**; Board keeps it. Details
    in the [world-shipyard notes](../../world-shipyard/notes.md).
  - With the GitHub source off, signed out or not yet answered, the warehouse
    is closed and says to connect GitHub in **Integrations** (its sign and
    building open them in Town's place window; `?townWarehouseFixture=off`
    shows this), with no crates and no counts, and it does not open; when a
    refresh fails it keeps the last list, every pull request waiting with
    "GitHub out of date". On a phone it stands on the harbour's shore too,
    with the same sign; pan right to reach it, or open it from the town
    center's **Buildings** ring. Searching Town for "warehouse" (or "pull
    requests") lists the **Warehouse** and choosing it takes the map there,
    on a phone or a wide screen. Board's **Work** lens keeps its lanes. For
    trying it without real pull requests, open World with
    `?townWarehouseFixture` (synthetic pull requests in every bay from two
    repositories and two authors, merged ones over the week; ten seconds
    later the first ready one merges and thirty seconds later another
    Ready one's detail expires into Waiting), `?townWarehouseFixture=many` (a
    pile) or `?townWarehouseFixture=off` (signed out); the page drops the
    parameter at once and only the warehouse uses it. The fixture stands in
    for the service with World's own bay rule (`withPullRequestBays`).
  - The **University** stands on the first street right of the town center,
    between it and the library: a hall with a clock tower and a forecourt
    whose gate opens onto the street. Its building or sign (Tab to the sign,
    then Enter; on a phone at least 44 px tall at home zoom) opens it in
    place, on one host's section: the host the opener named, else the one
    last used in this browser, else this computer. With more than one host
    a strip under the location path has a tab per host, in World's host
    order, with its colour, name, ready count and a badge for colleges that
    need a sign-in; past six tabs (three on a phone) the rest are in
    **Hosts (N) ▾** (a bottom sheet on a phone). An offline or unavailable
    host's tab is grey with its tag, and opening it says why, as of when its
    facts were read, and what fixes it; it allows no hire or teaching.
    **[** and **]** step between hosts (Town actions in Keyboard
    shortcuts). The Hosts filter hides a host's tab; if it hides the open
    one, the first shown opens. Hiring there starts the agent on that host;
    on another host the hire card says what the agent can reach without
    the `herdr-world` CLI there. Testing only: `?townHosts=10` (2 to 20)
    adds stand-in hosts after World's, one offline and one unavailable, in
    this page only and allowing nothing (a live Observatory stand-in says
    its Codex limits were not read)
    (`web/src/world/town/townSectionsTrial.ts`); the page removes it at once.
    The Library, Observatory and Apartments open on a host's section the
    same way, with the same strip, keys and filter: the Library's hall
    reads that host's memory (the strip replaces its host picker), the
    Observatory's boards and budget card show only that host's limits (a
    host whose limits World could not read stays live, and its note says
    which harness and why: "Codex limits not read: …"), and
    the Apartments show that host's residents and blocks. With one host
    none of them shows a strip; a one-host Observatory whose section has a
    note shows the host's name and that note in the strip's place. A link `/town/<place>?host=<host id>`
    (`library`, `observatory`, `apartments`, `university`; the id
    percent-encoded) opens that section; the address then reads `/town`.
    - The **Hiring hall** shows every saved agent profile at Town's size
      under a cream name card in its college's colour: its name,
      `harness · model` and **Hire**. Tab moves through the tags,
      **+ New agent**, **Set up agents**, then the floors upward. Arrows
      page through more agents than fit. The empty hall says "No saved
      agents yet"; at 64 profiles every + New agent stays in place and
      says "64 of 64 saved agents. Remove one from its diploma to add
      another". + New agent asks which harness the agent uses (World's
      published list: installed ones with their status, the rest under a
      collapsed **Not installed (n)**), then opens its diploma (the profile
      editor).
    - In Town every entry to a profile (**Diploma**, **Edit agent**, an
      agent's profile link, Edit profiles) opens its diploma in place: the
      University steps to that harness's floor and shows the editor as its
      card. Outside Town the same entries open the editor window.
    - **Hire** opens the hire card: a first assignment, a room on that
      host, **Hire and start** (`world.launch`, as every view starts
      agents; the room is the one chosen just above) and **Edit agent**.
      A start World already knows it would refuse (the harness signed out
      or not installed, a server that needs sign-in or approval, an item
      its harness cannot attach) reads **Can't hire** with why, **Log in**
      when signed out, **Open <harness>** and **Edit agent**. A skill or
      server not in the host's own folders is only a note: the start also
      looks in the room's repository. A refused start shows its reason with
      **Log in**, **Open <harness>** and **Edit agent**, and nobody leaves.
      A confirmed hire puts on a cap and walks out at the size it stood in
      the hall, through the gate tossing it, and arrives at its room as any
      new agent does; with reduced motion it starts at once. A hire from a
      harness's floor rides the lift down first.
    - **Set up agents** (phone: **Set up**), the hall's filled primary
      button, grows a floor per harness installed on the host, bottom up in
      the order World publishes them: World's one harness list
      (`harnesses` in `world.snapshot`, see the
      [World model notes](../../world-model/notes.md), Harnesses), so a
      harness only its runtime reports gets a floor too. A floor is locked
      when its harness is signed out (**Log in**) and dimmed with World's
      reason when the host's read is stale (no actions). An installed
      harness without a sign-in check is open ("Installed · sign-in not
      checked"). A harness World lists as not installed, or not checked yet,
      has no floor: one **Other harnesses** band below the floors opens a
      list with each one's name and how to install it (a command to copy,
      its install page, or its documentation, from the registry's
      `install`); World never runs an installer, and with none missing the
      band is absent. The breadcrumb names the floors **Set up agents**.
      Each floor's tag stands left of the tower: the harness's name and its
      skills, MCP servers and saved agents counted. Choosing a floor frames
      it: plates name its rooms **Skills · n**, **MCP servers · n** and
      **Saved agents · n**; the harness's saved agents sit on the six
      seats, back bench first, each with its name tag; **+ New agent** is
      always there, in one place: the lectern beside the benches, the same
      on every floor, wide and on a phone; seats hold saved agents only,
      and once all six are taken the plate reads "6 of N seated" and the
      panel lists every one. **+ New agent** is a filled brass button like
      **Set up agents**: at least 32 px tall on screen at every zoom (44 px
      on a phone), as is the panel's **+ New agent with <harness>**
      (`townUniversityInside.test.ts` checks both).
    - The floor's sign and each of its rooms open that harness's one
      **panel** (`UniversityHarness` in `places/university/UniversityCards.tsx`),
      scrolled to the part the room holds: its status ("Installed · signed
      in", "Installed · signed out" with **Log in**), then
      - **Skills**: each skill on this host with where it comes from (This
        project's skills folder, Your skills folder, Shared skills folder,
        From a plugin, Built in) and which saved agents use it, and one
        **Copy to…** per skill: a menu of the other harnesses installed on
        the host, by name. A press on one World would copy it to copies it
        (`copySkillThroughWorld`, `skill.teach`; D12) with a toast naming
        where it went; the others are disabled with a one-line reason (it
        already has one by that name, reads the same shared folder, or
        World knows no skill folder for it). Harnesses not installed sit
        behind a collapsed **Not installed (n)**. A project's skill stays
        with its project and has no Copy to….
      - **MCP servers**: each server with where it is defined (Your
        settings, This project, From a plugin, A connector), its transport
        and state, and who uses it; **Add server…** shows the harness's own
        command to run on the host (`claude mcp add`, `codex mcp add`,
        `gemini mcp add`) with **Copy** and its MCP documentation, or why
        World has none for that harness, and says plainly when World knows
        no link to its documentation. World never adds or edits a server.
      - **Models**: the models, efforts and permission modes World maps
        when it starts that harness (`harnessEntry(...).launch` in
        `shared/harnessRegistry.ts`), or that it uses its own.
      - **Saved agents**: each with **Edit** and **Hire**, and **+ New
        agent with <harness>**.
      A harness that cannot take skills or servers per launch says so with
      the reason. Which skills and servers a saved agent gets is chosen in
      its editor, never with bare name buttons.
    - The saved agent's editor (its diploma) docks beside the floor: every
      setting of the profile (Harness, name, Model, Effort, Permission,
      Host, Skills, MCP servers, tools, charge, starting brief, home room,
      colour, look and sound) on one certificate whose degree follows its
      model or effort (Bachelor, Master, Doctor). **Harness** lists the
      host's installed harnesses first and the rest under "Not installed on
      this host". **Skills** and **MCP servers** are checklists, each item
      labelled with where it comes from; only the ticked ones attach at
      launch, through the harness's own per-launch options; a server that
      needs sign-in or approval, or that the harness cannot re-declare,
      cannot be ticked. Its actions (**Save and start**, **Duplicate**,
      **Remove**) stay at the bottom of the card in view; **Remove**
      replaces them in place with "Remove <name>?", **Keep** focused, and
      **Remove**. Escape or Back steps from a card to the floor, from the
      floors to the hall, then out.
  - Town's **observatory** stands on the first street right of the library,
    which stands right of the University, right of the town center (a wide
    town grows rightwards to keep their lots; nothing else moves: the plaza
    and Apartments stand where they stood before the University). Its
    sign shows, for Claude and Codex, the **5 h** and **week** subscription
    windows used and when each resets, such as "40% · Wed 14:00", or
    "limit · 12:40" when the harness refused work; a window with under 15%
    left is orange. A badge beside each name counts its agents at work, and a
    tower window lights per agent at work (warm for Claude, cool for Codex,
    pale for any other harness; "+N" past eight): Town's working agents, or
    the runs that answered in the last ten minutes where those are more. A
    harness with no reading, including one at work whose budget World cannot
    read (such as Cursor), says "no reading", never 0%; an old reading is dimmed "out of date".
    A phone stands it, and the library, in the same row right of the town
    center (the phone's town grows rightwards for them; pan right from the
    first view). The building, its sign and **Buildings → Observatory**
    in the town center open it **in place** (the shared in-place frame:
    Close at the top right leaves it, Escape or the path steps out one
    level; zooming or panning never closes it):
    - **Limits** (first level): a board per harness with a limits reading
      on the hall wall, a row per window: its name, a large "72% used", a
      straight bar filled to the share used with a white line where even
      use up to the reset would be now, "Resets 01:30 (in 2 h 30 m)" and
      one verdict: "Too fast: runs out about 23:58" (red), "On pace: about
      32% by the reset" (green), "Limit reached", "Too soon to tell" or
      "Out of date" (grey, the board dimmed). Colour is pace only; the
      harness colour is the name plate's dot. A reading of one window says
      "5-hour limit not reported". A harness appears with agents at work, a
      limits reading or runs this week; the boards take 3 places on a wide
      Town and 2 on a phone, most urgent first, and when a harness in use
      has no limits reading the last place is **Other harnesses**: limit
      harnesses without a board (verdict and two small bars), then "170 M
      tokens this week · no limits reader", then "12 h at work · tokens not
      read"; every row, the ones past the board's height scrolling inside
      it, then "9 not used this week ›". No gauge,
      bar or 0% without a limits reading. Agents at work stand on the floor
      in front of their board, up to 4 (3 on a phone) then "+N more"; an
      agent opens its current run, "N at work ›" lists them, and a board
      opens its **budget card** (each host's reading and the agents at
      work). The caption under the building says how to read the bars. The
      **plaque** right of the tower ("This week's usage › 3.1 B tokens · 412
      runs · busiest: #101"; with more harnesses than This week colours,
      "N harnesses used"; "This week ›" on a phone) or the tower opens the
      second level.
    - **This week** (second level, one board over the building): the
      range, harness count and tokens, **Table of every run** and **‹ Back
      to limits**; a bar split by harness with a **Tokens / Time at work**
      switch (per-browser), the top 4 harnesses in their colour and a
      hatched **Other (N)**, the same on every bar of the level, with a
      legend; "Tokens not read for …"; seven stacked day bars, linear from
      0, today outlined; **What used the most** by Work, Agent, Project or
      Room, every row ranked, scrolling in its part of the board (on a
      phone the whole board scrolls); a footer of how
      far back the logs were read. A day bar or row opens its runs as a
      list card, each run its run card (item, role, agent, harness, tokens,
      calls, context fill, cost reported, estimated or unknown, flags in
      words). Table of every run lists every run, each a button that opens
      its run card by keyboard (Tab, Enter; the run card takes the focus).
    An agent's usage line in its peek opens This week by Agent with its run
    card open; a resident's line in Apartments, from Town or Board, shows
    Town and opens it with that agent's card. Every fact (pace, item, fixer
    round, flags, per-day tokens and time per harness, shares, unused
    harnesses) comes from the one usage read, derived on the service in
    `shared/usageDerived.ts` and `shared/usageRunGroups.ts`; the CLI `usage`
    read prints the same words.
    Every number comes from [usage analytics](../../../../docs/usage-analytics.md):
    each API response counts once, roles are read from a run's first prompt
    (unknown when it names none), and what the logs do not show says
    "unknown" instead of an estimate. A run's pull request comes from a work
    link its own agent session confirmed, never from its branch alone; a
    branch a pull request has but no confirmed link reads "(pull request
    unknown)". The read refreshes at most every 30
    seconds; after five minutes of failed re-reads the sign says "Usage
    unavailable". For trying rare states, open World with `?usageFixture`
    (two harnesses at work), `?usageFixture=reached` (Claude's 5-hour limit
    reached), `?usageFixture=stale` (an out-of-date reading),
    `?usageFixture=many` (ten harnesses used, filling Other harnesses) or
    `?usageFixture=empty` (nothing observed) or `?usageFixture=signin`
    (Claude's login needs a sign-in: its Other row and card say so; Codex
    from its account read); the page drops the
    parameter at once, and only the observatory and agent cards use
    synthetic runs until the next page load. The runs still going take
    the panes of the page's agents (a matching harness first), so a
    peek's usage line opens its run's card.
  - Town's **places** open from their buildings as well as their signs:
    click or tap the post office, library, observatory or
    warehouse house anywhere, and it opens what its sign opens (the
    observatory opens in place, not in a window) (the
    warehouse's building opens Integrations, in the same window, while GitHub
    is off, and nothing
    while it is still being read). Hovering a building lights its sign; the
    signs stay the keyboard targets. A phone stands every one of these
    buildings, so each opens the same way there. Apartments' building and
    sign open it in place instead (its lobby and a block per harness; see
    [Apartments](../apartments/notes.md#apartments-finished-agents)). The town
    center keeps its ring, and the Town summary its own managed window.
    The **library** opens in place rather than in a window: Town dims and
    its reading hall opens over it with its own header and Close, staying
    open while Town zooms and pans (world-memory notes, The Library).
  - Every place opens in **one window frame**: a centred window of one size
    over dimmed Town, with the place's title and the same close button at
    the top. Escape, Back, the close button or a press outside closes it,
    topmost first; long content scrolls inside it. On a phone it is a sheet
    from the bottom edge that leaves a strip of Town visible above it. The
    post office opens **Needs you** in this frame; closing it leaves the Needs
    you tab as it was, an answer typed but not sent included (the top bar's
    counter and other openers still show the tab).
  - When reception's queue is full, the rest crowd the lobby beside it in the
    same order, grumbling with a `#@!` bubble; after about 90 seconds a
    grumbler naps on the lobby floor with a `z`. A freed queue spot goes to
    the front of the crowd, and the others move up. Under calm motion the
    crowd stands still, still grumbling or napping. The crowd takes turns:
    one `#@!` bubble per lobby at a time, passing every couple of seconds
    (under calm motion one grumbler keeps it). Zoomed out to the room cards,
    bubbles that would stack thin to one per small patch of screen, the most
    urgent there (blocked, then a question, out of fuel, finished, then the
    crowd); zoom in to see each one. An agent whose state is
    unknown sits at its desk scratching its head under a purple `??` instead
    of dozing.
  - An agent that stopped because its harness hit a subscription or usage
    limit is **out of fuel**: it stays slumped at its own desk, head sunk and
    arms hanging, under an empty red fuel can and a small clock with the
    reset time beside it. Zoomed in, that mark stands in front of the room's
    plate and the seat name tags, so neither hides it. It never
    walks to reception, the bar or the call rail, since there is nothing to
    answer. World reads the stop from the harness's own records, never the
    terminal: Codex's rate-limit snapshot (`rate_limit_reached_type`) or its
    usage-limit error in the session log, and Claude Code's usage-limit
    refusal in its transcript. Its table's card says, for example,
    `Usage limit reached · resets 15:00 (Codex)`, or `Usage limit reached
    (Claude)` when the record has no reset time. Room plaques
    (`1 of 4 agents active: 1 working, 0 waiting on you, 3 out of fuel`), the
    Town board and the Summary's hosts and rooms count out-of-fuel agents on
    their own; they are not active. The state clears by itself once the
    reset time passes or the agent works again.
  - Every building has roads on at least three sides: a street above and below
    each row and a side road to its right. A matching road runs down the left
    of each row's first building, so the town is bounded by roads on both
    sides; its crossings have bus stops like every other.
  - A host entering the town (added in **Manage connections** or ticked in
    **Hosts**) arrives: its neighbours, the roads and the camera make room,
    then its building rises out of its lot in a puff of dust, springs a
    little past its height and settles, its reception and plaques appearing
    as it stands. A host leaving (removed or unticked) stretches up, sinks
    into its lot in dust, and the town closes the gap. Each building rises
    or sinks in under a second, and can be used at once. Several hosts at
    once rise or sink one after another, a moment apart. A building that is
    changed, moved or removed while it rises carries on from its height. A
    host that only disconnects keeps its building, and opening or reloading
    Town shows the buildings already there with no arrival. Reduced motion swaps buildings at once, with no
    movement; calm motion raises no dust.
  - The land around the town is generated: woods with pines, meadows, hedged
    flower gardens and orchards, ponds with reeds, winding footpaths, and each
    street running on beyond the town as a country lane. It fills the whole
    view at every zoom and pan: past the town's own land the woods, meadows,
    gardens and ponds carry on as far as the window shows, with no plain border.
    It is the same on every reload and in every browser, and
    when the town grows only the land next to the change is regenerated. It
    keeps clear of buildings, roads, the town center and its paved apron, bus
    stops and the verge above the first street.
  - The **town center** stands at the top of the town, just across the first
    street from the buildings and centred over their first row: a domed hall
    with a clock, a columned portico, banners and wings, whose front steps
    open straight onto the street's pavement. Buildings stand side by side
    below it with only the normal streets between them. Wide windows open
    Town framed on the billboard above the center and the reception boards
    down to the buildings' street, centred, every board whole, with the park
    below off-screen. Phones open Town with
    it at the top and the first building under it; on a short screen the view keeps
    the building's lounge and shows the center from its plaque down. Tapping it, or its **Town center** plaque (Tab to it, then Enter),
    opens a ring of actions around its doors: **New agent** (World's launcher,
    preselecting the open room when it can start one there), **Town master**
    (the synced role holder from **Settings → Town master**, opened on Chat;
    a holder not in Town says so; with nobody assigned it opens **Sounds**),
    **Buildings**, **Focus** ("On" while one runs), **Summary**, **Lenses**
    and **New room** (disabled with the reason when no room can
    be created). First-ring entries show no counts; those stay on the
    buildings' signs. With no room open, New room asks for the **Destination
    host**, herdr-core hosts included (`· herdr-core`); an empty core room name
    becomes "Room". **Buildings** opens a second ring around itself with every place
    that opens now (Apartments, Library, Post office for Needs you,
    Observatory, Warehouse, University); choosing one
    opens what its building opens (`spatial/center/centerBuildings.ts`, from the
    `townPlaces.ts` registry). Every ring opens around the entry that opened
    it, moved only to fit the screen, so Buildings' place becomes the centre:
    **←** Back with its name above it. Every label sits outside its ring,
    beyond its icon, at every depth (`townCenterLabel`); a phone too narrow
    for side labels round a circle gets an upright oval, entries evenly
    spaced along it (`townCenterSpot`). Back, Escape or **Back** on a phone step back one
    ring, focused on the entry that opened it. Arrow
    keys, Home and End move around either ring; Escape, a press outside, the
    centre **✕** or **Back** on a phone closes the first ring.
  - **Lenses** colour the whole map by one fact, as strategy games' map
    overlays do, so you see at a glance where it is high or low. Turn one on
    from the town center's **Lenses** or with `L` (`Shift+L` steps back); the
    Town board sign (on a phone, the summary chip) becomes the lens's legend:
    its name (press it to choose a lens), **‹ ›** to step, **✕** to leave, the
    scale, and the reading of the place under the pointer, keyboard focus or
    last tap. Town dims; at home and building zoom each room's floor takes its
    room's colour, with the room's name and short reading at building zoom;
    at room and desk zoom each desk and seated agent carries its own.
    **Idle time** runs from under 5 minutes (warm) to 8 hours and more (cold)
    since each agent last worked; a room shows its coldest quarter.
    **Spend** is today's estimated cost per room and desk (by tokens when
    some usage is unpriced), from the same usage as the expenses boards; a
    host or place without a reading is hatched **No data**, never zero.
    **Pull requests** colours desks with a linked pull request as failing,
    ready, waiting, draft or merged, from the same links as the desk badge;
    a room shows its most urgent. **Quests** shows each agent's quest
    progress; **Harness** shows Claude Code, Codex, Pi, other agents and plain
    shells, and a room or desk with several harnesses is striped by each
    one's share. Desks and agents with nothing to show stay plain. Screen readers
    hear each place's reading in its name. A lens changes only how Town is
    drawn: taps open what they always do, nothing moves, Escape or **✕**
    returns Town exactly as it was. A fresh page starts in **Attention**
    (Town as usual); a lens chosen in Settings also applies before Town opens.
    A search with a lens on outlines its matches over the lens's colours, and
    ending it returns to the lens. The browser remembers
    the last lens for `L` and **Lenses**. With `?scene=town-scale` every lens
    has synthetic data.
    Board offers the same lenses over its cards (see Board below).
  - Each agent has one window: World's Inspector, with one top selector
    (**Chat**, **Terminal**, **Files**, **Changes**, then secondary controls such as **Commits**).
    On phones, a header dropdown shows Chat, Terminal, Files and Changes;
    attention choices move into the window's ellipsis menu.
    Tapping an agent or its table, activating it (double-click,
    **Shift+Enter**), **Chat about this** in Needs you and **Next** open that window on
    **Chat**: the conversation's latest 200 entries, which scroll inside the
    window, with **Jump to latest** when you have scrolled back (counting new
    agent messages until you reach the bottom) and the
    composer always at the bottom. In a window 900px or wider (expanded or
    Zen), the conversation fills the window up to 1440px as rows: who, the
    text (prose wraps at about 110 characters; tables, code and tool steps use
    the whole row) and the time at the right edge, once per run of messages.
    A message typed into the terminal as `name: …` by another live agent in
    the same Herdr session shows as that agent's, marked **relayed**. Narrower
    windows and phones keep bubbles. Explicitly opening or returning to Chat
    focuses its message input when available; Desk previews keep focus in the
    queue. Reopening or redocking the window keeps the
    conversation. A new agent without a session shows **No messages yet**;
    missing or unreadable reported transcripts still show their error. A window
    opens on Chat's placeholders while it reads the conversation, then on Chat,
    or on Terminal whenever Chat cannot show its conversation, including
    when a reported record cannot be read. It switches once Chat is available,
    unless you choose a view by hand. While it waits on Terminal, one plain line
    under its header says so; choosing **Terminal** in the header keeps it there. Unavailable messages appear when you
    pick Chat yourself. Chat describes startup
    or a question plainly and offers Open Terminal; integration guidance waits
    while the agent is starting or waiting for you in Terminal. In Town it
    docks on the right by default (**Settings → Inspector opens**), 520px wide
    (at most half the screen) so Town stays in view and lines stay readable.
    Drag its inner edge to resize it; Town remembers the width. It can be
    undocked, and keeps the dock it was left with. On a phone, the Chat view
    shows only its own composer, without the terminal key bar.
  - In Town, Board and Desk, local source links in Chat open the same
    Inspector's **Files** at the referenced line. Relative links use the selected
    agent worktree; unavailable
    or outside-worktree links offer **Choose a worktree**. Web links stay web links.
    Bare filenames use known source/doc formats with a code, line-number or
    standard-document hint; commands and lists keep individual source links.
    Ordinary dotted prose and unrelated code identifiers stay text.
    Spaces keeps ordinary Markdown navigation without an agent-worktree chooser.
  - An agent's known PR announcement or current work claim can show a compact
    pull request card in Chat. **Details** has CI, reviews and your actions;
    **Ask the author to fix** sends `↳ #N` to the author in this conversation.
    The current quest appears as a collapsed title/progress row in the scrolling
    conversation; expand it for objectives.
    Chat's Now status uses a small circle with a status tooltip and screen-reader
    text: blue working ring, yellow needs-you mark, green done tick, grey idle dot.
    An agent out of fuel has a red dot, and the Now bar reads the same words
    as Town's table card, such as `Usage limit reached · resets 15:00 (Codex)`,
    until the limit resets or the agent works again.
  - Chat reuses Terminal's full **Compose** editor, attachments and harness
    command palette, with a separate conversation draft. Enter adds a line;
    Ctrl+Enter, Cmd+Enter or the paper-plane button sends. Type `/` or use
    **⋮ → Browse commands** for suggestions; the paperclip attaches files.
    Every slash command is allowed and stays **sent,
    not checked** until transcript evidence. Native working-state admission
    shows queued message bubbles with the recipient and time; blocked sends
    preserve the draft and the refusal reason.
  - Claude's questions show from its own record: every question, header,
    option and description, and whether several can be picked. Answer buttons
    appear only when the terminal shows that same question; otherwise the card
    keeps the whole question with **Answer in the Terminal** and the reason.
    An unrecognised prompt is shown as the terminal draws it. Before Claude
    has a session, its folder-trust question shows **No, exit** and **Yes, I
    trust this folder**. With pre-approved grants the decline choice can be
    **No, continue without these permissions**, which continues without those
    grants instead of exiting. Chat and Needs you show the folder, full safety
    text and warnings above the choices. A click is checked against that
    question and Claude process, then moves Claude's selection and presses Enter.
  - Harness command menus, such as Claude Code's and Codex's `/model` and
    `/permissions`, appear as a menu card: numbered options, the cursor, the
    footer's keys as buttons and any text field. Each key is checked against
    that menu and session first; follow-up steps replace the card. **⋮** also
    offers the Terminal's key controls (arrows, Esc, Tab, Enter, Ctrl keys),
    sent to the session Chat shows; paging stays in the Terminal.
    When a qualified row read shows that the terminal is too short to read the
    current session's latest command menu, Chat explains this and offers
    **Open Terminal** to fix its size. Unknown sizes do not produce the note.
  - The top selector follows the window's own width, docked, floating or on a
    phone: labelled from 640px, icons (with their names as tooltips) below
    that, and when even the icons do not fit (always below 360px) one view
    menu in their place, drawn as the active view's tab with a chevron: click
    it to choose Chat, Terminal, Files, Changes or Commits. The window's ⋯
    holds window actions only.
  - The Town master's chat (**Settings → Town master**, the same synced role
    in every browser) opens docked on Chat once per visit on wide screens in
    Town and Board, without moving the pane's focus. The town center and
    Board hub open it on demand. There is no default name or name fallback.
    An explicitly saved browser name is uploaded to World, which assigns it
    once when it uniquely matches a current agent and no synced holder exists;
    ambiguous or unavailable agents wait (the browser keeps the name). An
    existing holder wins. The old name is forgotten before it is sent; a failure
    reports that you can choose an agent in Settings.
    On a development preview, after clearing the synced role in Sounds, open
    `/board?legacyTownMaster=<agent-name>` to exercise migration without editing
    browser storage; the parameter removes itself and never clears an existing role.
  - **Close-up agents.** Zoomed in until one Town pixel covers two canvas
    pixels (zoom 2 on a 1x screen, past the desk step: pinch, scroll or **+**;
    zoom 1 on a phone or other 2x screen, so its desk level shows them), every agent
    Town draws (seated, standing, walking, dragged, riding the bus) turns into
    its close-up: a face, its hair style, outfit and accessory drawn for that
    size, in the same seat, size and direction. Zooming out below 1.75 brings
    today's character back (0.875 on a 2x screen), so a pinch across the
    switch does not flicker.
    At rest the camera eases onto the nearest zoom where the art is crisp when
    one is within 15%. At rest from 2 canvas pixels per art pixel the art is
    drawn sharp; while moving, and shrinking below 2 between whole numbers,
    it is smoothed.
    Portraits use the same close-up facing front, from the agent's published
    look: the peek, the reception entry and queue faces, the Inspector header,
    the profile editor and the Apartments resident card. A portrait too small
    for it on the screen (a building's queue faces or a reception entry on a
    1x screen) shows today's character, pixelated, in that look. An agent with no
    profile wears a shirt and no accessory. Under calm or reduced motion the
    close-up holds still whatever today's character holds still.
  - Hovering an agent shows a small card as a preview: its latest message from
    Chat's conversation read model, rendered as Chat renders it (never terminal
    text; an unavailable conversation shows Chat's reason), a question when
    recognized and supported answer buttons. It is read-only: **Open chat**
    (or **Follow up** for a finished agent) opens the agent's window on Chat,
    where replies and attachments go. The card refreshes when the conversation
    changes, without polling.
  - Tapping an agent or its table brings the agent back: from reception or the
    bar it walks to its desk and stays there until its status changes. A
    table opens its one pane, else the focused pane, else an agent there
    that needs you (waiting, then finished), else the most recently active
    pane. Only a table with more panes than seats and none focused lists
    them to choose. Herdr TUI and herdr-core
    tables open alike: a live core shell opens its terminal and a core agent
    its Chat or terminal, never a refusal; "World can't mark core work
    reviewed yet" shows only on review controls. **Settings → Opening an agent shows** chooses whether that tap opens
    the chat (the default) or the terminal, in Town, Board, Desk and the World view alike; either way the tap does not mark
    finished work reviewed. **Open terminal** in the peek does, as before.
    Hovering an agent shows its peek after a moment (the next one sooner);
    it closes shortly after the mouse leaves, unless the mouse is on the
    peek. The peek's first button is **Open chat** (**Follow up** when the
    agent is done), its main way on; **Open terminal** comes next. Code:
    `spatial/peek/usePeekHover.ts` (both views' hover timing),
    `spatial/agentOpens.ts` (what a tap opens).
  - A seated agent with a quest (its own todo list, plan, Codex goal or loop)
    shows a blue pennant (green when done, amber when blocked) beside it in
    a room or at a desk, with a progress bar when the quest has steps; the
    pennant leaves with the agent. Hover or tap the pennant for **Quest**, its title and progress.
  - Each agent's context fill reads like a needs bar: how much of its model's
    context window its current session uses (Claude, Codex, Pi and Gemini,
    from their own logs). The peek shows a slim bar and the percent beside the
    agent's status, and the agent's window shows the bar under its icon; hover
    either for the reading, such as "Context 72% · 144k of 200k tokens ·
    claude-opus-4-5". At 85% or more the bar turns red and the agent shows a
    sweat drop at its desk: it is about to compact or lose the thread. An
    agent without a reading, or on a model World does not know, shows no bar
    rather than zero. See [harness usage data](../../../../docs/usage.md#context-fill).
  - An agent's peek, and the hover card on its tab or pane row, show its run
    this week: role, item, tokens, calls and largest prompt, such as
    "Fixer · #101 · 12M tokens · 228 calls · largest prompt 176k", with a
    warning line for what may be waste ("fixer round 3 on #101", "context
    86% full"). In the peek the line opens the observatory's This week with its run card. A pane
    with no run in the read says "This run: usage unknown". An agent of a
    harness World reads no log of shows its time instead, such as "at work
    40 min · tokens and cost not available for this harness".
  - Zoomed into a room, each working agent shows a thought bubble over its
    head with a glyph for the step it runs now: a pencil for editing files,
    a test tube for tests, a prompt for a command, a magnifier for reading or
    searching code, a globe for the web, a light bulb for thinking or
    writing, and two figures for a subagent. A step that has run long for its
    kind (an edit over 3 minutes, a read or fetch over 5, a test run or
    command over 10, a subagent over 20) shows its time in an amber tag. At
    the desk level, or on the selected desk, the bubble adds what the agent
    is doing now and the step with its timer, such as
    `Run the login tests · tests 3m`. The words are the running step's own
    detail (a command's description, the file it edits, the search query),
    else the plan item it marked in progress, else the latest request it was
    given; the terminal title is the last resort, since Claude Code names
    only the session's first topic there. Steps come from the same conversation
    summary as Chat's Now bar, for Claude Code, Codex and Pi; another harness,
    or a tool Town does not know, keeps the typing dots. Town reads steps only
    for working agents on screen at the room or desk level, when the service
    reports their conversation changed, at most 32 per read and one read at a
    time per connection; nothing is polled.
    Bubbles do not move, and hovering the agent still opens its peek.
  - **Open chat**, first in the card's header, opens the agent's window,
    whose Files and Changes views hold the rest; **Open terminal**, next to
    it, opens the live pane.
    **Next** opens the next waiting agent's window,
    then finished agents' if none wait.
    **Mark reviewed** in the peek marks the report it shows: it waits while a
    newer stop's report is read, offers **Retry** when that read fails, and
    says so when the mark could not be saved.
    Review marks acknowledge a specific completion in the service's one
    reviewed record, shared by Town, Desk, Needs you and every browser of this
    World, without certifying its correctness. They survive a World restart
    and reappear after the same terminal and known session are verified.
    Upgrading old separate completion checks preserves proven known-session
    reviews; work without session proof may need review once again. Missing Desk
    stop metadata is refreshed before marking, and an unavailable stop stays retryable.
  - **+**, **−** and **ALL** navigate between town, building, room and desk
    detail. Drag to pan; focused arrow keys pan too. Tap a room to zoom in.
    Phones stack buildings vertically; large towns can initially show roofs.
    **Town calm motion** reduces ambient animation.
  - Light is Town's status language. The sky button under **ALL** opens a
    small **Sky** panel. **Time of day** is **Your clock** (follows this
    device's time), **Day**, **Dusk** or **Night**. **Weather** is **Real
    weather** (the default; it follows the [Weather source](../../world-weather/notes.md#weather-source)
    and shows its current reading, such as `Rain 7° · Example City`, or why
    there is none), one held condition (**Clear**, **Cloud**, **Rain**,
    **Snow**, **Fog**, **Storm** or **Wind**), or **No weather**. The panel
    holds no place or source settings of its own: **Weather place and
    source…** opens that row in Settings (Integrations → Sources → Weather).
    Each browser keeps both choices; the button shows the weather Town is
    showing, or the time of day when there is none. The World view's
    controls carry the same button and panel
    (`web/src/world/spatial/TownSkyControl.tsx`, `spatial/townDaylight.css`),
    so a choice made in either view holds in both. As the sky
    darkens, light follows where agents are: a room is lit while an agent
    sits at a desk there working (or waiting on you at it) and is dark
    otherwise. A room is also lit while an agent with a desk there is open
    (its terminal or agent window is open in World), whatever its status and
    wherever it is. Each desk throws its seated agent's state colour (blue-white
    working, amber waiting on you, green done), or a warm light for an idle
    agent you have open; the bar is lit while anyone
    is at it; and street lamps light the roads. Light changes with the walk:
    a desk and its room light when the agent sits down, and go dark as it
    stands up for the bar or reception. Opening an agent, from Town or any
    other view, lights its desk and room at once, before it walks in;
    closing its window puts the light out if it is idle. An agent with no status report sits at its desk
    unlit unless you have it open. A reception whose building has someone waiting on you
    pulses amber over its lobby by day and by night; under calm motion or
    reduced motion the pulse holds as a steady mark. An agent or terminal with
    an open question for you counts as waiting on you whatever its runtime
    status; a terminal with no agent throws amber from its desk. A failed
    host's cached building stays dark. Day leaves the town as painted.
  - Town's overlays share one style: the Town board (and its phone chips),
    the zoom and sky buttons, the Sky panel, an agent's peek, toasts, and the hover
    cards of rooms, tables and fuel gauges are the same translucent dark
    panel, with one border, corner, shadow, type and spacing in World's light
    and dark themes, readable over a white roof or the night. Their titles,
    borders, buttons and focus rings are neutral. Amber in them marks only
    what needs you: a **Waiting** count above zero, a waiting agent's peek,
    the first answer to an agent's question and a **low** fuel gauge. The
    sky button keeps one neutral colour at dusk and night.
  - The time of day also gives the town depth. By day each building casts a
    sun shadow that swings from left in the morning to right in the evening,
    short at noon and long toward dawn and dusk, and faint cloud shadows drift
    east across the land. At night street lamps glow at their heads and
    fireflies wander over open grass away from buildings. It stays quiet:
    shadows and clouds lie on the ground under the buildings, so they never
    shade a room, a desk or a status mark, and the status light and amber
    waiting pulse stay above it all. Under calm motion or reduced motion
    nothing drifts: clouds and fireflies hold still. While they drift, Town
    redraws only as often as they move a screen pixel, at most 12 times a
    second. Rugs are woven with a bound edge, and room walls shade the floor
    along their foot.
  - Weather follows the same rules. Clouds thicken and dim the sun; rain
    falls at a slant with a wet street and puddles on roads and the plaza;
    snow falls slowly and lies on the ground; fog veils the land in drifting
    banks; wind speeds the clouds and blows streaks across the town; a
    storm adds heavy rain, a dark sky and a soft, rare lightning flash. Light
    real weather still shows clearly, and a held condition shows at moderate
    strength. Rain, snow and wind streaks fall over the whole visible map,
    buildings and trees included, at every zoom and scroll position; wet and
    snowy ground and fog lie under the buildings and cover all the land on
    screen, the forest around the town included, with no edge. Status light stays above
    the weather, and dark weather lights rooms, desk colours and lamps as
    dusk would, so lit rooms, desk colours, the amber reception pulse and the
    post office read in a storm. Rain, snow and wind streaks keep the same
    density on screen at every zoom, with a fixed cap (a phone shows a little
    more than its share so it never looks patchy), and redraw at most 20
    times a second (snow 12). Under calm motion or reduced motion nothing falls or flashes:
    the street stays wet, snow lies, fog and cloud hold still, and nothing
    redraws for the weather. With **No weather**, or when real weather is
    off, unavailable or expired, Town looks exactly as it does without
    weather.
  - Zoomed into a room or desk, every agent that needs you outside the view
    gets an arrow on the view's edge pointing at it, with its mark (**!**,
    **?** or **✓**); arrows pointing the same way or at one building merge
    with a count, such as `! 3`. Click or tap one and the camera glides there
    and the agent's mark pulses (under calm or reduced motion it jumps, with
    no pulse). On a desktop, **N** moves the camera to the next thing that
    needs you in Needs you's order and opens Needs you at it, with a brief
    "2 of 7 · N next"; **Shift+N** goes back, and after you answer one, **N**
    goes on from there. Both keys are Town actions in Keyboard shortcuts and
    stay silent while you type. Neither answers, reviews or moves anything.
  - Room actions support
    workspace/tab creation and room management on the captured host. Every
    building has a **+ Add room** doorway just left of its bar (just **+** at
    the room-card zoom), which stays put when rooms open, close, move or are
    tidied. It opens New room on that building's host, and the new room
    appears where rooms normally go. For keyboards and screen readers it is a
    button named "Add room to <host>". Room
    plates fit their room width; only the name truncates, with its full text in
    a tooltip. Colour, active/total agent count and blocked badge remain visible.
    Active means working or waiting on you; the total excludes plain terminals.
    Hover the count for its working/waiting breakdown. A plate stands just
    above its room, outside the floor, so every agent of the top row stays
    clickable. Click or tap a plate's title (or focus it and press Enter or
    Space) for its card below it; hover and focus alone open nothing, and a
    second click on the title, a press outside or Escape closes it. One card
    is open at a time. The card holds the Town board's numbers
    for that room, without its agents list (Busy, Waiting, Done, Quiet,
    its agents, and its **Economy today**: estimated cost, tokens and models
    from [harness usage](../../../../docs/usage.md); without a price table it says
    "no price table" instead of a cost, and a host whose logs cannot be read
    says "No usage data from this host"), then Rename and Close with 40px
    targets. A
    table, or its nameplate, opens the same card for that table on hover,
    focus or a tap; a click on the plate selects the table and a double click
    opens it. On touch screens one tap opens a live table's default pane; on
    a table with nothing to open at once (a cached host's, or a crowded one)
    the first tap opens its card and a second tap (or a double tap) does what
    a tap does. Zoomed out to the room
    cards, each room's card is a slim label hanging from its rug's top edge:
    its name, a waiting badge and a thin bar of working, waiting, done and
    quiet; hovering or focusing it adds the count line. A mouse anywhere over
    a room shows the same room numbers under its label.
  - **Pin a desk** from the first item in its mobile agent window's **⋯** menu
    (**Pin desk in Town**), or from the desktop window’s **⋯** menu. Pinned
    goes first, as in Herdr's apps: a room's pinned desks take its first
    seats, in tab order among themselves until you reorder them, and the
    other tables follow in tab order; unpinning returns a desk to its
    tab-order seat. Pinned desks reorder on the rug, as pinned browser tabs
    do: drag a pinned desk (mouse or touch) onto another pinned desk of its
    room and it takes that desk's place, or press **M** on a focused pinned
    table and choose a pinned desk's place. Dropped in another room it can
    go to (or chosen there from **M**), it moves and stays pinned, in that
    room's front row. Dropped anywhere else in its room (off the rug, on an
    unpinned desk) it glides back to its seat; while you drag, the hint says
    **Unpin to move it out of the front row**.
    A drag never unpins it, and an unpinned desk cannot take a pinned seat.
    The order is a World view setting saved with the pin (for a core agent,
    beside its shared pin, since Herdr's apps have no order for pins), so
    every device and a reload keep it; Herdr's tab order is unchanged. A desk
    pinned later, here or in a Herdr app, joins the end of the rug; unpinned
    and pinned again, it starts at the end. A folded room always shows its
    pinned desks. The room's pinned seats share one floor rug, a pale woven
    carpet with fringed ends drawn under them as one piece, so the group
    reads at a glance (a room with no pins has none); like the floor, it
    shows wherever the room's interior does. Each pinned desk also carries a
    small quiet pin on its front-left corner, a corner the goal pennant,
    status marks and name never use; neither the pin nor the rug wears an
    attention colour. A desk holds a tab, so a desk with several agents is
    pinned while any of them is. Its agents stay at it:
    they never go to the bar, leave only to wait at reception (blocked, or
    finished and not yet seen) and walk straight back once you have seen them.
    For Herdr TUI agents, the pin stays in World; core pins are shared
    with Herdr apps. Spaces' tab pins (close protection in this browser)
    are separate. A pin
    follows its tab when the tab moves to another room and goes when it closes.
  - **Move rooms.** Drag a room anywhere in its building by the **Move**
    handle in its plaque's card (next to Rename and Close), by its name
    plaque (or its name on the zoomed-out room card) or by its wall. It moves
    with all its tables and agents and stays where you drop it, in whole
    tiles inside the building's walls; rooms in its way move down, and the
    building grows or shrinks to fit. A green outline shows where it will
    stand and pale outlines where the others go. Letting go on its own spot,
    or pressing Escape, returns it. On a phone, drag the Move handle, or touch
    and hold the name or wall, then drag. The card's **Move before …** and
    **Move after …** arrows swap the room with its neighbour, for the
    keyboard. Rooms stay in their own building; in a machine's building a room
    can move among either runtime's rooms, while desks and agents keep to
    their own runtime. World saves where the
    rooms stand with the Board layout (like pinned desks), so a reload and
    every device show the same arrangement, and puts Herdr's workspace order
    in reading order (top to bottom, left to right), so Spaces lists the
    rooms as Town shows them. herdr-core has no workspace order: its rooms
    keep only their saved spots. A building whose rooms were never moved still
    stacks them in Herdr's order.
  - **Tidy rooms.** **Tidy rooms** (sparkles) on a building's sign, or the
    sparkles button on its reception board (next to its colour), puts every
    room of that building back in order in one step: in Herdr's workspace
    order, each room joins the shortest of the building's columns, two tiles
    apart, with no gaps or overlaps, exactly as a building whose rooms were
    never moved stacks them. The rooms glide to
    their new spots (or simply stand there under calm or reduced motion), and
    World saves the result like a room move, so it stays after a reload and
    Spaces keeps the same order. Tidying a tidy building changes nothing.
    **Undo** in the note that follows (for five seconds) puts the rooms back
    where they stood. Rooms still move freely afterwards.
  - **Bin and bus.** Dragging an agent (or a desk) onto the bin icon at the
    bottom of Town or Board, or onto a Town bus stop, or **Put in bin** in an
    agent window's **⋯** menu (from Town, Board or Desk) holds the agent;
    nothing closes yet. A drop counts only once the carry has rested on
    the stop or bin for a moment: the target fills, then shows armed and
    the label reads **Put in the bin** (before that, **Hold to put in the
    bin**); let go sooner and nothing goes in. While an agent is in the
    bin its window, in every view, says **In the bin**, when it leaves
    (**Leaves in 1:45**) and who put it in (the browser World saw ask: its
    kind of device and browser, such as **Android phone, Chrome**; World
    also records the page's number in its run), with **Take out of the bin**; the tray, its
    recent results and each close's **History** entry name them too.
    **Put in bin** pressed on the Town master, or on an agent whose chat is
    open in that page, asks first (**Put in bin** / **Cancel**); any other
    agent goes in at once, and a toast names it with its countdown and
    **Take out**. **Needs you** lists each agent in the bin (not counted
    as needing you) with its countdown and **Take out**, then for an hour
    each one the bus closed: "FirstMate in Crew was closed by the bin at
    04:21, put there by Mac, Safari"; History keeps that for good. In Town it walks out of its building's front door to
    the London bus stop (red roundel) it was dropped on, or, put in the bin
    any other way, the stop nearest its room, the same character walking as
    it does indoors (one binned on Board walks out the first time Town shows
    it). World keeps the dropped-on stop with the bin entry as a corner of a
    building, so it stays the same stop as Town grows and is the like stop
    on another layout (a phone); where a Town has no stop at that corner,
    the agent waits at the stop nearest its room; its seat
    fades into the carpet and crumbles, the whole desk when all its agents
    are binned;
    those waiting at a stop queue along its pavement in joining order, in
    two rows when long, with a **+N** board at the end for any more; one put
    back walks home from the queue and those behind step up;
    there is a stop at every road crossing, the leftmost included (crossings a
    step or two apart on one street share one); its sign
    is street furniture like the lamps, drawn behind buildings and agents and
    under labels and panels, and shrinking with the town as it zooms out (on
    a phone zoomed far out, the floating bin is the easier target). A
    countdown board over those
    waiting shows the bin's own countdown, from World's one bus: the time
    until the bus that takes them is back at Apartments (when they close),
    and **stopped** while it stands. World times each trip by the bus's
    speed (36 km/h) and its one way past every stop with riders and back,
    which the first Town to see those waiting measures on its roads and
    reports (`townTourRouteM`, `world.bin.route`; a tile is 2 m), so a
    farther stop gives a longer time. Every layout draws the bus to that
    route: its plate shows World's metres, not its own roads'. Every stop and the bin read
    the same value at the same moment. The bin floats at the bottom of the screen and
    lights up during a drag, so a phone needs only a short drag, and the town
    does not scroll while the drag rests on it. A red
    double-decker lives at Apartments' stop, on the last street by a
    footpath down to the building's door (its green house sign marks it),
    and sets off a minute after the first agent starts waiting (never
    before the bus out is back). A plate over it shows its speed and the
    route it is to drive (**36 km/h · 420 m route**), then on its trip how
    far it has left (**… m left**). It drives only the town's roads, by the nearest way round the
    stops with riders and back, never off the map: it turns its corners,
    slows to each stop and waits there about ten seconds with its door open
    while its riders step on, and its riders show in its windows the whole
    way (in its side windows, or its front and back windows on a road up
    or down the screen). Back at
    Apartments it opens its door, its riders step off one by one and walk in,
    and the sign counts each as it goes in; the last is in just as the trip
    ends, which is when their agents close. Where the town is too small for
    the building, the bus stops at the town center's door instead, which
    opens Apartments. Agents put in the bin while
    the bus is out wait for the next one. Tapping the bus stops it where it
    is and opens the tray (nothing closes while it stands); **Let the bus
    go**, or closing the tray, sends it on. The bin (always shown in Town and on Board, in other views while
    it holds agents; on a phone, also a stop or the bus in Town) opens the
    tray: who waits, when the bus is back (**bus back in 1:45**), **Put back** (until the trip
    ends, even after boarding; it walks back to its desk from its stop) and
    **Close now**. A pinned desk's or pinned tab's last agent cannot go
    in the bin, and its close never takes a pinned tab's last pane. Closes are qualified by host
    and runtime: a host that restarts keeps its agents, and restarting World
    drops the bin without closing anything. Only Town speaks of the bus:
    elsewhere the bin reads **Cleaning up** and how many, and its tray says
    when they close. Closed agents move into
    [Apartments](../apartments/notes.md#apartments-finished-agents).
  - Cached failed-host buildings, agents and Board cards stay stale and
    non-actionable. **Disconnected · Reconnect** appears on Town's building and
    reception and Board's host label. A live herdr-core host is never stale
    there: Board offers its **+** (New workspace) instead. When the local connection is failing and
    no host is ready, Town's stage also offers to set up a runtime. With no
    runtime installed it offers **Set up herdr-core** first and **Use the Herdr
    TUI instead** second; with Herdr installed but stopped it offers to start
    Herdr. **Set up herdr-core** shows the version, where core goes
    (`~/.local/bin/herdr-core`; on Windows
    `%LOCALAPPDATA%\Programs\herdr-core`), that it is checksum-verified and starts at
    login, then **Install and start** runs it on this computer only, with
    progress and plain errors (**Try again**). Nothing installs or starts
    before you confirm, and the card never appears during a normal start or
    after you disconnect. Once core connects, the card goes away.
    Transient local socket failures and SSH outages keep retrying with
    capped backoff; explicit disconnect/removal and permanent failures stop
    recovery. Cached work never becomes current until a fresh runtime snapshot
    is admitted. Search and Hosts
    use the shared aggregate. Reception and bar positions only show status;
    only an explicit move changes Herdr's layout, always within one host.
    Terminal title-spinner and scroll repaints keep healthy hosts actionable;
    topology or agent-state changes still require a fresh observation.
  - **Search shows where things are.** Town's search is World's one search,
    the command box (**Find or act**; see terminal-windows notes). Its button
    hangs from the top edge beside the view buttons in Zen, World's default,
    and sits in the top bar when the bars are shown; on a phone in Zen it is
    the search button in the bottom-right corner. **/**, **Ctrl+F** (**Cmd+F**
    on a Mac) and **Ctrl+K** (**Cmd+K**) open the same box, unless you are
    typing in a terminal, the Chat composer or another text field; the
    browser's own find stays closed. Typing in the box lights up the matching
    buildings, rooms, tables and agents on the map and dims the rest of Town a
    little; the camera stays put. Choosing a result (a click, or **Up**/**Down**
    then **Enter**) moves the camera to it at a readable zoom and pulses it,
    and the box stays open with its list; choosing the same result again
    closes the box and opens its Inspector. **Shift+Enter** or the row's
    **Open terminal** (**Open Inspector** for a room or table) opens its
    window in Town instead; Town stays the view. Town's own places are found too: "warehouse" (or "pull
    requests") lists the **Warehouse**, and choosing it moves the camera
    there; it has nothing to open. A result Town does not draw, such as an
    agent at a table its room folds away, opens at once. After a choice the
    search stays: the toolbar shows it with its count and how many matches are
    off-screen ("7 matches · 3 off-screen"); clicking it reopens the box, and
    its **✕** or **Escape** on the map ends it and returns the camera to
    where the search found it. Closing the box without choosing, or going to
    another view, ends it too. Under **Town calm motion** or reduced motion
    the camera jumps and nothing pulses. The shared search lives in
    `web/src/world/worldFinder.ts`; Town reads it in
    `web/src/world/town/useTownSearch.ts`.
  See the [Town exercise](../../../../docs/TUTORIAL.md#town).

The overlay's initial 3D translation establishes its compositor layer before
input moves it. The motion-only raster hint is removed at rest so text can
rerasterize at the settled zoom. The frame budget
(`web/src/world/town/TownFrameBudget.browser.test.ts`) records explicit gesture
boundaries and counts each shown frame once, by its presentation time: Chrome
reports some frames twice, adding a FORKED or STATE_PRESENTED_PARTIAL reporter
for a main frame shown in them. When raster falls behind on two starved cores,
the moving layer can show a frame before a tile it uncovered is drawn (#1384),
so at most 1 in 20 shown frames per pan or zoom may have such a tile.
Re-rasterizing the overlay while it moves, the pre-#1318 patchy drawing, fails
the raster budget instead.
