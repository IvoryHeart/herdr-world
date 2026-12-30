# world-shipyard notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- Town harbour, the World view's harbour, Board Work Releases and shipyard
  CLI/API.

**Code:**

- `server/src/features/pulls/` (`herdr-world pulls`: open pull requests in the Warehouse's bays, from what World already read; no GitHub request of its own)
- `web/src/world/shipyard/shipyardModel.ts`
- `web/src/world/shipyard/ShipyardPipeline.tsx`
- `web/src/world/town/TownShipyard.tsx`
- `web/src/world/places/shipyard/useShipyardInPlace.tsx` (the harbour opened
  in place, one model for Town and the World view)
- `web/src/world/places/shipyard/shipyardInPlace.css`
- `web/src/world/town/TownShipyardPier.tsx`
- `web/src/world/town/townShipyardPierArt.ts`
- `web/src/world/isles/islesShipyard.ts` (the World view's harbour: on a
  desktop a look down over the piers, each pier's board beside its
  lighthouse; on a phone a notice wall of boards; and the walked pier;
  `web/src/world/isles/islesShipyard.test.ts`)
- `web/src/world/town/TownWarehouse.tsx`
- `web/src/world/shipyard/shipyardModel.test.ts`
- `web/src/world/town/TownShipyard.dom.test.ts`
- `web/src/world/town/townHarbour.test.ts`
- `web/src/world/town/townShipyardPierArt.test.ts`
- `web/src/world/ShipyardLighthouse.quick.browser.test.ts`
- `web/src/world/ShipyardPier.phone.quick.browser.test.ts`,
  `web/src/world/ShipyardPier.desktop.quick.browser.test.ts`
  (`web/src/world/testing/shipyardPierCases.ts`)
- `web/src/world/town/TownWarehouse.dom.test.ts`
- `server/src/shipyard/service.ts`
- `server/src/world/projects.ts` (the one project finder; the Library uses it too), `server/src/world/project-identity.ts` (naming rule, shared with usage)
- `server/src/world/projects.test.ts`
- `web/src/world/shipyard/ShipyardUnresolved.tsx` (red mark, reason, Retry or Open room), `web/src/world/worldOpenRequest.ts`
- `server/src/shipyard/github.ts`
- `server/src/shipyard/instances.ts`
- `server/src/shipyard/github.test.ts`
- `server/src/shipyard/service.test.ts`
- `server/src/service/shipyard.test.ts`
- `server/src/shipyard/`
- `server/src/cli/shipyard.ts`
- `web/src/world/shipyard/`

**Pitfalls:**

- Missing or stale release data grants no release authority.

## Usage reference

## Shipyard

- `herdr-world shipyard list|show` and the same-origin
  [Shipyard API](../../../docs/shipyard-api.md) read GitHub releases, tags, workflow health
  on the observed main commit and merged changes waiting after the release
  baseline. All authors count; membership follows the commit graph, not dates.
- Channels are stable or prerelease. Drafts and bare tags do not count as shipped.
  Missing, stale, diverged or shortened data stays explicit; it never means
  “nothing waiting” or permission to release. The existing GitHub Sources switch
  and service user's `gh` sign-in apply. Reads share a bounded cache and deadline.
- Running World listeners report their versions, ports and known source branches
  in a private per-user registry shared by default, including isolated previews;
  expired reports are stale and have no open action. Only fresh loopback reports
  provide navigation URLs, usable from the service machine. No remote host or
  port discovery runs, and agent runtimes are not treated as World deployments.
- V1 provides navigation links only: no release/tag creation or deployment
  changes. `herdr-world shipyard demo --scenario stale|limited --json` exercises
  synthetic rare states without a service or credentials.
- **Town harbour**: a wide Town ends at its right-most edge in the sea, which
  runs on off the map. The streets end at a stone promenade; one shipping lane
  per project crosses the water from it, each in its own colour (eight colours
  that repeat), named on a board with its flag at the pier's root. Projects are
  the ones open in World: each room or space (Herdr TUI or herdr-core, Unix or
  Windows) with a folder; a Git checkout's github.com remote (`origin` first)
  gives its lane, one per repository. A plain folder gives the repositories
  directly inside it (one level, never a home folder), and a room whose folder
  was deleted those its terminals work in; the one chosen in **Work → Releases** comes first. A project
  that closes leaves within about fifteen seconds and one that opens joins,
  without a reload; each lane appears as soon as its own read lands. A project
  gets a lane once World's read of its
  GitHub releases lists at least one published release. A project not read
  yet, with no release, or unreadable (GitHub off or signed out) has no lane or
  pier and stays in **Work → Releases**, which says why. On a lane, the hull on the slipway is the next
  release, with the count of merged pull requests waiting for it (`200+` when
  shortened, `?` unknown); the latest three releases are ships moored along the
  pier, newest first, prereleases with orange hulls and a green pennant while a
  World on this computer runs that version. The lighthouse at the pier's head,
  past the last berth and above every ship, is main's checks (green passing,
  red failing, yellow running, grey unknown); its lamp keeps a visible size
  however far out the view is zoomed. The sign and the lanes sit together,
  vertically centred on the harbour's side of Town.
  The Shipyard sign counts projects and those with main failing or out of date.
  Town never opens **Work → Releases** (Board keeps it): the sign opens the
  harbour in place, a board walks that project's pier, the hull walks it
  with the waiting card open and a ship with its release card open. A new
  release sails in once, only in its own lane, and is announced; the first
  read and a repository change stay still. More projects than the sea holds
  (about thirteen on a one-building town) end in a **+N more** lane listing
  the rest by name and state; each walks its pier (the **+N** lane's). Stale data fades a lane, greys its lamp and says
  **Out of date**; so does a failed read of that one project, keeping its
  last ships, and a failed read of World itself, and then every
  running World reads as stopped reporting without **Open**. GitHub off, no
  repository or no project with a release leaves an empty sea, without piers,
  and the sign says how to go on. A phone or portrait
  Town has the same harbour right of its stacked buildings and the library
  and observatory: drag or pinch to reach it; at home zoom the promenade and
  a whole pier fit across the screen. Calm Town
  and reduced motion stop the bobbing and
  sailing. Open pull requests are the warehouse's, not the harbour's.
- **Harbour in place** (change town-shipyard-pier, #1594): the Shipyard sign
  opens the harbour as a place that opens in place (world-surfaces `town`
  notes), path `Town › Shipyard`. It has no building: no wall fades and the
  sea stays undimmed. One line over the sign (`SHIPYARD_WORDS.harbourIntro`)
  says what each pier shows; the place reaches two tiles above the sign to
  hold it. Every drawn pier shows its full board (lane colour,
  main's tone, repository, the sign line and **Walk the pier**); the harbour
  master's hut on the promenade offers **Read GitHub again** for the chosen
  repository, and has a red mark while open projects have no GitHub repository,
  listed on its card (with GitHub off or signed out it opens Integrations in Town's
  window instead); **Another repository…** under the last lane is the
  Releases tab's own form and validation. Walking a pier (`Town › Shipyard ›
  <repository>`) grows it upward from its lowest row over the sea, by at most
  the first lane's rows (`TOWN_LANE_TOP`), never over Town's lots; Town's
  harbour steps aside (inert) while it stands, and Escape folds it back, a
  second Escape returns to Town. At the pier zoom the close-up art
  (`townShipyardPierArt.ts`, four art pixels per Town pixel) replaces the
  harbour art; the pier paints no water of its own, so Town's lit sea shows
  round it, and Town's lanes and sign under it are hidden while it stands
  (`useTownShipyardPier().covers`, `data-covered`). The camera settles on the
  pier and its boards. Stations in
  tab order: the board (sign line, last read, **Read GitHub again** for that
  repository; it becomes the chosen one), **Main's checks** over the berths
  (each run on main by name and state, failing first in red — `shipyardChecks`,
  `shipyardChecksLine`; up to six, then `+N more`; the card lists them in the
  same order; on a phone its cell is the pier's top strip), the lighthouse and the signal mast
  (one lamp per workflow run on main, up to four, then `+N`) both opening
  **Main's checks**, the slipway (**Waiting to ship**: the hull's planks are
  the proven merged pull requests; a shortened or unknown comparison never
  shows a complete count), the crates (the Warehouse's open pull requests in
  that repository, from `townWarehouse(...).parcels`; pressing them opens the
  Warehouse as its building does), up to six ships (**Release** card with its
  notes and Compare links and the Worlds running it) and the Worlds board
  (**Running Worlds**). Every word comes from `shipyardModel.ts`
  (`SHIPYARD_WORDS` and its label helpers) and cards reuse the Releases tab's
  stages (`ShipyardPipeline.tsx`); links open in a new tab and nothing
  creates releases, tags or previews. A release published while the pier is
  open launches from the slipway to the first berth and the others move one
  berth along; reduced motion and calm Town only mark it. A stale lane greys
  the lamp and its cards say **Out of date**. On a phone the cards are a
  bottom sheet and the labels keep their first line; the harbour opens at
  its width from its sign (drag down for more lanes), each full board lying
  over its lane, and every board, station and ship takes presses over its
  own cell of at least 44 px (`townPierHits`, the control's `hit`), down
  to a 360 px wide phone (`TOWN_PIER_PHONE_WIDTH`). On a
  wider screen a board past its pier's head grows to its words. Lanes
  arriving while a pier is walked move it; the camera follows it. The harbour draws no
  agents.
- **Work → Releases** (Board's Work lens): main's checks,
  waiting changes, shipped releases and running Worlds, with links to GitHub
  and **Open** only for fresh loopback Worlds (usable on the service machine).
  Waiting changes list the merged pull requests the commit graph proves and
  the total commit count; World does not guess which commits were pushed
  directly. The repository select lists the open projects
  and starts at the first with a release; only repositories GitHub lists a
  release for, and the chosen one, are read. Under it, each open project without
  a GitHub repository has a small red mark, World's one-line reason and
  **Retry** (its folder could not be read, or its host has no Git) or **Open
  room**; folders past World's bounds (64 open, 128 inside one) are counted. A repository typed in **Another repository…**
  is one extra lane while it is chosen; the choice is remembered per browser. **Read GitHub again** forces one bounded refresh.
- Testing only: `?shipyardFixture` (or `=failing|stale|limited|off|empty|offline|ship`)
  shows synthetic data without GitHub, three projects with releases and one
  (`example-org/notes`) with none, so no lane, plus `scratch-notes`, whose
  folder could not be read; `=many` shows sixteen with releases, more lanes than a town's
  sea holds, and three open folders not read. The page drops the parameter at once.
  `offline` answers once, then fails every read as if World stopped answering.
  The switch is `web/src/world/shipyard/shipyardFixtureSwitch.ts`, the only
  part in World's startup load; the synthetic pipeline
  (`shipyardFixture.ts`) loads with the first read.
  `ship` is `ready` until **Read GitHub again** on `example-org/widgets`, whose
  next read publishes a new release: press it on the walked pier to watch the
  release ship.
