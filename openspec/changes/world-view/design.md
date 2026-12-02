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
  Board for now.
- Phone navigation. The phone bar entry is decided when the UI exists (D14).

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
    `web/src/help/helpEvents.ts`. This seam lands first, with no visible
    change.
- **Order.** The view list lets a feature sit before Town (for example
  `order < 0`). `WORLD_VIEWS` and the switcher follow the same order.
- **Lifetime.** The view is kept alive across view switches, like Code's kept
  view. Its WebGL context, shaders and geometry are not rebuilt on every
  switch. It is disposed on context loss that cannot be restored and when the
  page unloads. A test switches between Town and the World view 20 times and
  checks that no contexts or GPU memory leak.

*Rejected alternative:* a 3D mode inside Town. It would double Town's
contract in one component. The views share models (D6), not renderers.

### D2. Rendering, frames and budgets

**three.js** on WebGL2, pinned and bundled in the view's lazy chunk. It is
never loaded from a CDN. The scene is an imperative layer; React renders only
DOM labels and cards.

- **Size.** In the budget's own unit (raw bytes on disk), three.js core,
  bloom and the scene layer come to roughly **0.8–1.1 MB raw, in a few files**.
  The owner raises the web asset budget once, at the start of
  `feature/world-3d`, and reviews it when the branch merges.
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
- **Performance budgets.** Budgets are measured on the scale lane's fixtures
  (`scripts/scale/`), with Town's fixture (three hosts, eight rooms, fifteen
  desks, four panes) and a 30-host, 300-agent fixture. Initial targets,
  revisited at merge:

  | Measure | Town fixture | 30-host fixture |
  | --- | --- | --- |
  | Draw calls at rest | 350 | 900 |
  | Extra with a place open | 300 | 300 |
  | p95 frame time on the reference desktop profile | ≤ 16.7 ms | ≤ 16.7 ms |
  | Visible labels | ≤ 120 | ≤ 120 |

  The lane also records heap and GPU memory at rest, with a place open, and
  after 20 view switches.
- **Labels are DOM.** Names, counts and buttons are real DOM projected over
  their anchors. They are capped by zoom and collision, and updated only when
  the camera or the facts change, never rewritten every frame.
- **Visual quality** (Auto / High / Low) is a Settings registry entry: id
  `world.visualQuality`, category Appearance, search words "3D, graphics,
  performance, bloom, shadows".
  - **High:** bloom, 2048 px soft shadows, device pixel ratio up to 2.
  - **Low:** no bloom, 1024 px shadows, pixel ratio up to 1.25, no ambient
    effects.
  - **Auto:** High on the desktop layout, Low on phones. It drops to Low for
    the session when the p95 frame time over 5 s exceeds 1.5× the display's
    refresh interval (25 ms at 60 Hz). Settings then shows "Auto (Low)", and
    Auto never raises itself mid-session.
  - High on a phone turns bloom on.

### D3. One vocabulary: what each fact becomes

Every row names the published fact it reads. Values with no published field
are in D16, not here.

| Published fact (source) | In the World view |
| --- | --- |
| Host groups: `host_grouping` (`shared/hostGrouping.ts`), Group runtimes setting | One island per published group: per machine, or per runtime when Group runtimes says so. Its size follows its rooms. The group holding the local runtime is the home island. |
| Hosts filter (shell, per browser) | Filtered-out islands hide; the others do not move (layout from the aggregate, D5). |
| `WorldHost.state`: ready, degraded, unavailable, empty, disconnected, plus each runtime's state (`shared/hosts.ts`) | The bridge gate and lanes (D4). Unavailable and disconnected hosts are stale: the island greys, the gate closes, and rooms and agents stay readable but not actionable. The camera can still visit. Empty shows the island with no rooms and the gate's "No runtime installed" text. |
| Rooms, their colour, order and tab counts; room spots and desk pins (`board_room_pins`, `board_desk_pins`) | Houses in published order with roof and rug in the room colour. Pinned desks come first and keep their rank. Free-form room spots do not apply (islands are not Town's ground plan). Rooms fold and expand by `TOWN_PRESENTATION_BOUNDS`: a room with more than six tabs is a tower block of three desks a floor, folded at 24 desks with Town's "+N". |
| Agent destination and placement (Office projection: room, reception or bar; seated, standing, waiting or bar) | Agent table below. |
| Groups (Teams and Pods, `shared/groups.ts`) | Threads between members' figures when a member or the group is opened, as Town draws team connectors. |
| Town master (Settings) | Stands on the town centre steps. Opens the Town master as in Town. |
| Pull request bays (`shared/worldSources.ts`: Draft, Ready, Your review, Failing, Changes, Waiting; reason; unknown mark; repository) | One truck per open pull request, in its bay's lane in the Warehouse yard, in **repository colour**, with the published reason as its text. A grey truck carries the unknown mark. A truck moves only when its bay changes. When it merges, it drives to its repository's pier and becomes a plank. A closed pull request's truck fades. |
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
| Out of fuel (red fuel can and reset time) | room, seated | head down at its desk, fuel can and reset time on its pin | none |
| Blocked (`!`) | reception | in its island's reception queue, oldest first | Town's queue positions; further blocked agents stay seated with the waiting cue, and the reception shows the exact overflow count |
| Asking (quiet `?`) | reception | in the reception queue after blocked agents | same bound |
| Finished, unchecked (completion marker) | reception | queued after blocked and asking agents | same bound |
| Finished, checked; idle | bar | at a lounge table on its island | when no lounge spot is free, seated with the idle cue |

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

**Option A: lanes and one gate (recommended)**

```
 home ══════╤═══ lane: herdr      (amber lamps) ═══╗  ┌──────┐
 island     │                                      ╠══│ GATE │══ island
        ════╧═══ lane: herdr-core (teal lamps)  ═══╝  └──────┘
                 a dark lane = that runtime is not ready
```

- **One lane per runtime** in the runtime's colour, up to three, shown when
  the runtimes differ or the bridge is close (see the decision below). More
  fold into one lane labelled "+N runtimes".
- **Lane lamps** follow that runtime's published state: lit when ready, dim
  when degraded, dark when unavailable.
- **The gate** at the island end is the host's `state`, shown as text and a
  mark: open when ready, half-open when degraded, closed when unavailable or
  disconnected. A closed gate also means nothing can act across it.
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
- **Runtimes disagree** (one is degraded or unavailable): the bridge splits
  into its runtime lanes, and only the lane that is not ready changes. The
  gate text names it.
- **Zoomed in to the bridge, or its gate focused:** the lanes and runtime
  names show, up to three, with "+N runtimes" beyond.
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
  holds 8, then rings grow outward. Each island keeps its slot by group
  identity, not by index, so removing one leaves a gap and nothing moves. An
  island that outgrows its slot extends outward, away from the home island.
  It never pushes a neighbour.
- **Within an island,** a new room is added at the edge of the island's
  street. A reorder in the runtime moves houses, as *Stable Town placement*
  moves desks in Town. A room crossing six tabs turns from a house into a
  tower on the same plot.
- **No groups yet, or no admitted runtime.** The home island shows the town
  centre and the setup offer (D13). With one group there are no bridges.
- **Keys and choosers.** 1–9 frame the first nine islands. Past nine, the
  island chooser (a button in the view's controls) and One search reach every
  island.
- **Tests** run at 1, 9, 30 and 31 groups, checking removal, reorder,
  house-to-tower changes and growth at the edge.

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
  - actionability (`townOpen.ts`)
  - the read models of the limits, Observatory, Post office and Warehouse
  - the bus schedule
  - daylight and weather

  Town keeps its geometry and painting. An import-boundary check stops the
  World view importing `pixi.js` or Town renderer modules, and stops Town
  importing three.js.
- **Every future place change** updates every view that shows the place:
  Town, the World view, and Desk and Board where they show it. Each place's
  scenarios run as tests against the shared model and in each view.
- **Adoption order.** A place gets its World view art only after its Town
  change has shipped its model. Until then, pressing it in the World view
  opens what Town opens today. Expected order: Apartments, then Warehouse,
  Library, Observatory, Shipyard, Post office and University.

### D7. Places in 3D

The *Places that open in place* rules apply, drawn in 3D:

- **Opening.** Pressing a place or its sign, or choosing it in One search,
  settles the camera in front of it. The shell fades and the building's
  close-up interior shows at level 1; the building does not grow. The rest of
  the world stays visible, dimmed by a soft vignette and closer fog.
- **Level 2** grows the building upward and folds back when left. The
  Shipyard follows its own contract: there is no building, and the walked
  pier grows from its lowest berth row out over the sea.
- **Stepping out.** Back, Escape and the path step out one level. Zooming out
  folds back one level where the camera is, without moving it in first. Two
  zoom-outs return to the world with nothing dimmed.
- **The path** starts at "World" in the World view and at "Town" in Town,
  then continues with the same segments (`World › Library › All shelves`).
- **Room lights.** Warm lights come on in the open place, stronger at night.
- **Search.** There is no per-place search box. One search's results fly the
  camera and open the place's card. Only the Library's own field and the
  Warehouse's filter board, defined in their place specs, are inside a
  place.
- **The town centre** opens the centre ring (*Town centre ring*), as in Town.
- **Lenses.** The first version has Attention, the default. Spend (roof
  pillars) and Pull requests (Warehouse and harbour highlighted) follow on
  the branch. Idle time, Quests and Harness come later, after the view
  merges.

### D8. Art direction

- **A low-poly 2.5D diorama** with soft light and shadow and a stylised sea:
  shore foam, glints, and fog toward the horizon.
- **Colour.** Warm neutral materials from one art palette module. Room
  colours come from World, and state colours come from the style guide's role
  tokens, used only for light and marks. UI over the world uses tokens only.
- **No trees.** Islands carry sparse bushes, flowers and shore rocks. Owner
  review found forests to be noise.
- **Close-up characters** come from the look *Town close-up agents* resolves,
  with Town's hair styles, outfits and accessories. Their poses are stand,
  sit, type, read, hold a letter and sleep.
  - **Far figure:** a low-detail 3D figure in the same look.
  - **Switch:** to the close-up when a figure's on-screen height reaches
    48 px, and back below 40 px.
  - The tab colour never recolours the body.
- **Daylight and weather** follow Town's settings and published weather. Night
  lights windows by room state.

### D9. The bin and its bus

- **Deadline.** The World view displays the published close deadline. Its
  bus is timed to that deadline at the bin's speed. It never measures or
  publishes a route.
- **Stops and riders.** Each island has a stop by its reception. The bus
  calls at stops with riders and goes to the Apartments, the deadline's
  anchor, where riders close. **Undo** (the bin's name) returns an agent to
  its desk before dispatch.
- **Where an agent was binned.** Binning from the World view records the view
  as `world`: a new `BinView` value in `shared/bin.ts` and
  `server/src/world/bin.ts`, which is this change's only shared and service
  edit. It records no drop stop.
- **Dropping on a stop** is not offered in the first version.
- **No change to how World times the bus.** The deadline and its route
  measure stay exactly as `bin-bus-route` defines them. The World view only
  shows what is published. What happens when no Town browser has measured a
  route is a later decision (D16).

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
  turn left and right, frame all, and the island chooser.
- **Shortcuts.** Q, E, N, 1–9, + and − work only while the stage has focus,
  never while typing, and can be turned off.
- **Closing the command box** returns focus to the stage.
- **Places.** Focus moves into an opened place and returns to its opener on
  exit. Hidden labels are inert.
- **Sizes.** Targets follow Town's sizes (24 px compact, 48 px otherwise),
  and no text is below 11 px.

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
  - the PWA `start_url` behaviour
  - `docs/TUTORIAL.md` step 4, README first run and Help
  - routing tests with an injected probe
- **Parity checklist** before the switch:
  - every Needs you action works from the World view
  - every Town peek action works from the World view
  - every adopted place is reachable
  - the keyboard and screen-reader journeys pass
  - the performance lane is green at both fixtures
  - 20 view switches leak nothing

### D14. Phone

The phone bar does not change in this change. The owner decides the phone
entry when the UI exists; one idea is 2D and 3D as one view with a switch.

If the World view is reached on the phone layout (by address):
- it fills the stage
- cards are bottom sheets
- choosers replace panning for wide levels
- targets follow Town's sizes
- Visual quality Auto picks Low

The root on phones opens Town.

### D15. Failure and degraded states

| Situation | World view |
| --- | --- |
| No WebGL2, or a software GPU (probe fails) | The view explains it needs hardware acceleration and offers Town. Not the default. |
| The lazy chunk fails to load | Error and Retry in the stage, with a button to open Town. |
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
- **Bus deadline without a Town measure:** whether World should time the
  bus some other way when no Town browser has measured a route. This change
  leaves World's bus timing as it is.

## Risks / Trade-offs

- **GPU and battery.** Mitigated by:
  - the frame scheduler (D2)
  - the 30 fps ambient cap and ambient sleep
  - Visual quality with an Auto downgrade
  - the probe excluding software GPUs from the default
- **Two views drifting.** Mitigated by shared place models and cards, place
  scenarios run in both views, and the rule that a place change updates every
  view (D6).
- **One long-lived feature branch** can drift from main. Mitigated by
  merging main into the branch at each review checkpoint, and keeping the
  extraction (D6) small and first.
- **Picking in 3D is imprecise on touch and at a distance.** Every target
  also has a DOM label, the keyboard order and One search.

## Build plan

There is one feature branch, `feature/world-3d`, with one builder and review
checkpoints. `tasks.md` is ordered for it. The branch merges to main once,
with the default switch, after the parity checklist (D13).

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
15. **Bus deadline.** No change to World's bus timing in this change; the
    no-Town-measure case is left for later (D9, D16).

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
