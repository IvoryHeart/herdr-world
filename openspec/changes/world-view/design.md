## Context

World is one object. The service derives it from the sources of record and
publishes it as `world.snapshot`, and every view only displays it. Town draws
it as a pixel-art map. Its places are being redesigned to open in place:
- *Places that open in place* (`agent-university`, merged in #1598)
- Apartments (#1608, merged)
- Warehouse (#1600), Observatory (#1601), Library (#1609) and Shipyard pier
  (#1628), all open
- the Post office hub and close-up agents (active changes)

The art rules are in the style guide's "Town art at every zoom" (#1534).

The World view draws the same object as a small 3D archipelago that the user
can turn, zoom and open. It uses World's vocabulary and facts. It adds no
World fact, read, command or store; it adds per-browser presentation
settings, and one bin origin value (D9).

A synthetic-data prototype tested the grammar, camera, art and the seven
places. It is kept for builders at
[`docs/design/world-view/prototype.html`](../../../docs/design/world-view/prototype.html),
and its [README](../../../docs/design/world-view/README.md) lists its known
gaps so they are not copied. Where it differs from this design, the design
wins.

Three reviews (architecture, product and spec, hands-on prototype) and the
owner's decisions on them are on PR #1624. This revision follows them.

## Goals / Non-Goals

**Goals:**

- One vocabulary with World: the same states, sources of record and objects
  as Town, Board and Desk. The World view diverges only where 3D needs it,
  and says why.
- One model per place, shared by every view that shows it. Switching views
  lands in the same place.
- Read well at three distances: archipelago, island and desk.
- Calm by default: motion means a published fact changed.
- Keyboard and screen-reader paths that do not depend on 3D picking.
- Desktop default when the feature branch merges, gated by D13.

**Non-Goals:**

- New World facts, reads or commands (D16 lists what waits for them).
- A start-view preference. It is owner-approved but separate from this work.
- Dragging in 3D: room moves, drop on a bus stop, Tidy. The World view offers
  the same peek and Inspector actions as Town; drag gestures stay in Town and
  Board until their follow-up (D17).
- Phone navigation. Decided once the UI existed: the World view is in every phone switcher (D14).

## Decisions

### D1. A view feature with a declared spatial capability

The World view is a view feature (`web/src/features/world/mount.tsx`: id
`world`, label "World", a globe icon, `order` before Town). It lazily imports
the scene from `web/src/world/isles/`.

- **Code name.** `WorldView` already means "any view" in code. The scene and
  its types therefore use the code name **Isles** (`IslesScene` and so on),
  while the id, label and route stay `world`.
- **Shell seam.**
  - A view feature declares `spatial: true`. A spatial view receives what
    Town receives today:
    - the toolbar portal (the search slot)
    - selection
    - `onOpenInspectorView` and `onOpenTerminal`
    - floating terminals and their anchors
    - the bin's view and bus props
  - The shell checks the capability instead of `view === "town"` in
    `WorldControlPlane.tsx`, `WorldFoundationApp.tsx` and
    `web/src/help/helpEvents.ts`. It is built first on the feature branch,
    with no visible change in Town.
- **Order.** The view list lets a feature sit before Town (for example
  `order < 0`). `WORLD_VIEWS` and the switcher follow the same order.
- **Lifetime.** The view is kept alive across view switches, like Code's kept
  view. Its WebGL context, shaders and geometry are not rebuilt on every
  switch. It is disposed on context loss that cannot be restored and when the
  page unloads. A test switches between Town and the World view 20 times and
  checks that one WebGL context stays live and the `renderer.info.memory`
  geometry and texture counts return to their first-switch level.

*Rejected alternative:* a 3D mode inside Town. It would double Town's
contract in one component. The views share models (D6), not renderers.

### D2. Rendering, frames and budgets

**three.js** on WebGL2, pinned and bundled in the view's lazy chunk. It is
never loaded from a CDN. The scene is an imperative layer; React renders only
DOM labels and cards.

- **Size.** In the budget's own unit (raw bytes on disk), three.js core,
  bloom and the scene layer come to roughly **0.8–1.1 MB raw, in a few files**.
  The owner raises the web asset budget once, at the start of
  `feature/world-3d`, to the upper estimate (about 1.1 MB raw plus the
  chunk's files), because the scene, interiors and close-ups arrive after
  that first measure. The chunk is measured again and reviewed when the
  branch merges.
- **Frames.** The frame loop registers through `registerWorldFrames`
  (`web/src/world/worldFrameScheduler.ts`), as Town does. That gives it:
  - hidden-tab and off-screen pauses
  - reduced motion
  - separate state and motion frames
  - quiet while the user types in a terminal or composer

  Context restore requests a state frame. Ambient motion is capped at 30 fps
  and sleeps after a quiet period, as Town's ambient does.
- **Draw calls.** Static geometry is merged **per island per material**.
  Agents are instanced by part, and close-up characters exist only near the
  camera. Interiors are built when first opened.
- **Performance, in two places.**
  - **CI stays GPU-free.** The scale lane (`scripts/scale/`) runs Chrome
    with software GL (SwiftShader). There it checks correctness and the
    WebGL fallback, plus counts that software GL measures honestly. It never
    checks frame time.
    - A test-only probe override lets the lane render the scene under
      software GL. Without the override, it checks the fallback.
    - It uses two fixtures: Town's (three hosts, eight rooms, fifteen desks,
      four panes) and a 30-host, 300-agent fixture. The thresholds it records
      are the normative numbers:

      | Measure (CI, software GL) | Town fixture | 30-host fixture |
      | --- | --- | --- |
      | Draw calls at rest | ≤ 350 | ≤ 900 |
      | Extra draw calls with a place open | ≤ 300 | ≤ 300 |
      | Visible labels | ≤ 120 | ≤ 120 |
      | Live WebGL contexts after 20 view switches | 1 | 1 |
      | `renderer.info.memory` geometries and textures after 20 switches | first-switch level | first-switch level |

      The lane also records the JS heap at rest, with a place open, and after
      the switches.
  - **Frame time on a real GPU.** p95 frame time is measured on the owner's
    own machine with a real GPU, at each review checkpoint, with the same two
    fixtures. Each checkpoint records the machine, GPU, browser and result.
    The gate is p95 at or under the display's refresh interval (16.7 ms at
    60 Hz) at rest and with a place open. No CI job measures it.
- **Labels are DOM.** Names, counts and buttons are real DOM projected over
  their anchors. They are capped by zoom and collision, and updated only when
  the camera or the facts change, never rewritten every frame.
- **Visual quality** (Auto / High / Low) is a Settings registry entry: id
  `appearance.visual-quality`, category Appearance, search words "3D, graphics,
  performance, bloom, shadows".
  - **High:** bloom, 2048 px soft shadows, device pixel ratio up to 2.
  - **Low:** no bloom, 1024 px shadows, pixel ratio up to 1.25, no ambient
    effects.
  - **Auto:** High on the desktop layout, Low on phones. It drops to Low for
    the session when the p95 frame time over 5 s exceeds 25 ms (1.5× a 60 Hz
    frame) on every display, so a 120 or 144 Hz display that meets the 60 fps
    budget keeps High. Settings then shows "Auto (Low)", and
    Auto never raises itself mid-session.
  - High on a phone turns bloom on.

### D3. One vocabulary: what each fact becomes

Every row names the published fact it reads. Values with no published field
are in D16, not here.

| Published fact (source) | In the World view |
| --- | --- |
| Host groups: `host_grouping` (`shared/hostGrouping.ts`), Group runtimes setting | One island per published group: per machine, or per runtime when Group runtimes says so. Its size follows its rooms. The home island is the first group in World's order whose host is local. With no local group, the home island holds only the civic places. |
| Hosts filter (shell, per browser) | Filtered-out islands hide. Filtering never moves the others, because the layout comes from the aggregate (D5). |
| `WorldHost.state` (the machine: ready, degraded, unavailable, empty, disconnected) and each runtime's `HostRuntime.state` (disconnected, connecting, ready, reconnecting, stopping, error, absent), in `shared/hosts.ts` | Bridge lanes and gates (D4). A machine whose state is empty shows an island with no rooms and the gate's "No runtime installed" with the registered runtime choices. |
| Each node's `stale`, `actionable` and `viewOnly` (`web/src/world/worldObject.ts`), applied through the extracted press rules (`townOpen.ts`) | Grey and read-only follow each node, not the host. A stale room or agent greys and offers no action, even on a live machine: on a degraded machine, the down runtime's rooms grey while the others stay live. A `viewOnly` agent shows its controls as view-only. A whole island greys only when every node on it is stale. The camera can still visit. |
| Rooms, their colour, order and tab counts; room spots and desk pins (`board_room_pins`, `board_desk_pins`) | Houses in published order with roof and rug in the room colour. Pinned desks come first and keep their rank. Free-form room spots do not apply (islands are not Town's ground plan). Rooms never fold (`ISLES_PRESENTATION_BOUNDS`, owner try 4): a desk for every terminal (pane) of every tab (`islesDeskUnits`), and a room with more than six desks is a tower block of up to four desks a floor, one Town row a floor from the top floor down (owner try 5, port-64), adding floors as needed. Each window is lit by its desk's agent mark, using Town's urgency order (blocked, question, out of fuel, finished), extracted with the shared rules (D6). |
| Agent destination and placement (Office projection: room, reception or bar; seated, standing, waiting or bar) | Agent table below. |
| Groups (Teams and Pods, `shared/groups.ts`) | Threads between members' figures when a member or the group is opened, as Town draws team connectors. |
| Town master (Settings) | The Town master figure lives in the view-neutral stage slot both views host (D13). The World view draws no second figure. |
| Pull request bays (`shared/worldSources.ts`: Draft, Ready, Your review, Failing, Changes, Waiting; reason; unknown mark; repository) | One truck per open pull request, in its bay's lane in the Warehouse yard, in **repository colour**, with the published reason as its text. A grey truck carries the unknown mark. A truck moves only when its bay changes. Merges are read from the Shipyard projection's merged-waiting list: when a pull request appears there, its truck drives to its repository's pier and becomes a plank. A pull request that leaves the bay feed without appearing there has closed, and its truck fades. |
| Shipyard projection (releases, merged pull requests waiting, main's checks, Worlds) | One pier per repository in the home island's harbour (D7). |
| Bin entries and the published close deadline (`bin-bus-route`) | Stops and the bus (D9). |
| Daylight (`townDaylight.v1`) and weather (`shared/weather.ts`) | Sun, sky, lamps, rain, snow and cloud. The World view adds no key of its own. |
| Spend, limits and usage | Through the places that own them (Observatory). Lenses are in D7. |

**Agents** use Town's states, marks and bounds. The 3D place is the same
destination drawn on an island:

| Published state and mark | Destination | In the World view | Bound and overflow |
| --- | --- | --- | --- |
| Working | room, seated | at its desk, screen lit (working colour token) | none |
| Quiet working (static mark) | room, seated | stays seated with the static quiet mark | none |
| Unknown (`??`) | room, seated | at its desk with the unknown mark | none |
| Out of fuel (red fuel can and reset time; Town's out-of-fuel rule, extracted in D6) | room, seated | head down at its desk, fuel can and reset time on its pin | none |
| Blocked (`!`) | reception | in its island's reception queue, oldest first | Town's queue positions; further blocked agents stay seated with the waiting cue, and the reception shows the exact overflow count |
| Asking (quiet `?`) | reception | in the reception queue after blocked agents | same bound |
| Finished, unchecked (completion marker) | reception | queued after blocked and asking agents | same bound |
| Finished, checked; idle | bar | at a lounge table on its island; an agent at a pinned desk stays seated, as in Town | when no lounge spot is free, seated with the idle cue |

- **The reception filter** that keeps asking, blocked or finished agents at
  their desk applies exactly as in Town.
- **Each island has one reception**, as each host or group does in Town. It
  is a small pavilion by the gate where the queue stands.
- **Lanterns** use the state's colour token. There is always text as well: a
  pin, a tag or a card.

*Divergence, and why:* Town's reception is a room in a building. On an island
it is a pavilion by the bridge gate, because that is where a 3D eye looks for
a host's attention. The name, queue order and bounds are Town's.

### D4. Bridges: lanes, checks and gates (options)

A bridge is a connection between the home island and another island. It has
to show the runtimes it carries, whether each one answers, and whether
actions can cross. With per-runtime grouping there may be many bridges, so
they must stay simple.

Built (checkpoint 3): each island other than home bridges to the nearest
island nearer home, not straight to home, because spokes from home would
cross ring-1 islands from 9 groups on. Every chain still ends at home. A
bridge carries only its outer island's runtimes, and its gate stands at the
outer island's end, so an inner island's closed gate never stands for an
outer island's state. Hops between neighbours are short, so fewer bridges
pass the 240 px "close" length than spokes would. The bridge tree comes from
the published, unfiltered layout: the Hosts filter never turns a gate or
moves a reception, queue or bench. A hidden island on a shown island's road
home is drawn as a grey causeway (deck and piers, no lanes, lamps or gate)
through where it stood; a hidden island's other bridges are not drawn.

**Option A: lanes and one gate (recommended)**

```
 home ══════╤═══ lane: [icon] herdr      ═══╗  ┌──────┐
 island     │                                ╠══│ GATE │══ island
        ════╧═══ lane: [icon] herdr-core ═══╝  └──────┘
                 a dark lane = that runtime is not ready
```

- **One lane per installed runtime**, marked with the runtime's published
  icon (`town-runtime-icons`), never a colour World does not publish. Up to
  three lanes show when the runtimes differ or the bridge is close (see the
  decision below). More fold into one lane labelled "+N runtimes".
- **Lane lamps** follow that runtime's `HostRuntime.state`, always with text
  on focus or in the gate card:

  | `HostRuntime.state` | Lane |
  | --- | --- |
  | ready | lit |
  | connecting, reconnecting | dim; steady under calm |
  | stopping | dim |
  | disconnected, error | dark with a mark; error shows its message in the card |
  | absent | no lane; the gate card lists the runtime as not installed |

- **The gate** at the island end shows a state as text and a mark.
  - On a machine island it shows `WorldHost.state`: open when ready,
    half-open when degraded, closed when unavailable or disconnected, empty
    when no runtime is installed.
  - On a per-runtime island (Group runtimes per runtime) it shows **that
    runtime's** `HostRuntime.state`, never the machine's, so a healthy
    runtime does not read degraded because a sibling is down. It is open when
    ready, half-open while connecting, reconnecting or stopping, and closed
    when disconnected, error or absent.
  - The gate shows state only. Whether anything can act comes from each
    node's flags (D3).
- **Pull request checks never ride bridges.** They live on the truck and its
  Warehouse bay (Failing names the check), and main's checks are the
  repository's lighthouse.
- **Pros:** each object has one meaning, it scales to many bridges, and it
  reads at overview distance.
- **Cons:** no per-runtime version on the bridge; that is in the gate's card.

**Option B: a toll booth per lane**

```
 home ══╤═[booth herdr 0.9.5 ✓]══════════╗
        ╧═[booth core 0.1.21 ✕]══════════╩══ island
```

- Each lane has its own booth at the island end showing that runtime's state
  and version; there is no separate gate.
- **Pros:** per-runtime detail without opening a card.
- **Cons:** with three runtimes and twenty bridges it is noise at overview
  distance. The host's own state has no single place.

**Option C: lanes on bridges, checks on a pipeline**

```
 Warehouse ═══[Build]═══[Test]═══[e2e]═══▶ harbour pier
   (bays)         check gantries for the selected pull request
 host bridges: as Option A
```

- Bridges are Option A.
- A short pipeline road from the Warehouse to the harbour carries **check
  gantries for the selected pull request** only. Each gantry is one of its
  check runs, by published name and state.
- **Pros:** shows checks as a journey, close to the prototype.
- **Cons:** the gantries change with selection. Grouping checks into named
  gates needs a fact World does not publish (D16). It also duplicates the
  Failing bay.

**Decision: Option A, kept simple for beginners.** Complex setups must not
make bridges busy, so a bridge discloses detail only when there is something
to say:

- **All runtimes ready:** the bridge is one plain lane with an open gate. No
  per-runtime lanes, colours or labels.
- **Runtimes disagree** (one is not ready): the bridge splits into its
  runtime lanes, and only the lane that is not ready changes. The gate text
  names it.
- **Close, or its gate focused:** when the bridge's on-screen length exceeds
  240 px, or its gate has focus, the lanes and runtime names show, up to
  three, with "+N runtimes" beyond.
- **The gate's card** holds the rest: versions, generations and Reconnect.

Option C can follow if World publishes check groups.

### D5. Layout: computed from published structure, the same everywhere

The layout is a pure, deterministic function in shared code. It reads:
- published host groups in published order, computed over the **aggregate**
  (all hosts), never the filtered list;
- rooms in published order, with pins and ranks;
- tab counts under `TOWN_PRESENTATION_BOUNDS`.

Two browsers at one revision draw the same world.

- **Home island.** It holds the local group's rooms and every civic place:
  the town centre, Library, Apartments, Warehouse, Observatory, University,
  Post office, and the harbour with one pier per repository. Places that
  read per host (the Library's memory, the Observatory's readings) use a host
  picker.
- **Other islands** sit on a spiral around the home island: the first ring
  holds 8, then rings grow outward. Slots follow World's published group
  order, as Town's buildings follow its order. Adding, removing or reordering
  groups can therefore move later islands, the same way in every browser. An
  island that outgrows its slot extends outward, away from the home island,
  and never overlaps a neighbour.
- **Within an island,** a new room is added at the edge of the island's
  street. A reorder in the runtime moves houses, as *Stable Town placement*
  moves desks in Town. A room crossing six tabs turns from a house into an
  office on the same plot: one floor, its size told by its chimneys.
- **No groups yet, or no admitted runtime.** The home island shows the town
  centre and the setup offer (D13). With one group there are no bridges.
- **Keys and choosers.** 1–9 frame the first nine islands. Past nine, the
  island chooser (a button in the view's controls) and One search reach every
  island.
- **Tests** run at 1, 9, 30 and 31 groups. They check that two runs on the
  same structure give the same layout, and cover removal, insertion, reorder
  (later islands move deterministically), house-to-office changes and
  outgrowing a slot.

### D6. Places share one model across views

For each place there is one **place model**, shared by Town and the World
view and placed in `web/src/world/places/<place>/`. It contains:

- **Contents:** the structure of the place. For example the Warehouse's six
  bays and their items, the Library's shelves and books, the Apartments'
  blocks, floors and flats, the Shipyard's lanes and stations.
- **Facts:** the published fields each part shows, and how they are worded.
- **Actions:** the World commands each part offers, with their refusals.
- **Cards and panels:** the DOM components (the docked card, list cards, the
  filter board, the search field, resident and book cards) with their props.

Each view draws its own art from the same model, at its own fidelity under
the style guide. Neither view's art constrains the other.

- **The open place is shared presentation** in the shell: place, level,
  selection and open card. Switching from Town to the World view, or back, is
  one click and lands in the same place, at the same level, with the same card
  open.
- **The shared mechanism** (`townInPlace.ts`'s state machine, path and entry
  rules) moves to `web/src/world/spatial/`, along with:
  - Next order (`townNext.ts`)
  - pin order (`townPinOrder.ts`)
  - look resolution (`townAppearance.ts`)
  - actionability and press rules (`townOpen.ts`)
  - the out-of-fuel rule (`townOutOfFuel.ts`)
  - the urgency order Town uses to light rooms
  - the read models of the limits, Observatory, Post office and Warehouse
  - the bus schedule
  - daylight and weather

  Town keeps its geometry and painting. An import-boundary check stops the
  World view importing `pixi.js` or Town renderer modules, and stops Town
  importing three.js.
- **Every future place change** updates every view that shows the place:
  Town, the World view, and Desk and Board where they show it. Each place's
  scenarios run as tests against the shared model and in each view.
- **On a parallel branch.** Until the branch merges, place changes on main
  update Town only. The builder brings each one into the shared model when
  merging main into `feature/world-3d`, and resolves any conflicts with the
  extraction there.
- **Adoption order.** A place gets its World view art only after its Town
  change has shipped its model. Until then, pressing it in the World view
  opens what Town opens today. Expected order: Apartments, then Warehouse,
  Library, Observatory, Shipyard, Post office and University.

### D7. Places in 3D

The *Places that open in place* rules apply, drawn in 3D.

**One floor that makes room.** Every building is one floor. A room and every
civic building open as a campus where they stand, and the town makes room;
only the Shipyard, which has no building, opens as described below. This
replaces the towers, the levels that grew upward, and the camera's angle by
level, in the "as built" notes under D8.

- **The rule** (`spatial/makeRoom.ts`) is a straight cut: a side moves by
  half the growth, and what lies beside the building moves by its share.
  Openings add up, so one closes while another opens.
- **Two readers of one rule.** The islands' merged meshes move in the vertex
  shader (`isles/islesRoom.ts`): each part carries the point it stands on, a
  building one for all of it, a street its two ends. A building's is on the
  street its door opens on (`isles/islesStreets.ts` `islesStandings`), so a
  row keeps to its street and its paths their length; the ground an opened
  neighbour takes lies behind it. The ring bends where the ground does, so
  its streets and the bus stay on it. Everything placed one
  by one asks `spatial/play/shownAt.ts` where a spot of the layout is drawn
  (`isles/islesRoomRule.ts`). All else, bus times and walks included, keeps
  the layout's coordinates.
- **The building** folds under the grass while its campus unfolds from its
  walls (`isles/islesCampus.ts`). A campus's spots are told in the closed
  building's walls and stretch out with it, so labels and presses need no
  second rule. A house's desks move from its two columns to Town's rows.
- **The sea** draws its shallows from a field worked out once per step of the
  movement (`isles/islesShallows.ts`).
- **The camera** keeps one angle (`isles/islesCamera.ts`). A place that still
  opens upward is seen from its front as before.
- **Roofs off and Straight down** (`isles/islesPlanView.ts`) are page memory,
  as the camera's pose is: no other view needs to agree on them. Each
  switches alone: Roofs off never moves the camera. Roofs off is
  part of what an island is drawn from, so its insides
  (`isles/islesFloorplan.ts`) are built once per toggle and cost nothing with
  the roofs on. Buildings do not open to their full size: 14 of them would push
  each other off the island. An office's desks stand inside its shut walls,
  smaller when it has many rows, and a campus shrinks into its building.
- **A room** (`isles/islesOffice.ts`, `isles/useIslesOffices.tsx`) opens on
  Town's rows. An office keeps its roof while closed at every zoom, unless Roofs off; a house
  of up to six desks still lifts its roof close up.
- **The University** (`isles/islesUniversity.tsx`,
  `isles/islesUniversityCampus.ts`): the first level is the campus, the
  second a school framed with its panel beside it.
- **The other civic buildings** (`spatial/civicCampus.ts`) follow one plan:
  what is used most at the gate, a zone per real thing World publishes, zones
  wrapping to the screen and one behind the other on a phone. Level 2 is part
  of the same ground framed closer, so nothing beside it moves again. A name
  or button is drawn at the camera's scale where it stands
  (`isles/islesPlateBox.ts`), so what is apart on the ground is apart on the
  screen; the tests compare them as drawn.
  - *Apartments* (`isles/islesApartments.tsx`, `isles/islesApartmentsCampus.ts`):
    the lobby, a lane per harness with its two newest days, and behind them
    the older days of the harness whose name was pressed.
  - *Library* (`isles/islesLibrary.tsx`, `isles/islesLibraryCampus.ts`): the
    reading garden and what agents made, and a wing of shelves per case.
  - *Warehouse* (`isles/islesWarehouse.tsx`): a bay per state, the trucks
    before them, and Merged this week in the yard. The town's own yard
    (`isles/islesDelivery.ts`) is not drawn while it is open.
  - *Observatory* (`isles/islesObservatory.tsx`): a terrace per harness's
    gauges, the sky chart laid out behind them.
  - *Post office* (`isles/islesPost.tsx`): a counter per kind of mail, yours
    in the middle before the gate, clear of the map; on a phone nearest it.
- **The card of a building that is open** is one row at the screen's foot: the
  building itself shows the rest.
- **In the code** an office's plot kind keeps the name `tower`.

Any open place:

- **Opening.** Pressing a place or its sign, or choosing it in One search,
  opens it. The rest of the world stays visible, dimmed by a soft vignette.
- **The Shipyard** follows its own contract: there is no building, the camera
  settles in front of the quay, and at level 2 the walked pier grows from its
  lowest berth row out over the sea.
- **Stepping out.** Back, Escape and the path step out one level, and the
  path's Close (**×**) leaves at once. An open place stays open until the
  user closes it (owner decision 2026-12-03, as Town's #1665): zooming,
  panning or turning the camera never closes it or steps it down a level,
  and a press outside closes only an open card.
- **The path** starts at "World" in the World view and at "Town" in Town,
  then continues with the same segments (`World › Library › All shelves`).
- **Room lights.** Warm lights come on in the open place, stronger at night.
- **Search.** There is no per-place search box. One search's results fly the
  camera and open the place's card. Only the Library's own field and the
  Warehouse's filter board, defined in their place specs, are inside a
  place.
- **The town centre** opens the center ring (*Town center ring*), as in Town.
- **Lenses.** The first version has Attention, the default. Spend (roof
  pillars) and Pull requests (Warehouse and harbour highlighted) follow on
  the branch. Idle time, Quests and Harness are follow-ups after the merge
  (D17); the desktop default does not wait for them. **L** and **Shift+L**
  step through the lenses (registered in the shortcut editor), the controls
  hold a lens chooser, and each visit starts at Attention: the lens is not
  stored. Spend reads the same room marks as Town's and Board's Spend lens
  (`spatial/lens.ts`), and a room with no reading stands a short pale
  pillar, never a zero. Pull requests lights the Warehouse and, while the
  harbour stands, its quay.
- **As built (checkpoint 5: yard and harbour).**
  - **The yard** is the front of the Warehouse plot: a lane per bay in the
    published bay order, at most three trucks each and the rest in the
    lane's "+N" (they stay in the list tree). A truck is in its repository's
    colour, the Warehouse's stripe colour (`warehouseRepoColors`), and grey
    when its bay is unknown.
  - **The harbour** leaves the home beach at 3π/8, on the gate's clockwise
    side between first-ring bridge directions; the beach keeps its landing
    clear. A quay runs out to sea with a pier per Shipyard project, two per
    row on alternate sides, at most six and the rest in its "+N". Tests
    prove the quay and piers clear every other island, bridge and beach
    spot for 1 to 31 groups. Each pier has a lighthouse banded in its
    project's colour (its lamp: main's checks), a ship per release (the
    newest three) and a slipway hull with a plank per merged change waiting
    to ship. This differs from Town's ground plan, where the harbour is the
    sea along the town's edge.
  - **Motion.** A truck moves only when its bay changes (to its new slot)
    or when it merges: it leaves by the alleys, down the quay to its pier,
    and becomes a plank there. A closed pull request's truck fades where it
    stands. Calm and reduced motion move and remove at once. A failing
    lighthouse flashes under ambient motion and is steady red otherwise.
  - **Cards.** Pressing a truck or pier flies the camera to it and opens a
    card beside it in the peek's frame: a truck's shared `PullRequestCard`,
    or a pier's Shipyard stations (Main, Waiting to ship, its newest three
    ships). Escape and × close it.
  - **GitHub off or signed out.** No trucks and no piers; the Warehouse's
    label carries its sign, and pressing it opens Integrations in the place
    window. A failed read keeps the last yard, and the sign says it is stale.
  - **Reach.** Trucks sit under the Warehouse in the list tree and piers
    follow the places. A truck's label shows only while the keyboard is on
    it; a pier's names main's failing runs and what waits to ship.
  - **Colour, a known difference.** Town colours a repository's warehouse
    stripes by its place among repositories with open pull requests, and
    its harbour lanes by lane order. The World view uses each rule where
    Town does (trucks and piers), so one repository's truck and pier can
    differ in colour, as they can in Town today. One repository colour for
    both is a follow-up for Town and the World view together.

### D8. Art direction

- **A low-poly 2.5D diorama** with soft light and shadow and a stylised sea:
  shore foam, glints, and fog toward the horizon.
- **Colour.** Warm neutral materials from one art palette module. Room
  colours come from World, and state colours come from the style guide's role
  tokens, used only for light and marks. UI over the world uses tokens only.
  Runtimes are marked by their published icons.
- **No trees.** Islands carry sparse bushes, flowers and shore rocks. Owner
  review found forests to be noise.
- **Close-up characters** come from the look *Town close-up agents* resolves,
  with Town's hair styles, outfits and accessories. Their poses are stand,
  sit, type, read, hold a letter and sleep.
  - **Far figure:** a low-detail 3D figure in the same look.
  - **Switch:** to the close-up when a figure's on-screen height reaches
    48 px, and back below 40 px.
  - The tab colour never recolours the body.
  - **As built (the prototype's figures).** The far figure is the
    prototype's peg (`makeFigure`): a body in the look's shirt, a head in
    its skin, a cap of its hair and two eyes, at the prototype's size at
    our half scale, sitting on its chair at a desk. It carries its state as
    the prototype does: its lantern over the head in its mark's colour, and
    its head's pose (a stale figure bows, a tired one droops, a working one
    looks down at its work, one waiting on you or done looks up). The
    close-up is the prototype's close-up figure (`makeCloseup`,
    `islesFigure.ts`, the one places use), at its 0.78 scale, typing while
    it works, else sitting or standing. Each look and pose is baked once
    into one mesh (a bounded cache), so a close-up is one draw call. Town's
    pixel-art close-ups are no longer drawn in the World view.
  - **As built (owner try 6, item 12: "Bean").** The owner picked direction
    B of three rendered side by side: soft, round and toy-like. Every
    figure is a bean (`islesBean.ts`): a two-tone body (shirt over
    trousers, a little chalky) under a big round head with a cap of hair,
    two oval eyes and nub arms, about 1.16 of the prototype's units tall.
    Far off its six parts are instanced (two more draw calls than the
    peg's four parts), shared by the islands' figures and the bin bus's
    riders, which now wear their whole look. Seated, its legs fold into a
    lap and its body drops onto the chair, so its head stays under its
    desk's screen (port-54); walking, it waddles. Its lantern stands 0.3
    over its head, a fifth larger, so its state reads at island zoom. The
    close-up (`islesFigure.ts`) is the same bean about 1.45 tall with a
    face (eyes, blush, smile), hands, pebble feet, Town's hair styles,
    outfits and accessories, used by every place; Apartments' sleepers lay
    its head on the pillow, eyes closed; a carried agent's label shows the
    bean flat (`islesBeanAvatar.ts`). Town's own pixel art is unchanged:
    the beans read the same published look it does. Port-74, X36: the
    close-up's trouser legs fold into the bean's round bottom, on two tiny
    stub feet, as B draws it; its head and hair have more segments, so
    the flat-shaded islands' material shows no facets close up; a seated
    far bean drops 0.16, not 0.24, so its body shows over its desk.
- **Daylight and weather** follow Town's settings and published weather. At
  night windows light by Town's urgency order (D3).
- **As built (checkpoint 5: legible at every hour).** Owner review at night
  found the view too dark to read. The light on the islands never falls
  below a moonlit floor, about Town's dusk: below it, the ambient light
  turns toward a cool moonlight just far enough to reach it
  (`islesLighting.ts`), for every hour and every weather at full strength;
  day and dusk are unchanged. Labels keep their own dark backing. The World
  view's controls carry Town's sky menu, so Day, Dusk or Night is one press
  away, and the choice holds in both views.
- **As built (port commit 1: the prototype's scene base).** The owner
  chose to port the prototype's scene directly. The light is the
  prototype's sky keys by the hour (`islesAtmosphere.ts`): sun, sky and
  ground light, exposure, haze, the dome's colours and the sea's. Day, Dusk
  and Night show the prototype's hours (13.2, 19.0 and 22.6) for the same
  choice Town holds at 12, 18.9 and 23. Its night is a moonlit blue scene
  that stays readable, so the moonlit floor above is retired; the lighting
  test still checks every hour and weather keeps light on the islands.
  Islands are the prototype's superellipse slabs round their plots, with
  its grass texture, and sit as close to home as their slots allow; the
  camera frames the archipelago's or an island's box as its `fitView` does.
- **As built (port commit 2: the prototype's buildings).** Houses and
  towers are the prototype's `buildHouse` and `buildApartment` at half
  scale: a house is wider from three desks and deeper for each row of two,
  so a tab count within one size draws the same house; its roof is a tiled
  gable in the room's colour. The prototype's front windows and side
  windows are both drawn; a desk's light shows in the side window by its
  row, as before.
- **As built (owner try 4: desks face the street).** Every desk in a house
  or a tower turns round: its agent sits with its back to the street,
  between the street and its desk, and its monitor faces the street, so
  the camera looks over the agent's shoulder at its screen
  (`ISLES_SEAT_FACE`, `deskSpot`). The lit screen sits on the monitor's
  face. Desks stay fixed in their building when the camera turns: from the
  street side, the default view and any turn short of the back, the
  screens face the viewer; from behind the building you see their backs,
  as a room's furniture would show. A tower's agents become close-up
  figures once its front comes off close up, as a house's do.
- **As built (owner try 4: screens show the status).** A monitor is wide
  enough to read from the street (0.43 by 0.24 m). Far off, its screen is
  lit in its desk's mark colour (working, or what it needs). Close up,
  once the buildings open, the nearest 64 desks' screens show a face
  (`islesScreens.ts`): the shared mark's glyph and word for its agent's
  World status (`agentMarkKind`: offline, asks you, needs you, working,
  done or reviewed, idle, no signal; Town's fuel can while out of fuel)
  across the top in Town's colour, and the task its bubble reads under
  it; a desk no agent sits at shows its terminal's prompt. The faces come
  with the scene (`IslesScene.screens`, from `islesWorkOf`), drawn into
  one canvas atlas and one instanced draw, so the agent in front still
  hides part of its screen. A live terminal preview is not built.
- **As built (owner try 4: every desk named).** Close up, every desk
  carries a name plate with the name Town shows: its agent's while the
  agent sits there, else the desk's own (a plain shell, or an agent away
  needing you at reception or resting in the lounge). A plate that would
  cover a neighbour's stands one row down or up; where even that is
  crowded, it is compact, its name clipped to 72 pixels; never unnamed.
  In a tower an agent's pin stands at its desk, as its floor's plates do,
  since the floor above stands where a house's pin would.
- **As built (owner try 4: every tab and every terminal).** The World view
  projects the office with bounds that never fold
  (`ISLES_PRESENTATION_BOUNDS`): a room's desks are its terminals
  (`islesDeskUnits`, `IslesPlotLook.units`), a tab of three panes three
  desks side by side, each with its own screen; each agent sits at its own
  pane's desk, and a tab is named once, at its first desk. A tower adds a
  floor for every three desks; nothing shows "+N".
- **As built (owner try 4: roads).** Each island's roads are one
  connected graph (`islesStreets.ts`). On the home island the bus's ring
  road is drawn, and every east-west street runs on until it meets it: the
  avenue, the lane, a street in front of the civic row before the avenue,
  and a street ahead of each further row of rooms. A walk runs from every
  room's and place's door straight to the street ahead of it, and a path
  from the ring out onto the beach at the gate and at every landing.
  Another island keeps its plots' cell streets, with a walk from each
  door, and its gate's and landings' paths run from the nearest street
  through the bus's ring there (its stop, at the gate) onto the beach; its
  ring is not drawn, so its yard keeps its trees. Tested: one graph per
  island, every door, place and stop on it, every bridge reached, no road
  through a building.
- **As built (owner try 4: bridges).** A bridge stands as World publishes
  its host: broken, its middle gone between two splintered ends and its
  state in red over the gap (read from anywhere, as an island's name),
  while its building's reach (`shared/hostGrouping.ts`) is unavailable or
  offline or its machine is unavailable or disconnected; being built,
  planks across its middle third, while World is still reading the reach;
  else whole (`islesModel.ts` `spanOf`, `islesBridges.ts` `standing`).
- **As built (port 54: desk plates and the phone's close-up).** A desk's
  plate is no wider than its desk (96 pixels) and clips a long name with
  Town's ellipsis, its whole name on hover; the room's + stands on the
  ground before its door, after the desks, so no plate leaves its desk for
  it. The room in close-up (pressed or found) names its desks, its + and
  the agents at them from 20 pixels a unit, before any other building's
  label, and a house close-up opens its house however far a phone's free
  band sets the camera back (`islesStageTuning.ts` `islesOpensWithin`). On
  a phone a room's first press opens its close-up only; a second opens its
  Inspector, which would cover it.
- **As built (port 54 and 55: badges at desks).** An agent's badge is the
  one on its plate at its desk: its pin's mark (check, needs you, asks,
  fuel), and no lantern over its head where the pin carries that mark. A
  seated agent with a quest flies Town's pennant on its plate in the
  quest's status colour (`agentQuests.ts` `questMark`), working or not.
- **As built (port 54: screens).** A desk's monitor stands higher and
  larger (0.6 by 0.31 m, its middle 0.69 m over the floor), so its status
  band reads over a seated agent's head; the status word is drawn larger,
  the task under it on one line. Every desk of a room's close-up shows its
  screen (they read within 36 m, a phone's set-back close-up too, at most
  64), and an offline room's desks show the shared offline mark.
- **As built (port 54: only the room looked at, P1).** Desk plates, a
  room's + and unpinned agents' plates show only for the room looked at:
  the one pressed or found (or one of its desks or agents), else the house
  within 6 m of where the camera looks. Another room's plates never stand
  over its facade or over a place's sign; pinned agents still read
  everywhere.
- **As built (owner try 4, step 8: bus and bin as in Town).** Each shown
  island's stop has a sign by its gate (a pole and a plate in the bus's
  yellow) and a label, "Bin bus stop", with how many wait there; a press
  brings the camera to it and opens the bin, as a Town stop does, and those
  waiting are listed under it. The bus pressed on a trip stops where it is
  (`world.bin.pause`; nothing closes until it goes on, from the tray or as
  the tray closes); parked, it opens the bin. An agent's plate dragged onto
  a stop or the bin chip goes in the bin (`putInBin`, from the World view),
  as Town's carry does, and waits at its island's stop. Put in bin from an
  agent window, Put back from a rider's card or the tray, and the bus over
  the bridges were already shared. All of it goes through World's bin
  commands (`shared/bin.ts`).
- **As built (port 58: the bin on one island, phone chips).** A bin bus
  stop's label reads from any distance while someone waits there or an
  agent's plate is carried to the bin, so on a World of one island (whose
  stop stands on the far beach, off a close view) the waiting agent is
  seen and a drag has somewhere to drop it. This machine's rooms stay named
  from afar while the bin's tray or another place is open, not only with
  nothing pressed. The agent's peek offers Put in bin (its own action on
  the card shared with Town, kept out of Town's startup load).
  On a phone a bridge's state is a slim compact chip, so every island
  keeps the form its name has without it. A house lays its desks in rows
  by tab (`islesDeskGrid`): two lone desks to a row, but a tab of two or
  three terminals gets a row of its own, so an agent's shells stand beside
  its desk as one desk under one plate, never as a separate bench.
  A building before the room in focus (the keyboard's, a search's or the
  selected room) is not drawn, and its labels hide, so a close-up of the
  room is clear; one before something only hovered stays see-through. That
  holds close up, while the houses stand open: from farther out every
  building is drawn, so a room closed again, still World's selected one,
  leaves the town whole. A machine's core rooms stand after its TUI's in one stretch of the path:
  herdr-core numbers no room, so a core room's order in a merged building
  is its runtime's offset, never NaN among the TUI's numbers. Core rooms'
  plates carry no number for the same reason: core publishes none, and a
  number World made up would repeat the TUI's on one island and match no
  Herdr screen.
- **As built (port 59: the stop placed first, the bin in reach).** A stop
  where someone waits, or one a plate is carried to, is placed before every
  other label, so the reception's badges and the island's name at the same
  gate never take its place. While a plate is carried the bin's chip,
  otherwise held by the dock in this view, stands above the dock as a drop
  target in reach from any close-up, the island's stop in view or not.
- **As built (port 60: the run of rooms reads through).** On a desktop a
  numbered room's plate crowded past even its name alone (a tower's pins
  on one side, a bigger room's plate on the other) shows its number alone,
  where it stands or one label up or down, so Herdr's run 1, 2, 3 … reads
  through at the overview and the street zoom; its name returns where
  there is room. A phone keeps names alone until near.
- **As built (port 61: the bus drives; the stop names itself where it
  fits).** The home island's ring road is one way, so the World bin's
  trip (shared `busDrive.ts` timeline, the service's trip time) drives it
  once round from the terminus, by every stop it halts at and over the
  bridges to other islands' stops, and home. A stop beside the terminus is
  no longer a hop: the bus pulls away as the trip starts and is seen all
  the way round. On a phone's overview a stop where some wait is a small
  badge (the bus's mark and the count) at its gate, as reception's is; a
  room or place open close up names no stop among its chips (the bin's chip
  is the drop target there), while one chosen but seen from afar still
  does.
- **As built (port 62: the bus reads and is pressed; boarding at the
  stop).** A room the camera was brought to (pressed, selected or by a
  link) and looks at close up names no stop either. One riding still waits
  at its stop until the bus halts there (the timeline's halt, as the stage
  draws it): only then does it read "riding the bus" and leave the stop's
  count. While out, the bus carries a tag that follows it every frame,
  "Bus · 36 km/h" or "Bus · stopped", as Town's bus reads; pressed, it
  does as the bus does: stops it on its trip and opens the bin.
- **As built (port 63: the tray in step).** The bin's tray says "Waiting for
  the bus" for one riding until the bus the view draws (Town's or the
  World view's) has taken it at its stop, then "On the bus; closes at
  Apartments". The view drawing the bus tells the bin's store who it has
  yet to take (`setYet`); with no bus drawn, the tray reads as before.
- **As built (owner try 5, P0 1–4).** A desk whose tab no longer holds a
  terminal (its agent exited and the pane went) says "No terminal" on its
  screen, by Town's own rule (`spatial/press.ts` `townDeskEnded`), instead
  of offering a terminal it can't open. Put in bin is offered by one rule
  everywhere (`bin/putInBin.ts` `binnableAgent`: a live agent Herdr can
  act on, or a core agent, which asks first): the peek, the window menu,
  Board and the drop targets. A wheel or trackpad is read once for every
  spatial view (`spatial/wheel.ts`) over the view's whole area, overlays
  included: a pinch or a mouse notch zooms, eased in about the pointer
  within the camera's limits; two fingers pan; the page itself never
  zooms; a plain wheel over a panel that scrolls stays the panel's. Town
  reads it the same way. Escape goes back one level: an open peek or card
  closes first, then each level a press took the camera to (an island, a
  building, a desk), flying back to where it stood; with none left it does
  nothing. Escape typed in a text field or a terminal stays there, unless
  the field is in a layer of its own: Escape in the search the camera flew
  from closes the search first (`layerStack.ts` `escapeLayer`). A drag is
  `held`: it stays above whatever opens while it lasts, so Escape and Back
  end it before the building or selection under it. A bus
  stopped from the map stays stopped only while a tray is open: a page
  whose first read of the bin finds it stopped, with its tray shut (a
  reload), lets it go on, in every view (`bin/WorldBin.tsx`). After a
  close the camera keeps to what it was brought to (`useIslesFollow.ts`):
  while it still stands close up where it was flown, a building whose
  floors or place changed is framed again where it stands, a desk gone
  gives way to its building, and a room closed to its island; the
  buildings in front of the focus stay cut away. A camera the user moved
  is left alone. An Inspector window a building press opened is a level
  too, above the camera's: Escape closes it as its Close does, then goes
  back out of the building (`useIslesLevels.tsx`, the shell's
  `onCloseInspector`); a window closed by its own Close is no longer a
  level. Inspector windows opened any other way, in this view or another,
  keep their own Close.
- **As built (owner try 5, item 6: floors in Town's order).** A tower's
  floors are Town's rows of its room, from the top: Town's first row on
  the top floor, left to right, then down. A row is the desks Town puts
  side by side in that room on a screen of this size, pins first
  (`spatial/roomDesks.ts`, one placement for both views: Town's
  `layoutTown` and the World view's `townRoomRows`). A floor holds three
  desks, so a longer row goes over as few floors as hold it, split
  evenly (four as two and two). Adding a tab puts it at the end; closing
  one moves only the desks after it. The tower's furniture stands at the
  same spots as its agents (`deskSpot`), and its own pins in the close-up
  go before other places' names.
- **As built (owner try 5, item 7: a new agent walks from the
  University).** A start this page asked for, once World confirms it,
  plays Town's own arrival (`town/townArrivals.ts` `TownArrivals`: once
  per start in any view, one after another, never after a reload): the
  agent steps out of the University's door and walks to its office's
  door along the roads the view draws, the shortest way (`islesWalk.ts`:
  the streets, the walks from the doors, the ring, the gate's and
  landings' paths and the bridges), then sits at its desk. It walks at
  3 m/s, hurried to arrive within 9 s; on its way it is never a close-up.
  With calm or reduced motion it is at its desk at once
  (`useIslesArrivals.ts`, the stage's actors `setWalks`/`walk`).
- **As built (owner try 5, item 8: drag agents and desks).** An agent's or
  a free desk's plate is carried as Town carries them, with Town's own
  rules, labels and commands, now shared (`spatial/move/townDropRules.ts`:
  what a carry picks up, where it lands, the 450 ms rest that groups, the
  command a drop asks for; `spatial/officeIndex.ts` and
  `spatial/move/deskTeams.ts` index the office and teams for both views).
  An agent's plate onto another desk of its host moves the agent there; a
  desk's onto another room's house moves it, onto a desk of its own room
  reorders it, and rested on a desk groups it. The ghost says what the drop
  will do or why it can't; the drop runs through `townMoveActions.tsx`
  `runCarry`, with Town's confirmations. A drop over a house or desk is
  found as a press is (the plate under the pointer, else the stage's pick).
  An agent's plate onto the bin still puts it in the bin. A seated agent's
  desk has no plate of its own: its agent's Move moves it.
- **As built (port 64: a floor is a Town row; Escape from the map).** A
  tower is four flats wide (`ISLES_FLOOR_DESKS`, 3.8 m in its 4 m plot), so
  each floor holds one of Town's rows of the room, a longer row over as few
  floors as hold it; its door, step and canopy stand at its second flat. A
  phone frames a tower's walls with less sea either side, so its screens
  stay drawn, and the room's plates close up are placed in reading order
  (floor by floor on screen, left to right), so a crowded floor's plates
  take turns between their row and the next and all stay named. A camera
  level remembers the target it went to: a building pressed again is known
  by the top level, not by the focus a mouse press gives its label, so a
  building pressed on the map is a level Escape leaves, after its
  Inspector. While a spatial view is shown, a pinch anywhere on the page
  (over a card portaled outside the view, as the Town master's greeting
  is) never zooms the page.
- **As built (owner try 5, item 9: the desk popover).** Hovering an agent,
  its figure or a desk it sits at, shows its peek after a moment, and a
  press opens the agent as Town's tap does (`spatial/agentOpens.ts`: its
  Chat by default, by **Opening an agent shows**).
  The hover timing is Town's, now shared (`spatial/peek/usePeekHover.ts`:
  280 ms to show, sooner for the next agent, 320 ms to close unless the
  mouse is on the peek). A phone, without hover, shows the peek on a
  press. On the shared peek **Open chat** is the first button, its main way on,
  tinted as a primary action, and **Open terminal** the next; the Chat row
  at its foot moved up (a done agent's **Mark reviewed** stays there).
  A hover peek protects the projected hit area, its pick radius and the
  rendered nameplate, from the start of the hover and as it moves. The card
  re-places beside those bounds as the scene or card changes, or hides when
  no clear placement fits. A pointer press over either source area before
  placement catches up opens the agent.
  Shell and other card actions require their own deliberate activation
  (FM-1848-OPEN).
- **As built (owner try 5, item 10: the bus).** The bin bus is the
  prototype's double-decker at half scale, our own art, in Town's bus red
  (`islesBusMeshes.ts`): two decks under a cream band, a row of windows down
  each side on both decks, the windscreen, the upper front window and a
  destination board, headlamps and four wheels, 2.2 m long. Its tag
  stands over its roof, and a stop's plate is the same red.
- **As built (owner try 5, item 11: a stop at every corner).** Every street
  corner has a bin bus stop (`islesCornerStops.ts`): where a street meets
  or crosses another street or the ring road at an angle (the ring's own
  bends, a street running straight on and a door's walk are none), its
  sign on the corner's first verge clear of roads and buildings, none
  within 3 m of another or of the island's stop by the gate. A corner's
  stop is a sign and a drop target: an agent dropped on its plate goes in
  the bin, as on the gate's stop, and a press opens the bin. Those in the
  bin still wait at the gate's stop, where the bus halts. Its plate shows
  only while something is carried, so the map is not strewn with them.
- **As built (owner try 5, item 12: names on hover).** On the island view
  (its buildings read, no room or place open) only a building is named,
  and only while the pointer is over it or over someone in it
  (`islesLabels.ts` `islesVisibleLabels`, given the stage's or a label's
  hover by `IslesOverlay.tsx`), so no name stands over the town's
  animations. Still shown: the islands' names, the pins of agents that
  need you, a stop to drop on while carrying, the POST board, a bridge's
  state, a tagged truck, and what the keyboard, a search or World's
  selected room chose. Inside a room or an open place every plate stays
  on, and the overview of several islands is unchanged. A touch-only
  screen, which cannot hover, names a building once it is tapped
  (port-67, X20: it named them all before). Zoomed in to street level
  near a room with nothing pressed is still the island view (port-67,
  X20); only a room pressed, brought to or opened is inside it. The
  keyboard and screen-reader list still names every building.
- **As built (owner try 5, item 13: the dock).** A desktop's dock is
  zoom out and in, the turns, All, Next and More (`IslesDock.tsx`); More
  holds the lenses (Attention, Spend, Pull requests, the shown one
  checked), the sky (Your clock, its panel over the dock's end), the Town
  Master, the bin and the islands. A phone's rail is unchanged (try 3).
- **As built (owner try 5, item 14: room label marks).** What a room's
  label shows of its desks is a setting, Room labels show (Settings →
  Town & views): Needs you and done, the default, keeps only each desk's
  attention mark, red (blocked, a question, out of fuel) or green (done),
  so a label stays short and a calm room carries none; Every desk shows a
  mark for each desk, working and dark too. The marks are World's agent
  urgencies (`spatial/urgency.ts`); the rule is `spatial/roomMarks.ts`,
  stored in this browser's `officePreferences` (`roomMarks`). The World
  view's room labels follow it; a room's size for which plates read first
  stays its desk count. Town's plaque keeps its active count and its !N.
- **As built (port 65, from the judge's real-shape kit).** Names wait for a
  hover from the first view in, not only once buildings read big, and a
  hovered building is named from any distance (`islesLabels.ts`). A window
  opened for Chat that shows Terminal while the conversation opens does not
  give the terminal the keyboard, in every view (`worldTerminalTakesFocus`):
  Escape closes it instead of typing into the agent. In a tower a working
  agent's bubble stands under its plate, on the floor's slab, not over its
  monitor (`islesTargets.ts` `under`); no corner stop's sign stands within
  2.5 m in front of a building, before its desks (`islesCornerStops.ts`).
- **As built (port 66).** A new agent's walk keys the stage's scene
  (`islesSceneKey`), so a start confirmed while nothing else changed
  still walks; before, the stage kept the scene without it. A chat or
  terminal window a desk or agent press opened is an Escape level, as a
  building's window is (`IslesLayer.tsx`, `useIslesLevels.tsx`). In a
  tower a desk is a tab, as Town's is: its panes share its place as
  monitors side by side, each with its own screen, so a floor is always
  one Town row (`islesTowerCells`, `deskSpot`'s `monitor` and `desk`,
  X16, option b).
- **As built (port 67, the real shape).** Town lays a room of sixteen tabs
  out in rows of five on a desktop, so a floor holds a whole Town row of
  up to eight (Town's widest): up to four stand at the four flats' places,
  more share the floor evenly, their desks, windows and monitors narrower
  (`towerSlotX`, `towerFlat`). Tabs Town leaves out stand four a floor.
  Names (X20): street zoom near a room and a touch screen's island view
  wait for a hover or a tap, as item 12 asks (see item 12 above).
- **As built (owner try 6).**
  - Item 2: a building pressed is zoomed into, one Escape level, and
    opens no Inspector, on a phone or a desktop (`IslesLayer.tsx`
    `activate`).
  - Item 3: Turn left (its counter-clockwise icon, Q) turns the scene
    counter-clockwise on screen and Turn right clockwise, on the dock and
    the phone's rail (`IslesDock.tsx`, `IslesOverlay.tsx`).
  - Item 4: a plate pressed is held and, once it moves, carried
    (`useIslesCarry.ts` `IslesCarryState`); while either lasts no peek
    shows on hover and an open one closes (`useIslesPeek.ts` `held`), so
    nothing stands between the pointer and the drop.
  - Item 1: the lounge moves from the beach to each island's centre
    (`islesLounge.ts`): on the home island the Town centre square, its
    café stools, benches and fountain rim seated first, then standing
    round its edge; every other island keeps its middle spiral cell for a
    garden (a tree in a paved round, four benches), its rooms round it
    (`spatial/islands.ts` `plotsOf`, its coast round the garden too,
    `islandGroundRects`). A crowd past every spot starts round again.
  - Item 5: one put in the bin walks from its room's door along the drawn
    roads to its island's stop by the gate and waits there; the bus picks
    it up there (`useIslesBus.ts`, `islesBusMeshes.ts`). It walks once,
    when this page first shows it at the stop, by Town's rule
    (`townRiderFirstOuting`); with calm or reduced motion it stands there.
    A walk now joins the roads at the nearest point of the nearest road,
    not the nearest crossing, so no walk (a new agent's arrival too) cuts
    across another house (`islesWalk.ts` `islesWalkPath`). Since item 13
    the stop is the nearest by the roads, not the gate's (below).
  - Items 7 and 13: the bus parks at Apartments' door, its terminus, on
    the street before it (`islesBus.ts` `apartmentsHalt`); the Bus depot
    stands beside Apartments in the front row, its front in line with
    Apartments' on the same street, and the Post office takes its old
    place beside the Town hall (X27; `spatial/islands.ts`
    `ISLES_BUS_DEPOT`); the depot's art draws no bus of its own. Back
    from a trip, its riders step off in the order they got on and walk
    into the Apartments' door, the timeline keeping that walk's time at
    its end. There is one bus, so an island without Apartments sends its
    riders to the same door: the bus crosses the bridges and brings them
    home.
  - Item 13: a stop stands at every street corner and street end the bus
    reaches, besides the gate's, and one at Apartments' door
    (`islesCornerStops.ts` `islesStreetStops`), each with its halt on the
    road, its sign on the verge and a line along the verge, clear of the
    roads, the buildings and another island's garden; a corner with no
    room for its line has none. The bus drives the drawn roads (the home
    ring and streets, every island's streets and paths, the bridges; not
    the doors' walks), cut at every crossing and stop (`islesWalk.ts`
    `islesRoadGraph`); a stretch along a tower's wall, which the bus does
    not fit, is left out, and another island's undrawn ring joins its
    gate and landings round them; it brushes a house's wall by at most
    4 cm on another island's narrow streets. One put in the bin waits at
    the stop on its island nearest its room's door by walking distance
    (`islesBus.ts` `islesNearestStop`, `islesWalk.ts`
    `islesWalkDistances`); the bus halts at each stop where someone waits.
    Another island's garden lounge stands its crowd between the benches,
    clear of the streets round it.
  - Item 14: walkers go 1.2 m/s, never hurried past 2 m/s; the bus cruises
    at least 2.5 m/s (`islesWalk.ts`). No label or speed stands over the
    bus: with the pointer on it its card shows how many are aboard and a
    press on the card or the bus stops it and opens the bin
    (`IslesBusTag.tsx`). A new schedule eases the bus onto its new way
    from where it is shown, and it turns smoothly (`islesBusMeshes.ts`).
  - Item 8: the Observatory's dials stand centred however many show (at
    most three), and in the sky chart each harness's switch is centred on
    its own dial, in the first row it fits beside the others; those with
    no dial stand centred in rows below (`islesSkyline.tsx`
    `islesSkylineSwitches`), for any number of harnesses, on a desktop and
    a phone. The hours' scale is drawn under its bars across ±XS, marked
    at its ends and middle, where −24 h, −12 h and now stand.
  - Port-69, X28: on 8807 a tall room beside the Observatory covered the
    dome's right side, today's column and "now" with it, because the
    cutaway judged only the floor; it now also keeps the second level in
    sight across the chart's span (`upperWidth`), judged against rooms
    only, as the civic places stand where none covers it. On a phone the
    dials spread as wide as the hall's wall allows and each name sits
    centred on its own dial, wrapped to fit, the "Runs at once" board's
    name under them, clear of the rings; the phone names days by one
    letter, so a part day never crowds the one before.
  - Port-69, X32: a street meeting the ring at a flat coast or bending
    gently was no corner (30° was needed); a street now meets the ring
    at a corner at any real angle (6°) and bends at one from 15°.
  - Item 16 (owner approved; the owner binned FirstMate by accident and
    wondered where it went): a press on Put in bin, in every view, asks
    first for the Town master and any agent whose chat is open in that page
    ("Put FirstMate in the bin? It is the Town master. It closes when the
    bus comes back…", `bin/binConfirm.tsx`); any other goes in at once and
    a toast names it with its live countdown and Take out, the undo
    (`bin/putInBin.ts`, `bin/BinToastWhen.tsx`). A selection (Board's, a
    Town desk's agents) asks once. Needs you lists, in every browser and
    uncounted, each agent in the bin with its countdown, who put it in and
    Take out, then for an hour each one the bus closed: "FirstMate in Crew
    was closed by the bin at 04:21, put there by Mac, Safari"
    (`bin/NeedsYouBin.tsx`; the room is World's name for it when it went
    in, read by the service, `rpc/bin.ts`). History keeps the same record
    for good (`bin-close-core.ts`). Every place words it once
    (`bin/binWords.ts`). Port-71, X34: the finder shows an agent in the
    bin as "In the bin" (or "Leaving the bin"), not its runtime status
    (`worldCommandBox.tsx`), and a reader sees who put it in as the kind
    of device and browser alone (`shared/bin.ts` `binActorLabel`); the
    page's number stays in the record and the service journal. Port-72,
    X35: no toast when the agent's window is open in that page, as its
    own banner says the same and the toast covered it.
  - Port-70, X28: a room the cutaway cut kept its desks' screens, so a
    neighbour's "Terminal" drew over the sky chart's Sunday; a cut room
    now shows no screen or window light (`islesActors.ts`
    `islesDeskLights`). X29: a block's "older floors" plate is as wide as
    its words, which grow with it; an older floor's day wraps onto a
    second line rather than being cut; a desktop's lobby frames its gold
    side plates too (`islesApartments.tsx`). X32: a landing's path
    leaving the ring or a street is a corner, so the road down to the
    shore has its stop (`islesCornerStops.ts`).
  - Item 15 (owner approved): at 04:19 an agent the owner was talking to
    was binned on 8807, most likely by a drag that ended on a stop. A
    drop on a stop or the bin now counts only once the carry has rested
    there for `BIN_DROP_HOLD_MS` (600 ms): the target fills, then shows
    armed and the label turns from "Hold to put in the bin" to "Put in
    the bin"; let go sooner and nothing happens, in Town, Board and the
    World view alike (`bin/binDrop.ts` `binDropArmed`). The agent's
    window stays open on Put in bin and, in every view, says "In the
    bin", when it leaves and who put it in, with Take out of the bin
    (`bin/AgentBinNotice.tsx` in the shared window, `InspectorNotices.tsx`).
    Who put it in is what the service saw of the page's socket (its
    number and the kind of device and browser from its User-Agent,
    `server/src/service/browser-device.ts`), never what the page says; the
    tray, its results, the close's durable record (the effect's actor
    evidence) and a History entry per close name them
    (`bin-close-core.ts` `binCloseChange`, written in the intent's own
    write under a locally made World ID).
  - Item 9 (answer: "Top layers show the latest, as they are easily
    accessible"): the service gives each block's lobby its two newest
    move-in days with residents, newest first, each plate naming its real
    day (Today, Yesterday or "Wed 9 Dec"), so a floor is never an empty
    calendar day while thousands sleep; a block with one such day shows one
    (`shared/apartmentBlocks.ts`). Its Directory pages back to the oldest
    day, with no 20-page cap. Town and the World view stack the newest on
    top, older below, in the lobby and on the second level
    (`town/townApartmentsInside.ts`, `isles/islesApartments.tsx`); the
    World view grows the whole page above the roof, as Town does, its
    lobby keeping its two. While Apartments stands open the bus parked at
    its door is not drawn, so it never stands before the lobby
    (`islesBusMeshes.ts` `parkedHidden`).
  - X28: a phone's names are wider than its dials stand apart, so there
    they stand in one row in the dials' order, each run that would touch
    placed where its names stand nearest their dials (a name with room
    stays centred on its dial, as on a desktop), and a row wider than the
    board breaks into rows (`islesSkyline.tsx`). A phone's chart key
    wraps onto two lines over the board (`islesSkyBoard.tsx`), its Table,
    By role and What World can read stand a clear unit apart, and Back to
    the dome stands a row under the switches, clear of the dials and the
    hours.
  - Item 11: the lounge's benches face its middle (the fountain, a
    garden's tree), and each café table's stools stand side by side on its
    far side from the fountain, facing it across the table
    (`islesCivicArt.ts` `islesCafeStools`, shared by the art and the
    seats); the fountain's rim seats face out, their feet off the water.
    A resting agent's calm pin (the lounge's "z") is hushed on the island
    view until it or its building is hovered, as the buildings' names
    (`islesLabels.ts`); a pin that needs you always shows.
  - X25: one put in the bin walks from its room's door to its stop at
    walking pace, however far (`islesWalk.ts` `islesBinWalkMs`), not
    hurried into nine seconds, so it is seen on its way; while a trip is
    under way it arrives just before the bus halts there where it can
    without outpacing the bus (item 14). Under Calm or reduced motion it
    stands at the stop at once.
  - X30: a building pressed while another stands open replaces it on the
    Escape stack (`useIslesLevels.tsx`), so one Escape goes back to where
    the camera stood before the first.
  - Item 10 (P0): while a place is open, everything else visible stays
    live (`useIslesAim.ts` `islesPlaceTap`). A desk, an agent or a room's
    + peeks on hover and opens its window on a press, the place still
    open behind it; any other building, a stop or a truck closes the
    place first, so the camera never leaves one open behind it, and the
    building takes the place's level on the Escape stack. A press on
    the place itself, or on nothing, is the place's own. The stage's keys
    are unchanged.
  - Item 6: a desktop's lenses (Attention, Spend, Pull requests) stand on
    the summary card as one radio row (`IslesPhoneSummary.tsx`), out of
    the dock's More; the sky stays in More. L still steps them. A phone
    keeps them in its rail's Lenses and islands.
- **As built (port 57: a crowded close-up names every desk).** In the
  room close up, its agents' pins are placed after its desks' plates, so
  a wide named pin never takes a neighbour's plate. A pin then stands
  named where it is, leaning right (its mark still over the agent's head,
  its name beside it), or a row down or up; then the same with its name
  clipped; and only last its mark alone.
- **As built (port 56: paths and bridge states).** An island with no
  street (no room seen, as an unreachable machine's or an empty one's)
  walks its bridges' paths to its gate's bus stop, so no path ends in the
  middle of its grass. A bridge being built (World still reading its
  host's reach) carries "reading" on its planks in yellow, as a broken one
  carries its state on its gap in red. Both read from any distance, rank
  after the agents' pins and before every name, and step one label aside
  where a pin stands on their bridge, so a phone's overview still reads
  which bridge is down. The preview publishes Buildbox's reach as reading
  while its herdr-core connects.
- **As built (port 55: a tab's panes are one desk).** A tab's next pane
  on the same row (a house's two columns) or floor (a tower's three)
  stands beside the one before it as one desk: their desk tops are joined
  across the gap, each pane keeping its screen, and the tab's plate stands
  centred under them. A pane that starts a new row or floor stands alone.
- **As built (owner try 4, step 10: Herdr's room order).** Each island's
  houses stand along one path in the order World publishes its rooms
  (Herdr's workspace order, as Town and the finder read it): on the home
  island out west from the plaza along the avenue, then clockwise round
  the town (the row behind it west to east, down its east end, the row in
  front east to west, up its west end), each further ring the same a row
  further out; another island keeps its square spiral from its middle, one
  path too. A room's slot depends only on its place in that order, so a
  room added or closed moves only the rooms after it. Each house's plate
  carries its room's number as Herdr numbers its workspace; where even a
  name alone crowds, and on a phone's far plates, the name stands alone
  until the camera is near. The cross-view order test checks the World
  view's path and numbers against Town, Spaces and the CLI before and after
  a reorder through World and its undo.
- **As built (port, the home town).** The home island is laid out as the
  prototype's town at half scale rather than on the room spiral: the
  Town hall (scenery, not a place), the University, Post office and
  Library in the civic row behind the lane, the rooms' houses and the
  Warehouse either side of the plaza, and the bus depot (scenery),
  Apartments and Observatory in front of the avenue. The Library and University, which
  the prototype puts on other islands, join the civic row. Each civic
  building is the prototype's exterior on its footprint, so the places
  have room for their insides at the figures' scale. Other islands keep
  the spiral. An island's line counts World's published figures: its
  hosts' working agents and World's Needs you entries for its
  connections.
- **As built (port, the Library and the Post office).** Both open in the
  World view in place, as the prototype's `definePlace` builders draw
  them, and no longer switch to Town. The Library's reading room holds the
  host's readers at their projects' tables in the looks World published
  for their terminals, each with a card in front of what it reads; its
  upper level is the tower of shelves, a floor per case. The Post
  office's Agents window is Needs you: the questions agents asked and the
  agents blocked, the first three standing at the counter with their
  letters and a tag each whose card answers in Needs you. The prototype's
  Mail and Chats windows stand but say World reads no mail or chat, never
  a count. Every place now looks down at the prototype's pitch (0.42 rad)
  and frames each level where its `viewFor` does. A Library requested
  from another view still opens Town's, until that request reaches the
  World view.
- **As built (port, work bubbles).** Close up, each working agent has the
  prototype's bubble over its desk: its quest's current step as World's
  desk reads give it (the same read Town's step bubbles use), or else the
  task its runtime publishes. Not shown: the prototype's activity verb and
  minutes ("reading 1m"), which World does not publish per agent yet.
- **As built (port, Town hall; superseded by port 54's ruling).** The
  agent World publishes as the Town master sits at its desk, where World
  places it and Town shows it: where an agent stands is a World fact, so
  the World view puts it nowhere else. Pressing the Town centre opens it
  as before, held master or not (port 57, T2): the camera flies to the
  hall's steps, square on to its front, and the ring opens there (D7). Its
  Town master talks to the master (or offers Choose one), and with one held
  its **Town master's desk** row, only when chosen, takes the camera to
  its room's close-up and opens its peek there (its conversation, Open
  chat and the terminal); the ring's other actions stay in the top bar,
  the finder and the places. The preview scene publishes a Town master (its Studio
  checkout agent).
- **Flags read as flags.** A small plain plate on a thin pole read as a
  letter F from afar. The Town hall, the University and the gatehouses fly
  larger swallowtails; the Apartments fly none, as each harness's colour is
  already on its front.
- **As built (port, gatehouse size).** The gatehouse at each bridge's
  island end is as large as the prototype's arch (towers 2.3 m over the
  deck, was 1.7), so it reads as the island's front door beside its
  reception queue.
- **As built (port, colleges in the preview).** The preview scene
  publishes its machine's harnesses as World's `world.snapshot`
  `harnesses` does: three ready with skills and MCP servers in each state
  the prototype's racks light, one signed out and one not installed, so
  the University's second level has a floor per harness.
  The Bus depot still shows beside it, where World's town stands it.
- **As built (port, Warehouse floor).** A desktop's loading floor shows
  four repositories' storeys a page (was two), so every pull request's
  crate stands in its lane, as the prototype's one floor does; the crates
  stand larger on pallets mid-floor under their plaques, with yellow lane
  lines and brick courses on the back wall. Upstairs, each repository's rack
  carries its plaque (the floor's repository sign) and larger crates.
  The preview's closed Warehouse is aimed where the prototype's camera
  aims (its hall stands 0.85 m west of World's plot), so the Observatory's
  dome stands beside the doors, not in front of them.
- **As built (port, Shipyard cameras).** The harbour is seen as the
  prototype's: its first level looks down across the piers at the
  prototype's pitch (0.95), and a walked pier is seen low from its side
  (0.62), root to lighthouse with its boats whole in front and their tags,
  main's checks above the deck by the signal mast. Piers are longer (4.6 m)
  and 2.2 m apart, so a walked pier's boats stand clear of the next; their
  decks are boards across them in two tones over dark gaps, as the
  prototype's planks. The layout reserves the harbour's water as circles
  along the quay. The preview's closed Shipyard (`view=place:shipyard`,
  the prototype's `view=yard`) looks down from off the pier heads, 17 m
  out: the island and the harbour master's hut on the left, the quay
  across the top and the piers coming toward the camera with their ships,
  the bridge beyond them out of frame. The harbour master's hut (a plank
  cabin on piles with a red gable roof) stands beside the quay's root on
  the side away from the piers, and the Shipyard's label carries the
  prototype's yard line, "N piers · N waiting to ship", counting every
  project's merged pull requests waiting to ship.
- **As built (port, tighter cluster).** Islands stand two metres of water
  apart (was four), measured between the coasts drawn, not the circles
  round them: the layout and the views share one coastline
  (`spatial/islandCoast.ts`), so a squarish town's neighbours stand close
  to its sides and bridges are short stubs. The overview frames the coasts
  too, so the archipelago fills the frame, as the prototype's cluster does. The harbour's water off the home
  shore is reserved in the layout, so no island lands on the quay or its
  piers. Not yet: the prototype's street life (figures walking, café
  tables, a parked truck); World places figures and never walks them.
- **As built (port, small islands).** A one-room island is little more
  than its cell (the least radius 6 → 5.4 m, the smallest that still seats
  its reception, queue and lounge clear of every bridge), and Pi lab reads
  as the prototype's: a small island holding its house, named with its
  state.
- **As built (port, island framings).** An island is framed as the
  prototype's `islandView` frames it: its drawn coast and a 2 m margin at
  the island pitch, with room above for its name, and a landscape screen
  keeps the tool bar's 76 px free. The label room is 9 m, less than the
  archipelago's 13, so each island takes the share of the frame it takes in
  the prototype (Studio most of it, Pi lab about two fifths), with its
  neighbours' shores at the edges. The preview's island links start from
  the prototype's turn (0.62 rad), so the streets run across on a slant;
  the island chooser keeps the camera's turn.
- **As built (port, gates and outer islands).** Each bridge's gate is the
  prototype's gatehouse at the island end, labelled "<island> connection"
  with its state beside it; its bar still shows the gate open, half or
  closed. Outer islands carry the prototype's yard: round trees, a water
  tower, a shed and crates. Not changed: an island's size, which the shared
  layout sets for Town and World alike. The reception's queue lines up on
  the bridge's deck into the gate, beside the bus's path and inside the
  rails, as many as the deck holds; the rest wait on the beach past the
  pavilion as before. Town's queue order and bounds are unchanged.
- **As built (port, materials).** The prototype's textures are drawn as
  geometry, as the kit has no textures: plank floors in the Library, the
  Observatory and the Post office (its picture shows planks, though the
  review asked for tiles), brick courses on the Post office's front and
  counter walls, and its green POST OFFICE band in cream letters. Inside an
  open place, lamps and the kept building's windows glow at night as the
  island's windows do.
- **As built (port, the phone).** A phone keeps World's usual frame
  (D14): its controls are Town's camera rail down the right side, not the
  prototype's bar along the bottom; the start frames most of the archipelago's width,
  so the cluster shows rather than the home island alone. An open place
  holds the Town Master's greeting until it closes, as any window does.
  Kept: the greeting still opens once per visit on the world screen (its
  back arrow closes it, and **Show this on start** turns it off), since it
  is how World tells what is new.
- **As built (port, the phone's card and tray).** As the prototype's phone,
  the world screen keeps a card at the top (Herdr World, its agents and
  islands, and Busy, Needs you, Review and Quiet) and a tray at the bottom
  ("N need you", what is to review and who is working, then the first
  question or blocked agent). Every figure is World's: the published status
  counts, its one Needs you set and the same list Needs you shows. Pressing
  the tray, or its item, opens Needs you there. Both step aside while a
  place is open. The islands frame in the band between the card and the
  tray and left of the camera rail, which stands in that band at the right
  edge, so neither covers it (D14); an open place is drawn a little
  smaller than the width the rail leaves, as a desktop's clears its panel,
  and the rail drops Frame all islands there (the path's World does it),
  so it keeps one column. A room's close-up, or a target the keyboard
  reached, stands in that width too. A plate framed too small for its words keeps its
  name whole: a college's name sets smaller and closer, the concierge's
  plate shows its name alone. An island's name at the screen's edge steps
  back in. The rail's rows are
  measured from its band on every resize and every move of the card,
  the place's search or the tray, so a live switch between Zen and the bars
  lays it out again; its own menu (lenses, Next, the Town Master, the bin
  and the islands) is "Lenses and islands", apart from World's More
  options under it. A desktop
  keeps the same card at the top left, as the prototype's does, in Town's
  board slot with the Town Master's figure beside it; it has no tray, and
  the islands frame over the whole stage. The card's chevron folds its
  counts for the page.
- **As built (the prototype's frame).** The view's frame is the
  prototype's, under World's own bar. A glass dock at the bottom centre
  holds the prototype's two lenses, Town and Spend (each with its icon and
  name, the chosen one a light pill), the time of day by name, turn left
  and right, All and Next. On a desktop the top right holds
  Find or act (World's one search, ⌘K), chimes on this device, Spec (Help at
  this view: what each element shows) and Needs you with its count, which
  opens World's Needs you list. What World offers beyond the prototype's
  frame folds into the dock's More: World's Pull requests lens, zoom in and
  out, the Town Master (its
  greeting, which now opens at the World card), the bin (its count and the
  bus's time) and every island. World's edge tab, bus pill and Town Master
  portrait do not show in this view; the Bus depot's sign carries the bin's
  count, as the prototype's does, and pressing the depot still opens the
  bin. A phone has no dock and no top right: World's bars carry search and
  Needs you, and the camera rail (D14) holds what the dock does.
  Its tray is the prototype's sheet head: "N need you", what is to review
  and at work, and the prototype's All · Asks · Done filter over World's
  one Needs you list (the questions, the finished work to review), its
  first item under it; the tray still opens Needs you. The rail clears the
  tray at the tray's measured height, whether it lists what needs you or
  says nothing does. An open place keeps
  the whole frame, as the prototype's does: the top right, the whole dock
  (on a phone the whole rail) and, on a phone, the tray (only the World card gives the top to the
  place's path). Its path closes it (the World crumb), and its back
  button and Escape step out a level at a time; there is no close of its
  own over the stage. The dock's All, Next and an island
  leave the place first, as the prototype's do; its lenses, sky and turns
  keep it open. The stage's keys are unchanged while a place is open.
- **As built (the prototype's camera).** An open place is framed as the
  prototype frames it for its whole window: as much closer as World's own
  frame takes of the window's height, and on a desktop centred in the
  prototype's free area (`freeArea`): left of an open card by half the
  card's width and a 32 px gap, and 38 px up for the dock's 76. On a
  phone it is centred in the band its path and search leave above the
  tray and a card's sheet; as the prototype's phone `freeArea`, this
  moves the centre only. Its
  framings are the prototype's `viewFor`, except where World's building
  holds less (the dome, 23.5 not 25, for fewer harnesses; the
  harbour fills the frame with its piers). A college's floor is framed
  close beside its card, a walked pier whole from its root to its
  lighthouse at the prototype's pitch, and the sky chart and the counter clear of the dock. The
  closed Library, Post office and Shipyard take in the steps, the roof's
  envelope and the yard as the prototype's do; the closed Warehouse is
  seen from its front, turned a little so the dome stands to its right,
  and the closed Shipyard shows its whole yard. The Apartments' lobby is
  centred on its controls, so the complex spans the window; the hiring
  hall is centred on its slots, its width kept so its edge profiles stay
  on screen. A phone's colleges stand far enough back that the
  whole tower, clock to hall floor, fits between the search and the bar.
- **As built (the desktop's map and controls).** One card at the bottom left
  (`isles/IslesDock.tsx`) holds the minimap (`isles/IslesMinimap.tsx`) over
  the camera's controls, which were a bar at the bottom centre; the shared
  card now stands there alone. It stays whatever is open, where the
  prototype's went while a place was. The map shows each shown island's coast,
  name and buildings (amber: an agent inside needs you), the bridges (an
  offline machine's island and bridge dashed), a dot where each thing that
  needs you stands, the yard's other trucks, the bin bus while it is out, and
  what the camera shows, cut at the map's edge. A press flies there from the
  camera's turn and pitch; a drag moves it along at its distance. An open
  room stays open, as when the stage itself is dragged; a civic building
  closes first, as for All and Next. It is drawn from what the stage draws, so
  it adds no fact of its own; the islands list and keys still reach every
  island. A lens's legend stands above it. A phone keeps its rail, with no map.
  The card, a phone's rail and the top right follow the page's theme: Town's
  glass tokens (`town/townOverlay.css`) in the dark one, light glass in the
  light one.
- **As built (port, the open place's chrome).** In the World view an open
  place's path is the prototype's wooden breadcrumb: a dark wood pill, cream
  steps, the current one in gold and a round back button with its return
  arrow; Town's shared path keeps its own look. While it shows, the Town
  Master's figure steps aside, as the prototype shows none there. The
  Library's reading room carries the prototype's bar, a wooden board named
  Library with All shelves, Past readers and Made by agents; Made by agents
  lists the newest things on World's artefact shelf, the shelf Town's
  Library reads. A place's action on the path is a gold pill (the
  Apartments' Resume agents), and a desktop's older floors carry "▾ Back
  to the complex" beside the grown block's Directory; a desktop's walked
  pier "▾ Back to the harbour" on the beach by its root, and the harbour's
  "+ Another repository…" is the prototype's brown pill. The sky chart
  carries the prototype's "Stars by" board: Day, or its stars gathered by
  agent, project or room into named constellations from the service's run
  groups (one naming rule with Town's week board), with Table, By role and
  What World can read cards; the Warehouse's filter board is wood. The
  per-place search field is built (see "place search").
- **As built (port, the status chips).** Beside the attention pins (!, ?,
  ✓, fuel), the World view raises the prototype's calm chips from World's
  facts: the held Town master's ★, ~ for an agent with no signal or on an
  offline machine, z for an idle one. They give way to the islands' and
  places' names and stay off the minimap, which marks what wants you (a dot that would
  cover another steps aside, so two agents side by side show two). A
  truck that wants you (ready or in your review, green; failing, red with
  ✕) is tagged with its number from any distance, the whole world's zoom
  included; the rest are named only close up. While something waits on
  you, the Post office's label is the prototype's red POST board, its
  counts by kind in glyphs (?, !, ✓, ✉) from the counts Town's sign
  reads; it too reads from any distance.
- **As built (port 30).** Lawn flowers are the prototype's single small
  heads in its five pale colours; lamp globes are its cream by day (the
  glow shader gives parts in the lamps' colour their own day and night);
  the Post office's gable and inside wall carry its envelope clock; an
  island's name that would sit under the stats card stands just beside it.
  The Warehouse docks its pull request at the right as the prototype's
  panel: a truck tile in the bay's colour, the bay under the title,
  World's words for the bay across the card and its actions in view. A
  college's docked panel has the harness tile, what the college holds,
  its state and host on a bar, the rooms' names and one short fact a row.
  A bridge has the prototype's lamp posts along both rails, about one
  every 2.25 m, lit as its outer lanes' runtimes are; a ready lane's lamp
  is the teal of its dot in the island's label.
  A place's search field stands below every row of the path (measured, so
  a phone's picker and away rows stay clear); the Library's stands in its
  bar between its name and its buttons on a desktop, as the prototype's
  (`InPlaceSearchSpec.inPlace`, a label's `search`). The Apartments'
  resident tags are a third of a storey tall and their type, the
  residents board's and the concierge's scale with them up to the
  prototype's sizes.
- **As built (port 32).** At night each street lamp casts the prototype's
  warm pool of light and each lit bridge lamp a teal one (its additive
  glow sprites, at half scale), drawn as one additive point cloud per
  island and one for the bridges, on the prototype's night curve
  (`islesHalos.ts`). The sky chart's disc and stars are unlit (the kit's
  `flat` paint, drawn by the glow material in its own colour, a little
  brighter at night), so they read as the prototype's by day and night.
  A signed-out college carries a "Log in" plate across its floor that
  opens its panel, and while World's read of the host is stale every floor
  carries a "Stale" plate with the read's age. The Library's reader cards
  are edged in their harness's colour with the prototype's chip pills, its
  bar's field carries the prototype's words, and the hiring hall's role
  cards are the prototype's height.
- **As built (port 33).** The Apartments' residents board is as tall as
  its rows, hung from under the ceiling with its foot above the
  concierge's head (higher on a phone, whose camera stands closer), and
  the concierge's plate sizes its words by its width as well as its
  height. Resident tags are two fifths of a storey; their times, the
  harness cards' lines and a desktop's college plaque lines read at their
  card's size rather than the browser's smaller one; the harness cards
  are a little wider and keep each line on one line.
- **As built (port, place search).** Apartments, the harbour, the
  Observatory, the University, the Post office and the Library carry the
  prototype's search field under the path (`spatial/InPlaceSearch.tsx`,
  one shared component, loaded when a place first has one; a place sets
  `InPlaceNav.search` with its prototype placeholder). It lists the place's
  own things as they are typed, from two letters, at most eight: without a
  `find` of its own, the place's controls on its first level and the one
  shown, by name and card title. Arrow keys move, Enter or a press goes to
  one as pressing it would, × and Escape (a layer while it holds words)
  clear it; with nothing here it says so and offers "Search all of World",
  which opens One search with the same words (`openCommandBox({ query })`).
  The Warehouse keeps its filter board's Search instead of a second field.
- **As built (port, shelf plaques).** A Library shelf's plaque is the
  prototype's two lines, its kind and count over the file's name.
- **As built (port, rugs).** A room's rug is a soft pastel in the room's
  hue at the prototype's lightness, no longer darkened toward the wood.
- **As built (port, a card's foot).** A card beside its object stops
  above the controls' band at the stage's foot, however tall its content.
- **As built (port, the docked card upstairs).** Going up to Merged this
  week keeps the docked pull request's card open beside the merged days,
  as the prototype keeps its card over the aisles.
- **As built (port, the Library's host chooser).** The Library's path
  names the host it reads in its Host chooser even when it is the only
  one, as the prototype's does; World's label, with no "this machine"
  added in the view.
- **As built (port, the University's college chooser).** The colleges'
  level carries the prototype's "All colleges" chooser in the path; a
  college frames its floor, as its plaque does, and All colleges the tower.
- **As built (port, the Apartments' block chooser).** A block's older
  floors carry the prototype's Block chooser in the path ("Claude Code ·
  65 ▾"); choosing another block opens its older floors in their place.
  A desktop's older floors carry "Search everyone" left of the Directory,
  the concierge's search, as "▾ Back to the complex" stands on its right.
- **As built (port, street lamps).** The home town's avenue and lane are
  lit along their length, a globe lamp every few metres on alternate
  sides, as the prototype's night town is.
- **As built (port, merged rows).** A merged day's rows on the
  Warehouse's upper floor are paper labels, as the loading floor's are.
- **As built (port, labels and furniture).** No label is placed under the
  view's own furniture (its summary card, map corner, controls and the
  Town Master's figure), so an island's name clears the stats card, as
  the prototype's does.
- **As built (port, the docked pull request).** A pull request docked in
  the Warehouse opens with its details shown, as the prototype's card
  does: readiness, checks on its head, reviews, then its actions (the
  shared card's `detailed`; Town's Warehouse, the same place, shows the
  same).
- **As built (port, the phone's path).** On a phone the path's slot
  (Apartments' away line with Resume agents, a block chooser) takes its own
  wooden row under the breadcrumb, as the prototype's does, so its words
  never wrap over the steps.
- **As built (port, the Library's stone and shingles).** The Library's
  front is laid in the prototype's stone blocks (islesKit.ts `courses`, at
  a stone's size), and its roof in courses of teal shingles, each course's
  joints offset from the one above. The Apartments' fronts are the
  prototype's sandstone blocks, and each block's pilasters its harness's
  pale tint (the full colour stays on its lintel and cornice). Windows
  are the prototype's blue-grey glass by day and amber at night: the glow
  material's day colour is blue enough that the window colour multiplies
  to glass, and its night colour to amber.
- **As built (port, floors).** The Library's reading room and the Post
  office have the prototype's parquet: short boards in offset rows, each
  its own shade of the wood (islesKit.ts `parquet`); the Library's has its
  herringbone band along the front (`herringbone`).
- **As built (port, lamps and lawns).** Street lamps are the prototype's:
  a globe on a black pole. The lawns carry few bushes and many clumps of
  bright flowers, as the prototype's do, and their sandy rims are set
  with grey boulders. The square has the prototype's café on its rear
  left, a kiosk with a striped awning beside its tables; it carries no
  "N resting" label, as World seats quiet agents in each island's lounge,
  not at its tables. A sailboat or two (the prototype's `mkSailboat`)
  sits at sea off each island, away from its bridges and landings.
- **As built (port, card text).** The places' cards and tags (the
  Library's readers, the residents, the harness gauges, the profiles and
  colleges) size their words to the card, up to the prototype's sizes and
  never below the earlier ones, so a desktop reads them as the prototype
  does and a phone's smaller cards keep their words inside; a desktop's
  Library case headers are a size larger.
- **As built (port, the place labels).** The Observatory's label carries
  the 5-hour window nearest its limit ("5 h 62% used", "5 h limit"), from
  the read Town's sign shows; the Bus depot is named and opens the bin, as
  the bus pill does. The plaza keeps World's name, Town centre.
- **As built (port, the signs).** The civic signs are lettered in the
  prototype's faces: WAREHOUSE and BUS in bold sans, POST OFFICE in spaced
  capitals, LIBRARY and APARTMENTS in a spaced serif. Each face is drawn
  once on a canvas and read back as blocks (28 to a capital's height, so
  the face holds close up), so a sign stays part of its
  building's geometry (it fades and cuts with it); without a canvas the
  block letters stand. The signs inside the open Warehouse and Post office
  are lettered in the same faces.
- **As built (port, the Shipyard's lettering).** The harbour's pier
  boards are the prototype's cream cards edged in the repository's colour,
  with a dark "Walk the pier" button (a phone's keep the name and the
  button); a walked pier's cards are a sans face, a bold title over a
  muted line, dark glass with a left edge in the card's tone; "▾ Back to
  the harbour" is a brown pill with gold words. Ships' hulls keep their
  repository's colour, the one the Warehouse's crates wear.
- **As built (port, the work bubbles).** A working agent's bubble is the
  prototype's: an icon tile for its quest's source (checklist, plan, goal,
  loop; a hammer for the runtime's task), the step in bold and a status
  line, the quest's progress as Town's pennant words it or the agent's
  state word. World publishes no activity verb ("reading", "testing"), so
  the line says what World knows. As the prototype's, a desk's bubble leans
  away from its room's middle (left of a desk on the left, right of one on
  the right), so two working neighbours' bubbles stand apart, and back in
  where it would cross the stage's edge. Bubbles on one row are laid out
  together at their measured widths (`islesBubbles.ts`): one brought in at
  the edge pushes its neighbour aside, never over its words. Then each
  steps up, down or a little sideways off the other labels (desk names,
  room chips) and the bubbles above it; where no place is clear it takes
  the one that covers least.
- **As built (port, the detail panels).** The World view's open place's
  card and sheet and its peeks (an agent's, a truck's pull request, a
  rider's) are the prototype's light glass with dark ink and a large
  title; their shared bodies follow through World's light tokens, and an
  agent's terminal screen stays dark. Town's panels keep their own look.
- **As built (port, the sky chart and two framings).** The sky chart
  spreads the week's runs by the day they started and joins the runs of one
  pull request with a line, labelling the five pull requests that read most
  "#N · tokens", as the prototype's chart does. Its heights use the week's
  own range of tokens, so a week of large runs fills the sky as a week of
  small ones does. Not built: the prototype's "Stars by Day / Agent /
  Project / Room" bar, since World has no regrouping of the chart yet; its
  live runs' agent names. The Observatory and University closed framings
  stand farther back and aim higher than the prototype's, as their towers
  stand taller here, so the dome and the clock stay in the frame.
- **As built (port, the Shipyard).** The harbour follows the prototype's:
  the piers leave the quay side by side and parallel, each a long plank
  deck on piles with a red-and-white lighthouse lit by main's checks and a
  sailing boat per release in the project's colour; the camera stands
  inland and looks out to sea over them, with each project's card beside
  its lighthouse. Walking a pier frames it from root to lighthouse.
  A walked pier stands alone, as the prototype's does: the harbour draws
  it without its neighbours and their boats until it is left
  (`IslesInPlaceDrawing.pier`, `IslesDelivery.walk`). Differences kept: the
  piers leave a quay off the home beach rather than the yard island's shore
  (World has no yard island); boats are the releases the Shipyard lists,
  three to a pier.
- **As built (port, the Warehouse).** On a desktop the Warehouse opens as
  the prototype's loading floor: crates by bay on pallets, a card per bay
  on the plinth, the filter board docked under the location path as the
  prototype's is (a label's `dock`), clear of the back wall; upstairs a racked
  aisle per repository and the merged-this-week shelf. The shared place
  still pages its pull requests by repository (two storeys at a time, two
  rows a bay each); this view only places them by bay, each row striped in
  its repository's colour. Differences kept: the cards are the shared
  rows (title, author and age) rather than the prototype's longer lines;
  the open day's list stands in front of the shelf; the WAREHOUSE sign
  rides the second floor, as the roof lifts away; a phone keeps its stacked
  layout.
- **As built (port, the Apartments).** The Apartments open as the
  prototype's building: lobby and blocks at the prototype's measures, three
  flats a floor (the service is asked for three residents a floor), the
  residents asleep in their published looks, each flat tagged with its
  resident's name and time. Differences kept: on the second level the
  other blocks' plates stand in a column beside the grown tower rather
  than over their own roofs, so the tower frames close; on later directory
  pages the block's own two floors still show the first page's days; the
  away line and the search everyone board stay in the shared place's
  controls (the concierge and the path) rather than boards over the roof.
- **As built (port, the University).** The University opens in place as
  the prototype's hiring hall and colleges instead of a "coming soon"
  card. The hall shows World's saved agent profiles (eight on a desktop,
  two on a phone, the rest reached through the profile editor), each
  figure in its profile's look; Hire opens World's launcher with that
  profile chosen, so hiring goes through the launcher's own room and host
  choice; a profile World would refuse says why (`hireWarning`). The
  colleges are World's published harnesses on the University's host, read
  as Town's University reads them (colleges.ts): a floor per installed
  harness, open, signed out or stale, and one boarded band for the rest.
  Each floor's Library holds a book per skill, its Laboratory a rack per
  MCP server lit by the server's state, and its Lecture hall a board of
  the models or efforts World's harness registry maps, with its saved
  agents seated and + New agent at the lectern. A college's plaque frames
  its floor and opens Town's panel for that harness (state, skills with
  who uses them and Copy to…, MCP servers with their states and Add
  server…, models and permission modes, saved agents with Edit and Hire);
  each room opens the same panel at its part. The panel docks at the
  stage's right, full height, one compact row per skill, server (with its
  state light) and saved agent, so a college reads whole at 1440 × 900;
  the floor is framed in the room left of it. On a phone the whole tower
  fits between the path and the bar, each plaque against its floor's left
  wall. The colleges' chooser and search field are built (the college
  chooser entry below).
- **As built (port, the Observatory).** The Observatory opens in place as
  the prototype's dome and sky chart instead of switching to Town's. Its
  gauges are the shared model's (the dome gauges move from Town's inside
  model to `places/observatory/model.ts`), at most three on the wall, read
  ones first; its agents are those World publishes at work on each
  harness. The sky chart shows one star per run of the week's read. The
  prototype's regrouping by agent, project and room is not built yet; its
  Table card lists the heaviest runs. Its runs-at-once skyline stands
  under the horizon: per hour of the last 24, the most runs going at once
  on one harness, stacked building, checking and other, from World's run
  read (`runs.at_once`), with −24 h, −12 h and now marks and a switch per
  harness (per-browser presentation). The
  chart stands in front of the tower's dome, where the prototype hides the
  tower instead.
- **As built (port commit 4: night and phone).** Streets take the
  prototype's pale cobble, so they read light by day and under the night's
  lamps; a phone's overview looks down at the prototype's 1.08 rad. The
  preview scene gains the parity links the screen list asks for: a room's
  street (`view=close:<room>`), a closed place (`view=place:<id>`, the
  prototype's `viewFor(place, 1)` at half scale) and an open one
  (`inside=<id>&level=<n>`). Differences kept: the phone's view controls
  stay the shell's vertical stack, as Town's; a closed place's low framing
  can be hidden by the building in front of it, where the prototype's
  streets leave it clear.
- **As built (port commit 3: labels and camera).** Labels take the
  prototype's styles: islands as its districts (name in spaced capitals,
  runtimes, a status line from the agents World places there and the
  machine's state), rooms as light plates with a dot a desk, or past five a
  dot and count per state (`isles/islesDots.ts`), so the name stays whole
  (where a big
  room's dots would cover another label its name stands alone, as it is
  or one label up or down, so a crowded island still names it; once the
  houses read every room's plate is placed before its island's name, which
  steps beside whatever plate or furniture stands where it would, so no
  room, the tall tower of a big room least of all, loses its name to the
  island's from any turn; decided on 2026-12-10 after a phone try where no
  room had a name: this machine's island names its rooms from the first
  view too, the biggest first, after the pins that need you, and an island
  pressed names its rooms from any distance before every pin, the biggest
  first, as many as fit, the rest one zoom in or through the search; the
  label the keyboard is on steps out from under the view's furniture;
  decided on 2026-12-11 after the real data still left the focused,
  biggest room unnamed on a phone: on each named island the room Herdr's
  focused pane is in and its biggest room are placed before every other
  label, pins included, so no smaller room or pin takes their place; and
  the room the keyboard or a search reached hides the labels behind it,
  as an open house does, its houses open or not; and after port reviews
  49 to 52, every island is named, full where it fits and compact
  otherwise, never over another island's buildings or built middle (its
  beach, the sea and bridges between close islands stay free): each first
  tries its full label in place; those left take their compact name,
  keeping its status words (needs you, degraded, offline) without its dots
  or busy count, in place or walked onto the sea just off their own beach;
  only once every island is named does a compact one take its walked full
  label, in room no other island's name needs, so one island's fuller
  label never costs another its name or its place; and an island still
  unnamed insists on its compact name on its own island; a phone's
  overview leaves room between the islands and the rail),
  civic places
  with their icons, pins compact from afar and named close up, and every
  other agent named at its desk once the houses open. Close up a house
  opens as the prototype's: its roof lifts, its walls drop to a fifth and
  its facade comes off; a tower loses its front. A room's close-up is the
  prototype's `focusOnHouse` at half scale, and the nearest zoom is its
  6.5 units; a tower's is square on and low, close enough that its floors
  fill the frame's height (its width on a narrow screen), and an outer
  island's yard keeps clear between a tower and that camera. Differences from the prototype: the island line says "this
  machine" for the home island and nothing for another (World publishes
  no transport word yet); a tower's floors do not part; roofs lift by the
  camera's distance, not by the focused house.
- **As built (fidelity 3: the prototype's exterior).** Civic places stand
  as the prototype's silhouettes and houses carry windows and doors; each
  island has paving, paths to its gate and landings, lamps, bushes, flowers
  and shore rocks, and the sea draws shallows and foam round its shore
  from one distance-to-shore texture built per layout, one read a pixel
  however many islands there are.
  Windows and lamps are unlit glow, glass by day and lit toward night, one
  more draw call per island. The haze is the prototype's fog at the
  camera's distance; High adds its bloom, which only the night lights
  reach, so by day the stage skips its passes.
- **As built (review of fidelity 3).** As a place opens the haze draws
  back, so an open place and the town round it stand clear in any weather.
  The sea is the prototype's water shader on one unlit plane: each shore's
  shallow colour fades into the deep across a 7 m pale halo, with shimmer,
  sky at a grazing angle, foam bands and glints, in the prototype's day,
  dusk and night colours by how far the lights have come on. Night lights
  go past white so the bloom haloes them. Streets run round every plot
  with grass between the pads; the Apartments' long block covers two plots
  (`spatial/islands.ts` `span`), and the Warehouse's plate is lettered.
  Place names read at an island's framing; from the overview each island's
  name stands for them, and a label moves at most one label or hides.

### D9. The bin and its bus

- **Deadline.** The World view displays the published close deadline and fits
  its bus's drive into the published trip, whatever its own path's length, as
  Town does. It never measures or publishes a route.
- **Stops and riders.** Each island has a stop by its reception. The bus
  calls at stops with riders and goes to the Apartments, the deadline's
  anchor, where riders close. **Put back**, the bin's control, returns an
  agent to its desk before dispatch.
- **Where an agent was binned.** Binning from the World view records the view
  as `world`: a new `BinView` value in `shared/bin.ts` and
  `server/src/world/bin.ts`, which is this change's only shared and service
  edit. It records no drop stop.
- **Dropping on a stop** is not offered in the first version.
- **No change to how World times the bus.** The deadline and its route
  measure stay exactly as `bin-bus-route` defines them. The World view only
  shows what is published. Until a Town browser measures a route, World
  already uses `BIN_BUS_ROUTE_M` (500 m), so the countdown is always defined.
- **As built (checkpoint 5: the bus).**
  - **Roads.** Each island has a ring road inside its beach, round its
    plots and its lounge (in the island's centre since owner try 6); each
    bridge joins the rings of the islands it links. The bus never crosses
    a plot, the reception, its queue or the lounge (tested for 1 to 31
    hosts).
  - **Stops.** Each island's stop is on its ring at its gate, beside the
    reception; those waiting stand just outside the ring on the gate's far
    side, at most four, the rest listed. The terminus was on the home
    island's ring by Apartments; since owner try 6 it is the Bus depot's
    bay.
  - **Drive.** The shared timeline (`spatial/busDrive.ts`), now straight
    lengths and turns of any angle, with Town's results unchanged, is
    fitted into the published trip as Town fits it: on the World view's
    shorter roads the bus leaves late and drives at Town's cruise. Under
    calm it moves on once a second.
  - **Riders** are bin entries matched to agents by connection, generation
    and pane, the matcher Town now shares (`bin/binAgents.ts`). They leave
    their desks, board when the bus halts at their stop, and stay listed
    with a card whose **Put back** returns them.
  - **Known gaps.** A rider's label stays at its stop after it boards,
    until its entry closes or is put back. Riders are the plain far figure
    in their shirt colour at every zoom; they do not switch to Town's
    close-up art yet.

### D9b. Robots

Agents think; robots only run. A robot stands for a program without a model,
and never for a guess: a command line does not prove that a program is a tick.

- **Checkers.** Beside each truck drawn in the yard, World's check result as a
  lamp: green, red, amber, or grey under World's unknown mark. A pull request
  without checks has none. A checker is drawn beside its truck wherever the
  truck is, and never moves by itself, because pending does not prove a job
  is running. Pressed, it opens the pull request's card. While the Warehouse
  is open its yard is not drawn, so no checker can be pressed or named.
- **Ticks.** `spatial/machines.ts` holds a tick's facts in the shape World
  would publish, and the trip rules: one trip per finished run, quick runs
  sharing one, none replayed. The robot waits beside its room's door, drives
  the roads agents walk to its handler's doorstep, leaves a cup and comes
  home. A cup with a flag means it found something; a failed run stops it on
  the street with a red lamp; "Late 4 min" is World's word, with the time since
  the run was due. The cup stands until the next trip's.
- **Not published yet.** World has no tick, so only the preview scene shows
  one. To say "×3" World must publish a count of runs, not only the last run.
- **Looks.** Three are drawn (`isles/islesRobots.ts`): a brass crate, a round
  tin and a tea trolley. The crate is used until one is chosen.
- **Cost.** One instanced mesh per look, one for its lamps, and one each for
  cups and flags, hidden while empty: with checkers alone, two draw calls and
  a shadow.
- **Town.** Town's own robot sprites come with published ticks. Its crates
  already say a pull request's checks.

### D10. Motion

- **Motion means change.** Figures, trucks, the bus and pier ships move only
  when a published fact changes. A fact that changes again mid-path re-routes
  from where the figure is. There is no simulated activity.
- **Calm and reduced motion:**
  - figures arrive without walking
  - camera moves cut
  - levels appear without growing
  - nothing loops: no pulsing lanterns, blinking racks, drifting symbols,
    flags, beams, water or CSS animations
- **State signals** that pulse in Town (a failing lighthouse, a waiting
  lantern) pulse only under default motion, and are steady under calm.
- **Ambient motion** under the default setting: water, sway, smoke and clouds
  at the horizon. It is capped at 30 fps and sleeps after a quiet period.

### D11. Accessibility and keyboard

- **Overview reachability.** Every island, gate, house, agent pin, truck and
  place is reachable by keyboard in a defined order:
  1. islands, home first
  2. within an island: gate, reception, houses, agents
  3. then the places

  Each has an accessible name that includes its state.
- **Tree.** The screen-reader structure is a list tree: island, then room,
  then agent. One search also reaches every agent, room, host and place
  without the canvas.
- **Visible controls.** Every gesture has a visible control: zoom in and out,
  turn left and right, frame all, and the island chooser (on a desktop, zoom
  and the islands are in the dock's More).
- **Shortcuts.** The keys to find, act, go and move the camera are Town's
  (as built, game UX, find and act). They work from anywhere in the view as
  soon as it shows, never while typing, in a terminal, a menu or a dialog.
  They are registered in the shortcut editor
  (`keyboard.shortcuts`), where they can be remapped or cleared.
- **Closing the command box** returns focus to the stage.
- **Pressing what you see** (decided on 2026-12-09 after a desktop try,
  which found big buildings covering the ones behind and the inspector
  opening only from labels). A press or a mouse hover on the stage goes to
  what it lands on: an agent's figure (and its desk) or a free desk opens
  what its label opens, a building's walls open its room or place, by a
  ray from the camera against their boxes; only a press on none of them
  falls back to the nearest label. A figure or desk inside a house takes
  the press only while the houses stand open close up. A hover shows the
  label's affordance: a hand over the stage and the same light ring on the
  label; over a figure or a desk, a light ring with a soft glow on the
  floor under it, sized to it, as the label's ring. The buildings that stand between the camera and any you mean (the
  one hovered, on the stage or by its label, the keyboard's or the one
  pressed, and close up the selected room; for an agent or a desk, its
  house) are
  drawn see-through as a fine screen door, judged again at every camera
  move and turn, and a press passes through them. With a house open close
  up (selected, or the keyboard's), labels standing behind it are not
  drawn over its floors. Nothing is see-through while a place is open (the
  cutaway clears it, D7). The keyboard reaches every room through the map's
  list (one Tab stop; the arrow keys move through it; from the map they
  select the nearest thing that way), and a label focused is the keyboard's target as its entry is.
- **Several agents at one desk** (the same try). A tab with several panes
  is one desk, as in 2D Town: its agents sit side by side about its chair,
  each with its own stretch of the desk to press, and an agent's peek, in
  Town and here alike, lists the other panes at its desk (agents and
  shells, in tab order), each with its state and its own Open terminal
  (`spatial/press.ts` `townDeskMates`).
- **Places.** Focus moves into an opened place and returns to its opener on
  exit. Hidden labels are inert.
- **Sizes.** Targets follow Town's sizes (24 px compact, 48 px otherwise),
  and no text is below 11 px.
- **As built (checkpoint 4).**
  - Labels are DOM over the stage, placed when the camera or the facts
    change, never per frame. Priority: an agent's mark (**!**, **?**, **✓**),
    then islands, gates, receptions, houses and places. Each kind reads only
    within its zoom, a label never overlaps one already shown, and at most
    120 show. The focused target's label always shows. An agent with
    nothing to say has no label, only its list entry.
  - The command box is a popover that gives focus back to its trigger as it
    closes; when it was opened from the stage, the stage takes focus back.
  - A press on the map gives the stage focus, so its keys work at once.
  - The list tree is one Tab stop (the keyboard's target, or the first
    entry): the arrow keys, Home and End move through it, so the visible
    controls come within two Tab presses at any size.
  - A pin shows the agent's own mark in its colour: **!** needs you, **?**
    asks, **✓** finished, a pump out of fuel.
  - The peek's buttons follow Town's press rules (`spatial/press.ts`): a
    stale agent's terminal never opens, and opening a finished one marks
    its work reviewed.
  - Close up, a room offers what Town's room offers: its **+ New** by the
    door opens the room's launcher (Terminal, a profile or an agent kind)
    under Town's seat rules (`spatial/roomSeats.ts`), and a desk no agent
    sits at (a plain shell, an empty tab) opens what Town's desk opens
    (`townDeskPress`), or says why it opens nothing. From further off a
    press there means the house. Only the room the camera was brought to
    (pressed, selected or the keyboard's) shows its +, so a house behind
    never shows its + through the walls; every room's + stays in the list.
  - Next follows the Hosts filter in both views: its order comes from the
    presented World (`spatial/next.ts`), so a hidden host's items are not
    in it.
  - Pressing a place flies the camera to it until places open in place
    (6.1); focus then moves into the place and back out with it.
  - With the Hosts filter set to pinned only, agents and their window
    lights hide; islands, houses and bridges stay.
  - Before any room is known (startup, a reconnect) the camera frames the
    empty archipelago, and frames once more when the first rooms arrive,
    unless you have moved it.

- **As built (game UX, groundwork).** The view's keys have one listener on
  the page (`spatial/play/usePlayKeys.ts`), so they work on load
  and from an open place's own panels, and stay out of fields, terminals,
  menus, dialogs and an agent's question. A chat's question that answers
  keys typed on the page holds them (`web/src/pageKeys.ts`), so the map
  waits whichever listens first. A question out of sight, its terminal
  parked, neither holds nor answers them. N leaves an open place and goes; lenses and island
  keys still wait there. What a press lands on is the shared selection
  (`spatial/play/selection.ts`), held in the page's memory with its
  connection and generation and checked again before an action.
  Everything drawn or pressed asks one function where its spot of the
  layout is drawn (`spatial/play/shownAt.ts`): figures, screens, the bus,
  trucks, bridges, labels, presses, the cutaway, the minimap and the
  camera's aim. It
  returns the spot unchanged until buildings make room for each other
  (`islesShownAt.test.ts` moves the world and fails on one that skips it).

- **As built (game UX, find and act).** Town and the World view share one
  card, one key listener and one selection (`spatial/play/SpatialPlay.tsx`);
  each view only says where things are, how its camera flies and what a
  press opens (`playPorts.ts`; here `isles/islesPlayPorts.ts`).
  - Every find selects: N and the other find keys, a number, a letter, an
    arrow, Cmd+K, a click. The first press on an agent selects it, the
    second opens its chat. The selected thing has a blue ring, and its card
    stands over the dock with nine actions that never move; one that can't
    run is dimmed there with its reason.
  - F's letters are placed once, so a camera that moves puts them away rather
    than leave them on the wrong things. F itself is no letter: it closes them.
    Between a code's two letters they stay and follow: a trackpad's last
    pixel, or Town framing itself anew, must not lose the first and hand the
    second to the map.
  - A count and its key read one list (`spatial/next.ts` `spatialQueues`),
    on the card at the top left too.
  - Answering in the card sends through Needs you's own path. Enter with no
    option chosen sends nothing.
  - Escape lets go of the selection first; the next one goes back out. An
    open building that is the selection itself closes with one. A press on
    an open building's own floor lets go of the selection, as open ground does.
    On a phone Back does the same, and opening an agent's window lets go of
    the selection, so one Back returns to the plain map and the next leaves
    it. On a desktop the browser's Back belongs to the window alone.
  - The dock's Next is N. Finding and Needs you have one button each on
    screen: the finder's Find and World's own Needs you.

### D12. Presentation state and storage

- **Per-browser presentation** that is never written to World:
  - camera and zoom
  - the open place, its level, selection and card (shared with Town, D6)
  - Visual quality
- **New storage catalogue rows:**
  - the Visual quality key
  - memory rows, with limits and eviction: geometry and material caches,
    built interiors, the close-up character cache and camera state

  The prototype's `town2.*` keys do not carry over.

### D13. Desktop default, at merge

The default switch ships with the merge of `feature/world-3d` to main.

- **Rule.** The root, unknown paths and invalid view values open the World
  view when both hold:
  - the shell's resolved layout is desktop (`layoutPreferences.ts`: its
    breakpoint, mode setting and `?layout=` override, not a new pixel rule);
  - a once-per-load WebGL2 probe with `failIfMajorPerformanceCaveat: true`
    passes. The probe does not import three.js, and tests can inject it.

  Otherwise Town opens. The decision is made at load, and resizing does not
  switch views. `/town` and `/world` always open what they name.
- **Onboarding.** The runtime setup offer and the Town master figure move to
  a view-neutral stage slot that Town and the World view both host. A fresh
  desktop install therefore sees Set up.
- **Budgets and docs at merge:**
  - the startup budget's `STARTUP_SOURCES`, through the owner-approved budget
    change
  - the PWA `start_url` (`/`), which follows the same root rule
  - `docs/TUTORIAL.md` step 4, README first run and Help
  - routing tests with an injected probe
- **Parity checklist** before the switch:
  - every Needs you action works from the World view
  - every Town peek action works from the World view
  - every adopted place is reachable; places not yet adopted open what Town
    opens and do not block the switch
  - the keyboard and screen-reader journeys pass
  - the CI scale lane is within its counts at both fixtures, and the WebGL
    fallback passes
  - p95 frame time is within budget on the owner's GPU machine (D2)
  - after 20 view switches, one context and stable `renderer.info` counts
- **Early warning.** The startup budget estimate (three.js on the desktop
  first load against the startup limits) is given at checkpoint 2, so the
  merge is not a surprise.
- **Spec drift.** At merge, the `shell-navigation` delta is re-checked
  against main, in case `world-code-view` or another change archived *Common
  view navigation* first.

### D14. Phone

The phone offers the World view wherever it offers the other views: first
in the bottom navigation and in Zen's view menu, and in the command box's
views (decided on 2026-12-09, once the UI existed, from a phone report that
Zen's menu left it out). The World feature no longer marks itself
`phone: false`.

On the phone layout (decided on 2026-12-09 after a phone try, which found
the prototype's phone bar crowded, with Needs you, the bar and the summary
covering the scene):
- World's usual bars stay: the bottom navigation, or Zen's floating
  controls
- the World view has no bar of its own; its controls are a camera rail
  on the right edge of five (decided on 2026-12-10 after a phone try that
  found eight too many): Frame all islands, turn left and right, the
  lenses and islands menu, and World's More. Pinch zooms, so the zoom
  steps and the sky wait in World's More, as rows after its own, all on
  one icon column and one label edge; the sky's panel opens beside the
  rail. The lenses and islands menu holds what only the desktop dock
  offers: the lenses, Next, the Town Master, the bin and the islands
- the overview holds every island whole beside the rail, none cropped
  under it, so no island's name stands over its neighbour's houses; a
  room's or an island's close-up stands in the band the card, the tray
  and the rail leave
- choosing a search result closes the list, which covers the whole map,
  and the view goes to it
- the rail stands in the band between the summary card and the Needs you
  tray, at their measured heights, so neither covers it; where that band
  is too short for one column it takes two
- the World view fills the stage
- cards are bottom sheets
- choosers replace panning for wide levels
- targets follow Town's sizes
- Visual quality Auto picks Low

The root on phones opens Town.

### D15. Failure and degraded states

| Situation | World view |
| --- | --- |
| No WebGL2, or a software GPU (probe fails), including CI | The view explains it needs hardware acceleration and offers Town. Not the default. Tests reach the scene only through the test-only probe override. |
| The lazy chunk fails to load | Error and Retry in the stage, with a button to open Town. |
| While the lazy chunk loads | A loading line in the stage; the shell stays usable. |
| Before the first snapshot | Islands appear as soon as groups are known; a loading line until then. |
| The World service is lost | The shell's offline state, as in Town; the scene stays at its last revision, marked out of date. |
| Context lost, then restored | Rebuild silently and request a state frame. |
| Context lost and not restored | As "no WebGL2", with Retry. |
| GitHub off, signed out or erroring | The Warehouse stays closed and opens Integrations. No trucks and no piers. Closed, unconfigured and error Sources look different from an empty result. |
| No limits reading | The Observatory's covered gauge, never 0 %. |

### D16. Later phases (facts World does not publish yet)

Each becomes its own change once its source publishes the fact:

- **Pull request → room:** a truck parked at its room, in the room's colour.
- **Check groups:** named gates for Option C.
- **Lead assignment:** a lead standing by the room it leads.
- **Connection latency and event rate:** on the gate and lanes.
- **Roadmap island:** Jira epics as buildings under construction (Jira issues
  are an integration today; epics and their rooms are not), and business
  metrics.
- **Other teams' towns** via federation, ferries and joint docks.
- **Post office Mail and Chats windows.**
- **Deploy environments:** staging and production health.

### D17. Follow-ups after the merge (facts exist, work deferred)

The desktop default ships without these. Each is a listed follow-up on main
after the branch merges:

- drag gestures: moving rooms, dropping an agent on a bus stop, Tidy;
- the Idle time, Quests and Harness lenses.

Until then, users switch to Town for them.

## Risks / Trade-offs

- **GPU and battery.** Mitigated by:
  - the frame scheduler (D2)
  - the 30 fps ambient cap and ambient sleep
  - Visual quality with an Auto downgrade
  - the probe excluding software GPUs from the default
- **Two views drifting.** Mitigated by shared place models and cards, place
  scenarios run in both views, and the rule that a place change updates every
  view (D6).
- **One long-lived feature branch** can drift from main. The owner chose to
  build in parallel on the branch: main is merged into it regularly (at least
  at every checkpoint), and conflicts are resolved there, including the
  extraction against in-flight Town place changes.
- **Picking in 3D is imprecise on touch and at a distance.** Every target
  also has a DOM label, the keyboard order and One search.

## Build plan

There is one feature branch, `feature/world-3d`, built in parallel with
main by one builder, with review checkpoints. No separate main-first PRs: the
shell seam and the extraction are built on the branch too.

- **CI.** A draft PR from `feature/world-3d` to `main` stays open for the
  branch's life, so every push runs CI. Each checkpoint is reviewed there.
- **Main.** Main is merged into the branch regularly, at least at every
  checkpoint.
- **Merge.** The branch merges to main once, with the default switch, after
  the parity checklist (D13), as a squash merge with a `feat:` title.

`tasks.md` is ordered for this plan.

## Decisions from owner review

1. **Name.** World: route `/world`, globe icon.
2. **Default.** Desktop default, gated, shipped with the feature branch merge
   (D13).
3. **Placement.** Every civic place sits on the home island with the local
   offices (D5).
4. **Vocabulary.** World's published terms and facts; diverge only where 3D
   needs it, and say why (D3).
5. **Places.** Share the model, not the pixels (D6).
6. **Pull requests.** Trucks follow the bays exactly. Bridge options are
   sketched in D4.
7. **Islands.** They follow Group runtimes and the Hosts filter (D3, D5).
8. **Future place changes** update every view (D6).
9. **Phone.** The phone bar and a sixth destination are decided when the UI
   arrives (D14).
10. **Start-view preference.** Yes, but separate from this change.
11. **Budgets.** Raised once at the start of the branch, reviewed at merge.
12. **Visual quality.** Allowed; more presentation settings may follow.
13. **Delivery.** One branch, one builder, review checkpoints.

14. **Bridges.** Option A, kept simple for beginners: one plain lane until
    the runtimes disagree or the user zooms in (D4).
15. **Bus deadline.** No change to World's bus timing (D9).
16. **Layout.** Islands may move when hosts change, like Town's buildings.
    Positions stay a pure function of published structure (D5).
17. **Frame time.** Measured on the owner's own GPU machine. CI stays
    GPU-free and checks correctness and the fallback only (D2, D13).
18. **Building.** Parallel on `feature/world-3d`, with main merged in
    regularly and no separate main-first PRs (Build plan).

19. **Default without everything Town has.** The World view (3D) is the
    default on desktop, and Town (2D) on phones. The desktop default may ship
    before the follow-ups in D17. They are listed, not part of the parity
    checklist.

## Open Questions

None. Owner review settled every question.

## Screens

The screens come from the prototype, with synthetic data. They show the
prototype's own chrome, which is not part of this design:
- its summary card, dock, Spec drawer and mute button
- per-place search boxes (One search replaces them, D7)
- a path rooted at "Town"

Out-of-scope content is noted per screen.

1. `1-archipelago-dusk.webp`: the archipelago at dusk, with island labels,
   pins and piers. Out of scope: the Roadmap and joint dock islands (D16),
   and civic places on other islands (D5).
2. `2-island-roofs-off.webp`: an island framed with roofs off, a tower block,
   and agents at a room door. In this design they wait at the island's
   reception (D3).
3. `3-home-island.webp`: the home island. Out of scope: the bus depot and
   ferry terminal.
4. `4-desk-closeups.webp`: desk level with close-up characters. The round
   shapes are bushes, not trees.
5. `5-library-night.webp`: Library reading room at night with room lights.
6. `6-apartments.webp`: Apartments, level 1.
7. `7-warehouse.webp`: Warehouse loading floor with bays, the filter board
   and the docked card.
8. `8-walked-pier.webp`: a walked pier.
9. `9-sky-chart.webp`: the Observatory sky chart.
10. `10-phone-post-office.webp`: the Post office counter on a phone. Out of
    scope: the Mail and Chats windows' content (concept, D16).
