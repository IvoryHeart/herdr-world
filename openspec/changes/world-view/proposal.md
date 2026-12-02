## Why

Town draws World as one flat pixel-art map. It reads well at room level, but it
has no sense of place across hosts: every host is a building on one street,
connections are invisible, and pull requests, releases and the bin are signs
and lots, not things that move. A lot of what World already knows is about
flow, from desk to review to release, from host to host, from running to
asleep. A diorama shows flow better than a map.

The World view is a second spatial view of the same facts. World becomes a
small 2.5D/3D island world you can turn, zoom and open. It becomes the default
view on large screens; Town stays the default on phones and wherever 3D cannot
run. It adds no data, store or service read.

## What Changes

- **A new view, World**, in the shell's view switcher and phone
  navigation, placed **before Town**, with a globe icon and the route
  `/world`. It loads when first shown, like Desk and Board.
- **Default view.**
  - On large screens World is the default: the root and unknown paths open
    it.
  - On phones, and wherever WebGL2 is unavailable, Town stays the default.
  - An explicit `/town` keeps opening Town.
- **One grammar for the world** (design D3):
  - **Hosts and connections.**
    - Each host is an island. The local host is the home island.
    - The home island holds the local host's offices (rooms) and every civic
      place, along the town's streets and shore: Town hall, Library,
      Apartments, Warehouse, Observatory, University, Post office, bus depot
      and the Shipyard harbour. Remote islands hold only their host's rooms.
    - Each connection is a bridge from the home island, and each runtime on
      that host is a lit lane of the bridge.
    - A host that drops raises its drawbridge and turns grey: cached,
      readable, not actionable.
    - A gatehouse at the island end shows the connection's health.
  - **Rooms.** Each room is a house; a room with more than six tabs becomes
    a tower block. At island zoom the roofs come off so the desks show.
  - **Agents** stand where their state is:
    - at the desk while working
    - at the front door with a lantern while asking or finished
    - at a café table while quiet
    - at the bus stop while binned
    - grey and still on a stale island
    - The Town master and team leads stand by the door of what they lead.
  - **Pull requests** are trucks, and their state is their place on the
    road: parked at the room as a draft, under the check gantries while
    checks run, stopped at a red gantry when failing, in a Warehouse bay
    for review, on the road to the Shipyard when approved.
  - **Releases** are ships at each repository's pier. Merged pull requests
    waiting to ship are planks on the slipway hull.
  - **Usage limits** are fuel tanks on the island they feed. **Memory** is
    the Library. **Profiles** are the University.
  - **The bin** is the bus. It carries binned agents to the Apartments,
    where agents that are not running sleep.
- **Places open in place, in 3D.** The seven places Town's designs open in
  place keep their contracts: Library, Apartments, Warehouse, Shipyard,
  Observatory, University and Post office. Each opens on its island:
  - The shell fades and the rest of the world dims.
  - Level 2 grows the building upward.
  - Warm room lights come on when you look in at night.
  - Back, Escape, the path, and zooming out step out one level at a time.
- **Close-up agents** (Town requirement *Town close-up agents*) are used
  inside places and when the camera reaches desk level.
- **A visual quality setting** in the common settings menu: Auto, High or
  Low. It controls bloom, shadows and pixel ratio for slower devices.
- **Same instruments as Town.** Needs you, Next and search live in the
  shell. Time of day follows Town's daylight setting. Calm motion holds
  everything still. A minimap and island shortcuts help you navigate.
- **Phone.** The world fills the screen above the shell's navigation. Cards
  are bottom sheets, and every island and place has a chooser, so nothing is
  reachable only by panning.

Elements the prototype sketched that need facts World does not have
(tracker epics, business metrics, other teams' towns, mail and chat
accounts, deploy environments) are listed in design D12 as later phases.
They are not part of this change.

## Capabilities

### New Capabilities

- `world-surfaces/world-view`: the World view, its world grammar,
  camera, places that open in place, art, motion, phone and failure behaviour.

### Modified Capabilities

- `world-surfaces/shell-navigation`: the view switcher and phone navigation
  offer World before Town, and World becomes the default view on large
  screens.

## Impact

- **Browser:**
  - a new lazily loaded view feature (`web/src/features/world/`, with
    the scene under `web/src/world/worldview/`)
  - the view list in `web/src/world/WorldMobileNav.tsx` and the desktop
    switcher, so that a view feature can sit before Town
  - `web/src/world/worldViewRouting.ts` for `/world`
- **Projections:** the World view reads the same Town and Board fact
  projections. No service, RPC, CLI, store or persisted data changes.
- **Dependency:** one 3D rendering library in the web bundle, loaded only
  with the view (design D2).
- **Design only in this change.** Building follows approval.
- **Prototype.** A playable, synthetic-data prototype is kept as the
  reference example at `docs/design/world-view/prototype.html`, with a guide
  in `docs/design/world-view/README.md`. Screens in `screens/` come from it.
