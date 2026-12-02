## Why

Town draws World as one flat map of buildings on a street. It answers "what is
this agent doing" well. It is slower at questions that cross hosts and follow
work as it moves:

- **Which machines need me, and is each connection healthy?** Health is a
  badge on a building, and a runtime that stopped answering is easy to miss
  next to one that works.
- **Where is my work in the pipeline?** Pull requests, releases and the bin
  are signs and lots, not things that move between places.
- **What is happening across all my hosts at once?** At overview distance,
  Town is a long street whose ends leave the screen.

The World view is a second spatial view of the same published World object,
drawn as a small 2.5D/3D archipelago. Each machine (or runtime, per Group
runtimes) is an island, connections are bridges, and work moves between
places. We count it a success when, in review sessions on the feature branch:

- every Needs you item, Town peek action and place is reachable in the World
  view;
- users find "which host or runtime is unhealthy" and "where is pull request
  N" faster than in Town;
- the CI scale lane's counts and the fallback pass, and frame time is within
  budget on the owner's GPU machine.

Those checks also gate making it the desktop default (design D13).

## What Changes

- **A new view, World**, at `/world` with a globe icon, placed **before Town**
  in the desktop view switcher. It loads when first shown. The phone bar is
  unchanged in this change; the owner will decide the phone entry when the UI
  exists.
- **One vocabulary with World.** The view uses World's published facts and
  terms, and it diverges only where 3D needs it, saying why (design D3):
  - **Islands** are World's published host groups, following Group runtimes
    and the Hosts filter.
  - **Host and runtime states** are World's: `WorldHost.state` for a machine
    and `HostRuntime.state` for each runtime. Grey and read-only follow each
    node's published `stale` / `actionable` / `viewOnly` flags.
  - **Rooms and desks** follow published order and room and desk pins.
  - **Agents** go to the Office projection's destinations: their seat, their
    host's reception with its bounded queue, or the lounge. They use Town's
    marks.
  - **Pull requests** are trucks placed exactly by their published Warehouse
    bay.
  - **The bin's bus** shows the published close deadline. World's bus
    timing does not change.
- **Bridges** stay simple for beginners. A bridge is one plain lane with a
  gate for the connection's state, and it splits into a lane per runtime only
  when the runtimes disagree or the user zooms in (design D4).
- **Places share one model across views.** A place's contents, the World
  facts it shows, its actions and its cards and panels are one model shared
  by Town and the World view. Switching views keeps the open place. Each view
  draws its own art at its own fidelity under the style guide (#1534). Every
  future place change updates every view that shows the place.
- **Places open in place, in 3D.** A place adopts the World view's 3D art
  after its Town change ships. Until then, pressing it opens what Town opens
  today.
- **Art.** A calm low-poly diorama that follows Town's daylight and weather.
  Close-up characters appear inside places and near desks. Nothing moves
  unless a published fact changed; under calm or reduced motion, nothing
  loops.
- **Desktop default at merge.** The World view (3D) is the default on the
  desktop layout with a capable GPU. Town (2D) stays the default on phones,
  software-rendered GPUs and without WebGL2.
  - The switch ships when the feature branch merges, gated by the parity
    checklist in design D13.
  - It does not wait for drag gestures or the Idle time, Quests and Harness
    lenses, which are listed follow-ups (design D17).
  - Frame time is checked on the owner's GPU machine. CI stays GPU-free.
- **Visual quality** (Auto / High / Low) is a Settings registry entry. More
  per-browser presentation settings may follow.

The view adds no World fact, read, command or store. It adds per-browser
presentation settings, and one bin origin value (`world`) so the bin records
where an agent was binned (design D9).

## Capabilities

### New Capabilities

None. The World view's requirements join the spatial-view capability
`world-surfaces/town`, each named "World view …", so no new capability
folder is created before the view exists.

### Modified Capabilities

- `world-surfaces/town`:
  - the World view's grammar, layout, bridges, places, art, motion,
    accessibility, failure behaviour and settings;
  - places that open in place share one model across views (contents,
    facts, actions, cards), and a place change updates every view that
    shows it.
- `world-surfaces/shell-navigation`: the World view joins the views, placed
  before Town. On the desktop layout with a capable GPU it becomes the
  default view. This is rebased on `world-code-view`'s text.

## Impact

- **Branch.** Built in parallel on one feature branch, `feature/world-3d`,
  by one builder with review checkpoints (`tasks.md`). Main is merged in
  regularly. The branch merges to `main` once, with the default switch.
- **Browser:**
  - a view feature at `web/src/features/world/`;
  - the scene in `web/src/world/isles/`;
  - shared place models and cards in `web/src/world/places/`;
  - view-neutral rules extracted from `web/src/world/town/` into
    `web/src/world/spatial/`;
  - shell capability checks in place of `view === "town"`.
- **Service and shared:** `world` added to `BinView` (`shared/bin.ts`,
  `server/src/world/bin.ts`). Nothing else.
- **Budgets:** the web asset budget is raised once at the start of the
  feature branch, in raw bytes, and reviewed at merge. The startup budget
  changes with the default switch.
- **Dependency:** three.js, pinned, in the view's lazy chunk.
- **Docs at merge:** `docs/TUTORIAL.md`, README first run, Help, and capability
  notes.
- **Prototype.** The reference prototype `docs/design/world-view/prototype.html`
  is for builders, not a product. Its README lists its known gaps.
