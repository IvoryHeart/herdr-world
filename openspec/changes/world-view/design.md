## Context

World is one object. The service derives it from the sources of record and
publishes it as `world.snapshot`, and every view only displays it. Town draws
that object as a flat pixel-art map. Its places are being redesigned to open
in place:
- *Places that open in place* (`agent-university`)
- `town-library-inside`, `town-apartments-blocks`, `town-warehouse-inside`,
  `town-shipyard-pier`, `town-observatory-inside` and `town-post-office-hub`

Two further changes set the art: *Town close-up agents*
(`town-closeup-agents`) and the style guide's "Town art at every zoom".

The World view draws the same object as a small 3D world, made of islands,
bridges, roads and harbours, that the user can turn, zoom and open. It is a
view, so everything it shows already exists in the published object. It adds
no read, command, store or setting.

A synthetic-data prototype was built to test the grammar, camera, art and the
seven places at desktop and phone sizes. It is kept as the reference example
at [`docs/design/world-view/prototype.html`](../../../docs/design/world-view/prototype.html),
and its [README](../../../docs/design/world-view/README.md) explains how to
open and drive it. The screens in `screens/` come from it.

The prototype differs from this design in places:
- It simulates activity, and it sketches the later-phase elements of D12.
- It puts some civic places on other islands.
- It names the view Archipelago.

Where they differ, this design and the requirements win.

## Goals / Non-Goals

**Goals:**

- A view that reads well at three distances:
  - the archipelago: where attention is needed, which hosts are healthy;
  - an island: rooms, their agents and traffic;
  - a desk: what one agent is doing.
- One grammar that turns World's facts into places and motion (D3), so the
  user learns it once.
- Parity with Town for the seven places that open in place: the same facts,
  actions and wording, drawn in 3D.
- Calm by default. Motion means a state changed. Ambient motion stops under
  calm or reduced motion.
- Phone, keyboard and screen-reader paths that do not depend on 3D picking.

**Non-Goals:**

- Replacing Town or changing its contract. Town stays the default view.
- New facts, reads or integrations. The elements in D12 wait for their
  facts.
- Editing topology by dragging in 3D in this change, such as moving rooms or
  re-docking agents. The view links to the existing commands (rename, bin,
  answer, merge and so on) through the same controls Town uses.
- Free-form placement of islands or houses. The layout is computed (D4).

## Decisions

### D1. A separate view, loaded with the view

The World view is a view feature like Desk: `web/src/features/world/mount.tsx`
declares `slot: "view"`, its label, icon and order, and lazily imports the
scene from `web/src/world/worldview/`. The 3D library and the scene code
load only when the view is first shown, so Town, Board and Desk pay nothing.

- **Placement.** The view switcher today lists Town, then Board, then the
  feature views. It gains a way for a view feature to sit before Town (for
  example `order < 0`), and the World view uses it.
- **Name, icon and route.** The view is called **World**. Its icon is a
  globe (lucide `Earth`) and its route is `/world`. The 3D world it draws is
  an archipelago, which is the name of the metaphor, not of the view.
- **Default.** On large screens (at least 1024 px wide, with WebGL2), the
  World root and unknown paths open World. On phones, and where WebGL2 is
  missing, Town stays the default.
  Explicit `/town` and `/world` always open what they name. The default is
  a shell rule, not a stored setting.
- **Shell parts are reused:**
  - Needs you
  - search, through the shell's view-control slot
  - the common settings menu, through the calm motion and daylight settings
    Town already uses
  - the shared Inspector
  - phone navigation

  The view adds no second top bar.

*Alternative considered:* a 3D mode inside Town. Rejected. It would double
Town's contract and its tests, and every Town fix would have to land twice in
one component. The views share facts, not code paths.

### D2. Rendering: three.js on WebGL2, our own small scene layer

- **Library.** Use three.js, pinned to an exact version and bundled; World
  never loads from a CDN. three.js is the smallest mature option covering
  what the view needs: instancing, shadow maps, a post-processing bloom pass
  and a raycaster. With the scene layer it is expected to add about
  170–220 kB gzipped to a lazy chunk; the web asset budget gets a measured
  history line in the building PR. A game engine (Babylon) or a React
  wrapper (react-three-fiber) adds weight and a second component model
  without solving anything here. The scene is imperative and owned by the
  view; React renders only the DOM labels and cards.
- **Frame loop.** It runs through `web/src/clock.ts`'s animation-frame seam,
  so tests drive frames with the fake clock and no test sleeps.
- **WebGL2 required.** Without it the view shows a short message and a
  button to open Town. It never shows a blank canvas.
- **Bloom** (warm lamps and windows at dusk and night) runs on larger screens
  only. Phones and reduced-quality settings skip it. Additive glow sprites
  carry the effect alone.
- **Visual quality** is a setting in the common settings menu, next to
  calm motion:
  - **High:** bloom, soft shadows at 2048 px, device pixel ratio up to 2.
  - **Low:** no bloom, 1024 px shadows, pixel ratio up to 1.25, fewer
    ambient effects.
  - **Auto** (default): High on large screens, Low on phones. It drops to
    Low for the session when frame time stays over budget for a few seconds,
    and it never raises itself mid-session.
  - It is per-browser presentation (D10).
- **Shadows.** One directional sun with a shadow frustum that follows the
  camera target. Soft shadows on desktop, a smaller map on phones.
- **Tone and colour.** ACES tone mapping, sRGB output, and a sky dome
  coloured from the same daylight keyframes Town uses.
- **Draw calls.** Static geometry is merged per material per building ("bake"),
  repeated props are instanced, and interiors are built when first opened.
  Budget (performance lane): the archipelago at rest under about 600 draw
  calls on desktop and 400 on phones; an open place adds at most about 300.
- **Labels are DOM, not canvas text.** Names, counts and buttons are real
  DOM, projected over their 3D anchors. They are culled by zoom, collision
  and the open level. This gives text that is crisp at every size,
  localisable, selectable and keyboard focusable. Painted text in 3D is
  limited to short signs (WAREHOUSE, POST OFFICE).

### D3. The grammar

| World fact (owner) | In the World view |
| --- | --- |
| Host (runtime registry) | An island. Its size follows its rooms. The local host is the home island. |
| Host health: connected / degraded / unreachable | The gatehouse lamp at the island end: steady green, slow amber pulse, red blink. An unreachable host's island turns grey, its drawbridge rises, and its agents stand grey and still. Cached, readable, not actionable. |
| Connection and its runtimes (each runtime its own integration, never a fixed set) | A bridge from the home island. Each runtime is a lane with its own lamp colour. A runtime that stops answering darkens its lane. Small lights cross a lane at the rate of its published events, when World publishes one. |
| Room (workspace) and its colour | A house with roof and rug in the room colour, built by the room's tab count. More than six tabs becomes a tower block with three desks a floor. |
| Room state | Window light in the most urgent state colour inside; chimney smoke while anyone works. |
| Tab and its agent | A desk; its screen glows in the agent's state colour. |
| Agent state | Where it stands: desk working; front door with lantern asking (amber) or finished (green); head down at the desk out of fuel (violet); café table quiet; bus stop binned; grey on a stale island. |
| Town master and team leads (Settings; Groups roles) | Stand by the door of what they lead, with a clipboard and a teal lantern. Opening one draws threads to its members. |
| Pull request (forge; Warehouse bay from World) | A truck with its room colour. Its place on the road is its state: parked at the room as a draft; driving under the check gantries; stopped with hazards at a red gantry when failing; in a Warehouse bay for review; on the causeway to the Shipyard when approved. |
| Required checks | Gantries over the causeway: green passed, amber running, red failed. |
| Releases, merged PRs waiting, main's checks (Shipyard projection) | A pier per repository at the Shipyard: ships are releases, planks on the slipway hull are merges waiting to ship, and the pier-head lighthouse is main's checks. |
| Usage limits per harness and host | A fuel tank on the island it feeds. The water level is the 5-hour window left; amber under 15 %. |
| Memory, profiles, residents, usage runs, asks | The Library, University, Apartments, Observatory and Post office (D7). |
| Bin and its schedule | Binned agents walk to their island's stop. The bus calls at stops with riders and carries them to the Apartments, where they close on arrival. |
| Spend today per room | Spend lens: a glass pillar on each roof; the land greys out. |
| Time of day (Town's daylight setting) | Sun, shadows, sky, stars, lamps, windows and lanterns follow it. |

Rules:
- A state is always also text: a pin, tag, plate or card. Never colour or
  pose alone.
- Each fact keeps the name World gives it. The view derives none of them; it
  maps published facts to positions and art.

### D4. Layout is computed, the same in every browser

The island arrangement, house plots, roads, bridges and bus stops are a pure,
deterministic function of World's published structure: hosts in their
published order, rooms in their order, and tab counts. That function lives in
shared code and is tested on its own. Two browsers on the same revision draw
the same world, and the same host, room or tab keeps its place across
revisions.

- **Home island** is the centre.
- **Remote islands** sit on a ring around it in host order. Gaps are sized so
  that bridges stay short.
- **The home island** holds the local host's offices (rooms) and every civic
  place, so the user's own work and the shared places sit together. Its main
  street runs past the offices. The civic places line the streets around
  the town square and the shore: Town hall, Library, Apartments, Warehouse,
  Observatory, University, Post office and the bus depot. The Shipyard is
  the home island's harbour, with one pier per repository along the shore.
  Places that read per host (the Library's memory, the Observatory's
  readings) offer a host picker instead of living on each island.
- **Remote islands** hold only their host's rooms, a bus stop, a fuel tank
  for each limit reading on that host, and the gatehouse where the bridge
  lands.
- **Later phases** (D12) add islands of their own, such as a Roadmap island
  and a joint dock, out at sea.
- **Growth.** A new host or room grows the world at its edge and never
  reshuffles existing islands.
- **No user arrangement in this change.** If one is added later, it becomes a
  World fact (owned store, command, published) like Town's room placement,
  never browser storage.

Camera, zoom, the open place, the open card and the time-of-day override are
per-browser presentation (D10).

### D5. Art direction

- **A 2.5D diorama.** Low-poly forms with soft materials, real light and
  shadow, and a stylised sea:
  - foam bands around every shore
  - glints and a fresnel blend to the sky
  - fog toward the horizon

  The look is "classy and comfortable": warm neutrals, room colours for
  roofs, and state colours only for light and marks.
- **No trees by default.** An early prototype planted forests. Owner review
  found them visual noise next to the information, so islands carry only
  sparse bushes, flowers and shore rocks.
- **Palette.** State colours come from the role tokens of the style guide:
  needs you, working, done or to review, error, idle. Room colours come from
  World. Art materials are a fixed palette in one module, never per-element
  literals, and the UI over the world uses tokens only.
- **Close-up art.** Inside places, and once the camera reaches desk level,
  agents become close-up characters:
  - Their look is resolved from World as *Town close-up agents* defines:
    chosen avatar, profile look, then identity.
  - They have a face (eyes, brows, mouth), one of World's five hair styles,
    one of its outfits and one accessory.
  - Poses: stand, sit, type, read, hold a letter, sleep.
  - The switch to close-ups uses hysteresis, so pinching never flickers.
  - The tab colour never recolours the body.
- **Day, dusk and night:**
  - Night lights windows by room state.
  - Lanterns glow, and fireflies hold still under calm.
  - Inside an open place, warm room lights come on so the interior reads at
    night.

### D6. Camera and navigation

- **Gestures.** Drag pans, wheel or pinch zooms to the cursor, and
  right-drag or two-finger twist turns. Q and E turn by 45°, and + and −
  zoom. Pans keep a little inertia, held still under calm.
- **Distances:**
  - **Overview (the whole archipelago).** Island labels show host name, runtimes, busy and
    needs-you counts. Agents needing you show as compact pins, decluttered
    so the less urgent step aside.
  - **Island.** Pressing an island label (or 1–9 for the islands in order)
    frames it. Roofs come off and walls drop to knee height. House plates
    show their state dots.
  - **Desk.** Close-up characters, desk nameplates and step bubbles.
- **Next (N)** flies to the next item in Needs-you order and opens its card.
- **Minimap.** Island outlines, bridges, a dot per item that needs you, and
  the camera footprint. Pressing it flies there. On phones it is hidden;
  island chips take its place.
- **Search** uses the shell's view-control slot. Results fly to the agent,
  room, host or place and open its card.

### D7. Places that open in place, in 3D

The seven places keep the contracts of their Town changes: facts, levels,
actions, wording, refusals and phone behaviour. The World view draws them in
3D with one mechanism:

1. **Level 1.** Pressing the building, its sign or its search result settles
   the camera in front of it (front view, low elevation). The exterior shell
   fades, and the building's own close-up interior shows. The building does
   not grow.
2. **Dimming.** The rest of the world stays visible: a soft vignette and
   closer fog dim it, while the place stays clear.
3. **Level 2** grows the building upward. The new floors rise under a lifted
   roof, and fold back when left.
4. **Stepping out.** Back, Escape and the path each step out one level.
   Zooming out folds back where the camera is, without jumping in first: one
   continuous zoom-out takes the user from level 2 to level 1 to the
   archipelago.
5. **Room lights.** Warm lights come on in the open place, stronger at night.
6. **Search.** Each place offers search under the path: residents, runs,
   profiles, repositories and releases, letters. The Library and Warehouse
   use their own search bar and filter board as specified.
7. **Labels.** Every action is a focusable DOM control, pinned over its
   object. Labels exist only for the open level.

How each place sits in the world:
- **Library:** on an island with room for a reading room. A host picker
  sits in the path.
- **Apartments:** a block per harness, for every supported harness with
  residents, never only some. The bus delivers to it.
- **Warehouse:** where trucks wait in their bays. It shows the six bays.
- **Shipyard:** the piers per repository are part of the overview, so level 1
  frames the harbour and level 2 walks one pier.
- **Observatory:** a gauge per harness with a limits reading or agents at
  work. A harness with no reading gets a covered gauge, never 0 %.
- **University:** profiles and per-harness colleges, as `agent-university`
  defines.
- **Post office:** phase 0 counter, with agents' messages only (the Needs
  you items).

### D8. Motion means change

- **Live motion only.** Walks, trucks, the bus and ships move only because a
  published fact changed: a state, a PR's bay, a bin entry, a release. No
  simulated activity runs in the product.
- **Timing.** A transition takes the time its path needs at a fixed walking
  or driving speed. A fact that changes again mid-path re-routes from where
  the figure is.
- **Calm and reduced motion.** Figures arrive instantly, glides cut, and
  levels appear without growing. Lights hold still. Nothing loops (no
  pulsing, blinking racks, drifting z's, flags or beams).
- **Ambient motion** under the default setting: water, sway, smoke, birds and
  clouds kept to the horizon. All of it is subtle and stops under calm.

### D9. Accessibility

- **Labels and controls.** Every pin, tag, plate and place control is a DOM
  button with an accessible name that includes its state. Hidden labels are
  inert (out of the tab order).
- **Tab order within a place** follows that place's spec.
- **Text alternative.** The view's search and Needs you are the
  keyboard-first paths. A screen-reader user can reach every agent, room and
  place from search without the canvas.
- **Small text.** No text below 11 px, and phone targets are 44 px.

### D10. Presentation state

The visual quality choice persists per browser and is listed in the storage
catalogue with its owner and limit.


Camera, zoom, the open place and level, the open card, the minimap toggle
and a time-of-day override are per-browser presentation. They are never
written to World. A per-browser preference uses browser storage only as Town
does for its own presentation, and is listed in the storage catalogue if it
persists.

### D11. Phone

- **Layout.** The world fills the stage above the shell's navigation. The
  Needs you tray behaves as in Town.
- **Places.** An open place fills the width. Cards are bottom sheets with the
  place above them.
- **Choosers.** A level wider than the screen offers a chooser: Apartments
  blocks, colleges, piers, island chips. No content is reachable only by
  panning.
- **Bloom is off** and the shadow map is smaller (D2).

### D12. Later phases (facts World does not publish yet)

The prototype also sketched these. Each needs a source of record and a
published fact before it can be drawn:

- **Roadmap island:**
  - epics as buildings under construction: floors built are tickets done,
    and a crane turns while their rooms work (Jira issues are an integration
    today; epics and their rooms are not);
  - business metrics as market stalls.
- **Other teams' towns** on the horizon. Ferries carry cross-team review
  requests, and a joint dock is a shared goal two towns plank together.
  This needs connection federation.
- **Post office Mail and Chats windows.** The counter's concept windows,
  pending that change's open questions.
- **Deploy environments.** A staging buoy, and production health on the
  lighthouse.
- **Connection latency on the gatehouse**, and event rate on bridge lanes,
  if World starts sampling them.

## Risks / Trade-offs

- **Bundle and GPU cost.** Mitigated by:
  - lazy loading
  - merged geometry and instancing
  - bloom on large screens only
  - a draw-call budget in the performance lane
  - WebGL2 failure falling back to Town

  Low-end phones may still run warm; the view must pause rendering when
  hidden and when nothing moves.
- **Two spatial views can drift.** Both read the same published object, and
  every wording comes from the place specs. The cross-view test covers
  facts, not art. Reviewers check new Town wording against both views.
- **Picking in 3D is imprecise on touch.** Every target also has a DOM label
  or chooser. Hit boxes are enlarged where art is thin (the telescope).
- **Deterministic layout limits personal arrangement.** This is accepted for
  the first version; D4 keeps the door open as a World fact.

## Migration Plan

1. Land this design.
2. Build in steps behind the new view:
   - the shell slot before Town
   - the scene, grammar and camera
   - Needs you and Next
   - places one at a time, reusing the Town inside cards' DOM
   - phone and accessibility
   - the performance budget

Town is untouched, and removing the view feature removes it completely.

## Decisions from owner review

1. **Name.** The view is called **World**: route `/world`, globe icon
   (D1).
2. **Default.** World is the default view on large screens. Town stays the
   default on phones and without WebGL2 (D1).
3. **Placement.** Every civic place sits on the home island, with the local
   host's offices. The Shipyard is its harbour (D4).
4. **Later phases.** No decision is needed now. D12 lists what waits for new
   facts. Each later phase is its own change, starting with the source that
   publishes its fact.
5. **Quality setting.** Visual quality is Auto, High or Low, in the common
   settings menu (D2).

## Open Questions

None blocking. Owner review settled the five questions above.
