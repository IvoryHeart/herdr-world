# World town

## Purpose

Define the user-facing town contract across World views, preserving qualified runtime ownership and explicit failure behavior.

## Requirements

### Requirement: Shared Town and Board fact projections

Town and Board SHALL offer Attention, Idle time, Spend, Pull requests, Quests and
Harness lenses from the same qualified facts.

#### Scenario: Shared Town and Board fact projections acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** Missing data SHALL remain distinct
  from zero. Choosing a lens SHALL change presentation without changing agent
  state or placement. Town search SHALL mark and frame admitted matches while
  retaining navigation to them; offscreen attention arrows and Next SHALL open
  the same qualified agent as the shared attention list. Working-agent thought
  bubbles SHALL use current reported work, without inventing work for unknown agents.

#### Scenario: A fact is unavailable or a host becomes stale

- **WHEN** a lens has no current usage, activity or linked-work fact for an entity
- **THEN** its mark explains missing or stale data rather than asserting zero,
  and the lens supplies no additional operation authority

### Requirement: Town economy and pull-request projections

Town SHALL show today's numeric usage and estimated cost at city, host, room
and desk scope from the shared usage response and UTC windows.

#### Scenario: Town economy and pull-request projections acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** Stale readings
  SHALL be left out of fresh totals; partial coverage, missing hosts and pricing
  limits SHALL remain explicit. Unattributed usage already included in the city
  total SHALL NOT be added a second time or guessed onto a room. Boards SHALL
  offer a short caveat line with the full explanations available on hover or focus.
  The warehouse on the harbour shore (world-shipyard) SHALL project the user's
  open pull requests from Sources in World's pull request bays and open in
  place to them (Warehouse inside); it SHALL NOT own another source poll,
  bay, readiness rule or merge authority. Closed/unconfigured/error Sources SHALL
  remain distinguishable from an empty successful result.

#### Scenario: A merged pull request leaves the warehouse

- **WHEN** a subsequent admitted Sources observation reports a displayed PR merged
- **THEN** its crate leaves the open yard and its card and merge history use the
  same source identity, without treating an absent or failed observation as a merge

### Requirement: Reception filters move bodies without changing attention

Town SHALL keep one shared default reception-mark filter with optional overrides
by connection ID.

#### Scenario: Reception filters move bodies without changing attention acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** Blocked, asking and finished marks MAY each be admitted or
  left at their desk. This preference SHALL be persisted by World's UI settings
  and adopted across devices; a browser cache SHALL yield to service state.
  Failed optimistic writes SHALL restore the last confirmed value unless a newer
  local edit or service publication has superseded them. Reception choices SHALL
  NOT change agent facts, room counts, Board/Desk lanes or Needs you counts.

#### Scenario: An earlier save succeeds while a later save is pending

- **WHEN** save A succeeds while a newer local save B is pending, and B then fails
- **THEN** the browser restores A as the last confirmed preference
- **AND** an older acknowledgement cannot supersede a newer confirmed save or service publication

#### Scenario: A newer service preference overtakes a failed save

- **WHEN** a browser's pending save fails after a newer preference is adopted
- **THEN** the old failure does not restore the superseded preference

### Requirement: Durable Town room placement

Town room spots SHALL use the shared Board layout and qualified workspace card
identities, preserving layout-ID inheritance and serialized persistence. Drag,
neighbour moves, Tidy and Undo SHALL share per-room authority independent of
rename, preserve fixed spots and retain native ancestry. Only TUI rooms SHALL
synchronize Spaces order on their exact connection and generation. Undo SHALL
use current layout and authority and refuse unsafe conflicts.

#### Scenario: Placement authority follows each room's runtime

- **WHEN** drag, Move before/after, Tidy or Undo evaluates a room
- **THEN** a live TUI room can move when its owning connection can reorder workspaces
- **AND** a live core room, including an app space, can move using only its World spot
- **AND** stale or unavailable rooms stay in place, including when another room
  would overlap them; other movable rooms arrange clear of their spots
- **AND** World spots stay within the room's building without moving native
  workspaces or agents

#### Scenario: Another device edits room placement

- **WHEN** one browser saves positions or attempts Undo after another edit
- **THEN** other devices adopt the saved layout and a conflicting conditional
  Undo reports the conflict without silently restoring obsolete positions

#### Scenario: A core app space leads a mixed machine building

- **WHEN** a machine building has a core app space first in reading order and
  live TUI rooms, and the user chooses Tidy rooms then Undo
- **THEN** Tidy rearranges the rooms without a rename refusal and Undo restores
  their spots; only the TUI rooms synchronize Spaces order
- **AND** One per runtime applies the same authority and Undo rules to each building

#### Scenario: A room is unavailable during placement or before Undo

- **WHEN** Tidy, Undo, a drag or a neighbour move encounters an immovable room
- **THEN** that room retains its spot and other moved rooms remain clear of it
- **AND** Tidy and Undo name skipped rooms and their current unavailability reasons
- **AND** a fully movable building produces no skipped-room warning

### Requirement: Closure queues keep presentation separate from execution

Town's bin and bus SHALL show the shared qualified close intents and their
deadline, with a bounded queue at each stop; an agent dropped on a stop SHALL
wait there. Leaving the view SHALL NOT cancel or duplicate execution. Undo
before dispatch SHALL cancel the intent by its state-conditioned effect rule;
uncertain closure SHALL NOT be replayed. The deadline SHALL be one World fact,
shown by every view: the bus back at Apartments at its speed over one route
past every stop with riders.

#### Scenario: Reconnect while an agent waits for closure

- **WHEN** a browser reconnects or switches views before the shared close deadline
- **THEN** it observes the existing intent and remaining deadline without creating another close

#### Scenario: A farther stop closes later

- **WHEN** one agent waits at a stop near Apartments and, separately, another
  waits at a stop farther along the roads
- **THEN** the farther agent's countdown is longer, by the extra distance at
  the bus's speed
- **AND** Town's stops and the bin in every view show the same countdown

#### Scenario: Riders at two stops

- **WHEN** agents wait at two different stops for the same bus
- **THEN** its trip is timed by the bus's one way past both stops and back,
  not by the way to either stop alone

#### Scenario: Different layouts measure one trip

- **WHEN** two browsers with different Town layouts measure different routes
  for the same waiting agents
- **THEN** World keeps the first measure, so the deadline does not change back
  and forth between them
- **AND** both browsers show the bus's distance from that one route

#### Scenario: Agents dropped on two stops

- **WHEN** one agent is dropped on one Town bus stop and another on a
  different stop
- **THEN** each walks to the stop it was dropped on and waits there, in every
  Town and after a reload; World keeps the stop with its bin entry as a
  building corner, so it stays the same stop as Town grows or reflows
- **AND** the bus calls at both stops before it goes back to Apartments

#### Scenario: The dropped stop is gone

- **WHEN** a Town has no stop at the building corner World kept for a waiting
  agent, or the agent was put in the bin from the bin itself, a menu or Board
- **THEN** it waits at the stop nearest its room

### Requirement: Town scene

Town SHALL present a town in which each presented host is one building along a
road, each admitted Herdr workspace of that host is a room on a carpet inside its
building, and each admitted tab is a desk in its room.

#### Scenario: Town machine buildings acceptance rules

- **WHEN** World presents Town for a machine with more than one runtime or
  connection
- **THEN** by default the runtimes of one machine (its Herdr TUI and
  herdr-core) SHALL share one building through a display-only building key,
  each room naming its runtime there with an icon before its name on its
  plate and its overview card (a terminal window for the Herdr TUI, a diamond
  for herdr-core, told apart by shape as well as colour) whose tooltip names
  the runtime on hover, keyboard focus or a tap, and whose words stay in the
  room's accessible label. Move menus SHALL show the same icon beside a
  room's name and add the runtime in words only where two entries would
  otherwise read the same. A building of one runtime SHALL show no runtime
  icon. World's Group runtimes setting (one per machine, the default, or one
  per runtime) SHALL restore a building per runtime. The building key SHALL
  NOT change any entity's host key, qualified references or actions, which
  stay on the owning connection and generation. Two Herdr TUI connections to one endpoint SHALL present its
  rooms once, preferring the writable connection.

#### Scenario: One machine, two runtimes, a duplicated connection

- **WHEN** a machine has two Herdr TUI connections to one socket and a
  herdr-core, and Group runtimes is one per machine
- **THEN** Town shows one building for the machine with each TUI room once and
  every core room, each room naming its runtime with its icon
- **AND** each room's Move handle, arrows, Rename, Close and New agent act on
  its own runtime's connection and generation

#### Scenario: Town scene acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** A desk SHALL be a table
  with one seat per admitted pane up to four drawn seats, sized to its panes: a
  one-pane desk SHALL be a solo desk, a two-pane desk a small table with one seat on
  each side, and three or four panes a four-seat team table; an agent pane SHALL show
  its agent character at its seat while seated, and a non-agent pane SHALL show a
  screen without a character. Panes beyond the drawn seats SHALL remain
  individually reachable through an exact count and chooser. Each building SHALL
  contain a lounge and a reception, and the reception SHALL show the user behind
  its counter. Scene position SHALL NOT change an entity's authoritative host,
  workspace, tab or pane ancestry.

  A room's nameplate SHALL stand above the room, outside its floor, so that no
  desk or agent of the room's top row is under it, and every agent SHALL stay
  reachable by mouse and touch while no card is open. It SHALL fit within its
  projected room width with padding.
  Only the name SHALL truncate, at its end, with the full name available as a
  tooltip and accessible label. The leading editable colour swatch, ACTIVE/TOTAL
  agent count and trailing blocked badge SHALL retain their contents. ACTIVE SHALL
  sum the room's existing per-agent working and blocked semantic status counts,
  as used by the Town board. TOTAL SHALL count its canonical observed agents,
  including done, idle and unknown reports, and exclude plain terminals. Done or
  finished agents (seen or unseen), idle agents and unknown agents SHALL NOT count
  as active. Needs-you items such as open asks SHALL NOT add to either agent count.
  The counter SHALL explain its working/waiting breakdown in a tooltip and accessible
  label. Its numerals SHALL be tabular, its total fraction muted, and its whole count
  muted when ACTIVE is zero; it SHALL stay fixed ahead of the blocked badge while
  only the room name truncates. One card SHALL
  appear below the plate on a click or tap of its title, or Enter or Space on
  the focused plate; hover and keyboard focus alone SHALL NOT open it. Another
  click on the title, a press outside the plate or Escape SHALL close it, and
  at most one room's card SHALL be open at a time. A press on the runtime
  icon SHALL show only its tooltip, and dragging the name or the Move handle
  SHALL move the room without opening the card. The card holds
  the Town board's numbers for that room without its agents list (working,
  needs-you, finished and quiet counted as the board counts them, its agents,
  and its economy today from the harness usage of its exactly qualified Herdr
  workspace), then Rename and Close with targets at least 40 CSS
  pixels wide and tall. These controls SHALL NOT reserve name width while hidden.
  A table's nameplate SHALL open the same kind of card for that table on hover,
  focus or a touch, from the same summary read model and the usage of its
  exactly qualified Herdr tab. The card SHALL read usage only once opened. Hovering the table itself
  on the canvas SHALL open that card without covering the table; on a touch
  screen, one tap on a table with a live default pane SHALL open that pane; on
  any other table, a tap whose card is closed SHALL open the card instead, and a
  second tap SHALL do what a tap does. Opening a table SHALL open its default
  pane: its only pane, else its focused pane, else an agent there that needs the
  user, else its most recently active pane; only a table with more panes than
  drawn seats and none focused SHALL open the chooser.
  Live Herdr TUI and herdr-core tables and panes SHALL open alike, by the Agents
  open preference; a view-only reason SHALL appear only on the review controls it
  limits, never as a refusal to open. At the
  overview level, where rooms show cards instead of plates, a mouse anywhere over
  a room or its card SHALL show the room's numbers, as its plate's card does,
  below its card without taking the pointer from the town when the summary fits
  inside the visible area. When its content exceeds that area, the summary SHALL
  accept wheel and scrollbar input to reach every row, SHALL remain visible while
  the pointer is over it, and SHALL NOT pan or zoom Town while scrolling.
  The dashed empty-seat **+** inside a room
  SHALL open the existing launcher with that qualified room selected; Terminal
  SHALL be its first choice for a plain tab, alongside profiles and agent kinds.
  The plate SHALL NOT contain a separate New agent text button. If the selected
  room or captured generation is unavailable, the launcher SHALL require a deliberate
  choice of a current room before creation; an unqualified launcher entry MAY default
  to an available room.

  A building for a host whose topology is cached after failure SHALL be visibly
  stale and its entities SHALL be non-actionable. Town SHALL NOT invent activity,
  cost, completion or project data when no authoritative state or optional provider
  supplies it.

#### Scenario: A room's plaque opens its card on a click

- **WHEN** the user hovers a room's plaque, then clicks its title, then clicks
  the title again
- **THEN** hovering opens nothing, the first click opens the room's card below
  the plaque, and the second click closes it
- **AND** while the card is closed every agent in the room's top row takes a
  click or tap

#### Scenario: Several hosts with different workspaces

- **WHEN** three filtered hosts expose different numbers of workspaces, tabs and panes
- **THEN** Town shows three buildings, each containing exactly its host's rooms,
  desks and seats with qualified identities, and no room appears in another host's building

#### Scenario: A tab has more panes than drawn seats

- **WHEN** a tab contains six admitted panes
- **THEN** its desk draws four seats, shows the exact count of six, and the two
  remaining panes stay individually selectable through the chooser

#### Scenario: A host's runtime fails

- **WHEN** a presented host's connection fails and Town retains its cached topology
- **THEN** its building is marked stale, its desks and agents cannot start
  operations, and other buildings remain fully usable

#### Scenario: No observation provider is configured

- **WHEN** no optional provider supplies cost, activity or project data
- **THEN** Town shows authoritative Herdr state only and omits or labels the
  unavailable figures instead of showing estimates

#### Scenario: Overview summary exceeds the visible height

- **WHEN** a hovered room's overview summary is taller than the area left by
  the viewport, navigator and top bar
- **THEN** the summary stays inside that visible area and exposes a scrollbar
- **AND** moving the pointer onto it keeps it open after canvas hover clears
- **AND** wheel or scrollbar input can reach its last row without moving Town
- **AND** leaving both the room and summary hides it

#### Scenario: Overview summary fits the visible area

- **WHEN** a room's overview summary fits entirely inside the visible area
- **THEN** the summary passes pointer input through to Town

### Requirement: Stable Town placement

Town SHALL derive room order from Herdr's native workspace order and desk order
from Herdr's tab list order within each workspace, which Herdr keeps when a tab
moves (a tab's number is not its position).

#### Scenario: Stable Town placement acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** Desk slot i of a room SHALL be the
  room's i-th drawn tab, in reading order, so a reorder in Herdr, Spaces or Town
  moves desks. A room's capacity SHALL step through a
  bounded set of grid sizes that always leaves at least one free desk spot, or two
  adjacent action spots while Fold is available: a room grows square until it
  reaches its shape's width (four desks on a phone, six on
  portrait and mid-width screens, eight on wide screens) and then extends
  downward, and its building grows around it. A folded room SHALL use a native-order
  prefix of 24 desks. Each Expand action SHALL raise the room's target by about 20
  desks, up to all observed desks; Fold SHALL restore the 24-desk target in one
  action and allow the room to shrink, while retaining pinned cells and its
  building column. There SHALL be no hard expanded desk ceiling: repeated Expand
  actions SHALL eventually reveal every observed desk. While partially expanded,
  the room SHALL offer Fold alongside Expand, with separate non-overlapping targets
  of at least 40 CSS pixels, so one Fold click can restore the folded target at any step.
  An ordinary or explicitly expanded room's size SHALL follow its current desks
  and shrink when tabs close. An expanded room SHALL remain expanded after
  closures, including at or below 24 desks, until the user folds it. A folded
  room SHALL show exactly the first 24 observed tabs
  (or all tabs when fewer exist) in the same native tab order as Spaces. Each
  expansion SHALL append the next native-order prefix of up to 20 tabs. Activity,
  selection, pins and recent tabs SHALL NOT promote later tabs across this boundary.
  Changing agent status SHALL NOT change which tabs are shown. Existing pins MAY
  retain the cells of admitted desks, but SHALL NOT admit hidden tabs.
  Town SHALL count every currently hidden desk on its bottom-right **» +N** tile,
  beside the same-height new-seat tile, using two reserved cells without overlap.
  The tile SHALL show a red exclamation at its top-left when hidden desks have
  blocked calls or open questions from placed, qualified asking identities, and
  a green tick at its top-right when hidden desks have unreviewed completions.
  These indicators SHALL use Town's shared attention calls after the finished/seen overlay
  and the indexed qualified Ask source, not raw done status or actor labels. They
  SHALL have accessible descriptions and no extra visible numbers, and SHALL clear
  when those desks are revealed or their attention items are removed or reviewed.
  The room plaque SHALL continue to count agents across all tabs, including hidden ones.
  Zooming into a room taller or wider than the usable view, from its
  card or with Zoom in, SHALL open at its first desks. While a
  scene is live, a topology change SHALL NOT reorder rooms or move a desk to
  another room: a tab Herdr adds last SHALL take the first free spot of its room
  without moving other desks, and a closed tab SHALL leave no gap: the desks after
  it in reading order SHALL close up in their existing order while the desks
  before it keep their spots. A room that reaches a new capacity step MAY shift
  later rooms and rows of the same building without reordering rooms, and its
  desks MAY reflow to the step's columns. Ordinary and explicitly expanded rooms
  SHALL resize to their current desk count; expanded rooms SHALL retain their
  expanded state until Fold. Room placement SHALL be re-derived from native order when the scene is
  rebuilt. Town SHALL take its shape from its container's size rather than one
  breakpoint: on a phone, rooms up to four desks wide SHALL form three columns,
  spread across the building rather than one long column, and buildings SHALL
  stack in one vertical column; on a portrait screen or a half-width window, rooms
  SHALL be up to six desks wide and buildings SHALL stack (or share a street when
  the window is landscape); on a wide screen, rooms SHALL be up to eight desks
  wide and buildings SHALL share one street. Outside phones, each building SHALL
  choose its rooms per row from its rooms' count and sizes so its floor is close
  to square (about 1:1 to 4:3, wider than tall), up to what fits the view's width
  (two to five), so a small building stays compact and a large one gets more
  columns. A browser-local Rooms per row setting (Auto, 2, 3, 4 or 5; Auto by
  default) SHALL apply a chosen count to every building, phones included, live
  and without a reload. Rooms SHALL fill their building's columns in workspace
  order, and while a scene is live each room SHALL keep its column while its
  building's rooms per row stays the same, so a room that grows moves only the
  rooms below it in that column. Rooms without a saved spot SHALL fill the
  building's rows around rooms that have one, so a saved spot never narrows a
  building below its rooms per row. The lounge SHALL stay
  above the rooms, and the lobby and reception below them. A reflow that would move rooms
  or buildings due to background topology changes SHALL wait while the user
  presses, scrolls or zooms and until a short pause after, and the camera SHALL
  then follow the room in view so it stays where it was. An explicit Fold or
  Expand request SHALL apply its admitted desks and layout immediately, without
  waiting for that ambient quiet period.

#### Scenario: A large building stays about square

- **WHEN** Town is about 1100 px wide and a host's building holds about twenty
  rooms, one of them moved to a saved spot
- **THEN** on Auto the building takes more than two rooms per row and its floor
  is about square, and the moved room keeps its spot
- **AND WHEN** the user sets Rooms per row to 4 and then to 2
- **THEN** the building reflows to four and then two rooms per row at once

#### Scenario: A user expands while the reflow guard is active

- **WHEN** the user taps Expand or Fold during the interaction quiet period
- **THEN** the requested room layout updates without waiting for that period
- **AND** a subsequent background topology change still waits for a pause

#### Scenario: A tab is created while the user watches

- **WHEN** a new tab is admitted in a room that has free spots
- **THEN** the new desk appears in the first free spot and every other desk and
  room keeps its position

#### Scenario: A tab closes in the middle of a room

- **WHEN** a tab whose desk sits between other desks closes
- **THEN** the desks after it close up in order, the desks before it keep their
  spots, and the room keeps no empty gap

#### Scenario: An ordinary room shrinks after a tab closes

- **WHEN** a tab closes in an ordinary room
- **THEN** the room resizes to fit its remaining desks

#### Scenario: An expanded room shrinks after tab closures

- **WHEN** tabs close in an explicitly expanded room
- **THEN** its room resizes to fit its remaining desks and stays expanded
- **AND WHEN** the user folds the room
- **THEN** it shows its folded desks while retaining pinned cells and its
  building column

#### Scenario: A room fills its capacity step

- **WHEN** a room's last free spot is taken
- **THEN** the room grows to the next capacity step with a free spot, rooms keep
  their order, and desks keep their room and their order

#### Scenario: Agents fill a room past its old size

- **WHEN** a room has 24, 50 or 100 tabs
- **THEN** a 24-tab room draws a desk for every tab, and a larger room draws its
  24 busiest and newest desks with Expand on its plaque
- **AND WHEN** the user expands the 100-tab room
- **THEN** it extends and draws a desk for every tab, the newest included, on a
  phone, a half-width window, a wide screen and a portrait monitor, and Fold
  returns it to 24

#### Scenario: A room grows while the user watches

- **WHEN** a room gains enough tabs to grow while the user holds the town
- **THEN** no room or building moves until the user lets go and pauses, and
  then the rooms below it in its column move down while the room in view stays
  where it was

#### Scenario: Tabs are reordered outside Town

- **WHEN** the user moves a tab to the front of its workspace in Spaces or in
  Herdr
- **THEN** that tab's desk takes its room's first slot and the desks before its
  old slot shift one slot on, once Herdr reports the new order

### Requirement: Town zoom levels

Town SHALL present town, overview, room and desk levels over the same
placement, selected by on-screen size.

#### Scenario: Town zoom levels acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** The town level SHALL show roofs with host
  summaries. The overview level SHALL show one status card per room with its name,
  desk count, working count, a status distribution, a waiting count when non-zero
  and a project signal line when a provider supplies one, plus one reception board
  per host showing waiting agents. The room level SHALL show tables with a status
  mark per seat. The desk level SHALL show characters, screens and animation with
  per-seat targets. Waiting attention SHALL be visible at every level. Status SHALL
  be conveyed by text or accessible names in addition to colour. The desktop
  default view SHALL fit every presented building at the overview level; the phone
  default view SHALL fit the first building's width. When the presented rooms are
  too many for readable cards at the fit-all zoom, the desktop default MAY fit
  every building at the town level instead, with cards appearing as the user
  zooms in. Only on-screen buildings need to keep their room cards, plaques and
  reception boards in the document.

  Activating a room at the overview or room level SHALL zoom to that room, and a
  double tap or double click SHALL zoom in at its location. Zoom controls SHALL
  remain available as visible buttons.

#### Scenario: Read the whole office at a glance

- **WHEN** the user opens Town on a desktop with three hosts and twenty-four rooms
- **THEN** every room's status card and every host's reception board are visible
  without panning, and rooms with waiting agents show their waiting count

#### Scenario: Open a town too large for room cards

- **WHEN** the user opens Town on a desktop where the presented rooms are too
  many for readable cards at the fit-all zoom
- **THEN** every building is visible under its roof with its host summary, and
  zooming in shows the room cards of the buildings on screen

#### Scenario: Zoom from a room card to its desks

- **WHEN** the user activates a room's status card
- **THEN** Town zooms to that room and its tables, seats and agents become
  individually targetable

#### Scenario: Zoom out past the overview

- **WHEN** the user zooms out beyond the fit-all view
- **THEN** roofs cover the buildings and each roof shows its host's room and desk
  counts while the reception boards keep showing waiting agents

<a id="requirement-durable-owner-asks-from-crew-panes"></a>

### Requirement: Town agent locations

Town SHALL seat working and unknown agents at their pane's seat unless they have an open user ask placed on their terminal.

#### Scenario: Town agent locations acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** A blocked agent
  SHALL move to its host's reception and queue in order of when it became blocked,
  oldest first, within a bounded number of queue positions; further blocked agents
  SHALL stay at their seat with a waiting cue and the reception SHALL show the exact
  overflow count. A done agent SHALL also go to its host's reception, queued after
  the blocked agents, show a completion marker, and leave finished work on its
  desk until its status changes or the user checks the completion by opening its
  terminal or marking it reviewed; a checked agent SHALL then go to the lounge.
  Because Herdr may report a finished agent as idle, Town SHALL also treat an
  agent it observes going from working or blocked to idle as done until checked.
  A check covers one completion: when the agent works, asks or finishes again,
  its next completion SHALL be unchecked. The World service SHALL hold checks in
  world.sqlite through World IDs and verified source bindings, so every browser
  of that World shows the same checks, including for a finish Town inferred. The
  service SHALL end a check when its own host reads show that agent working or
  blocked, and SHALL ignore a check made while they do, so no browser's late
  view can end or create a check for the wrong completion. Checks SHALL survive a
  World restart or runtime replacement, remaining unresolved until the original
  terminal and captured session (when known) are verified. Complete current absence,
  a positive known session replacement or later native completion progress SHALL
  clear them; lower native progress SHALL NOT clear a newer check. Town, Desk and Needs you
  SHALL read one reviewed record: a completion is checked when Desk's review mark
  names its current stop or the service holds such a check for its terminal.
  Marking it reviewed in any view SHALL write Desk's review mark for the stop
  whose report is shown when Desk can name that stop (the service saw it end, or
  Herdr reports the agent's last activity), and otherwise this check; a mark the
  service did not save SHALL be reported and leave the completion unchecked.
  Town's peek SHALL mark the stop whose report it shows: Mark reviewed SHALL wait
  while a new stop's report is read, offer Retry when that read fails, and confirm
  only a mark the service saved. Checks SHALL NOT represent approval or mutate Herdr. A desk SHALL show its sole
  agent's Herdr name when exactly one named agent occupies the tab; otherwise it
  SHALL show the tab label, or `Tab N` when the tab has no label. Each seat SHALL
  show its agent's or terminal's name at the desk level. An idle agent SHALL move to a lounge spot in its
  building, or remain seated with an idle cue when no spot is free. When an
  agent's status changes, it SHALL move to its new location, and an answered agent
  SHALL return to its seat. Location and movement SHALL be presentation only: they
  SHALL NOT delay operational state, and every agent SHALL keep its exact qualified
  pane target wherever it stands.

  An agent with an open ask placed against its current connection, runtime,
  terminal and agent session SHALL wait at reception with a quiet question mark.
  Urgent blocking SHALL keep its exclamation mark and priority over quiet asks;
  unchecked finishes SHALL follow both. Opening the asking agent SHALL preserve
  the ask. Answering or withdrawal SHALL remove its question marker and restore
  its normal status-based location. These cues SHALL respect existing scene and
  queue bounds without changing the native-order desk prefix. Hidden asking
  agents SHALL remain represented by reception counts, the Needs you tab and
  Summary. Board and Desk SHALL show the same qualified question mark, and Desk
  SHALL include a current asking agent in Needs you regardless of working/idle
  status. A reception question letter SHALL open the Needs you tab at its question in one action. An
  asking shell pane, such as the watcher, SHALL receive a reception entry
  and Board/Desk marks without inventing an agent harness or changing Herdr status.

#### Scenario: A desk has one named agent

- **WHEN** a tab named `Claude` contains exactly one agent named `example-seat`
- **THEN** its desk nameplate shows `example-seat`

#### Scenario: A desk's agent has no Herdr name

- **WHEN** a tab named `Claude` contains one agent with no Herdr name
- **THEN** its desk nameplate shows `Claude`

#### Scenario: A tab contains multiple agents

- **WHEN** a tab named `Claude` contains more than one agent, even if one has a
  Herdr name
- **THEN** its desk nameplate shows `Claude`

#### Scenario: A tab has no name to fall back to

- **WHEN** a tab has no name and does not contain exactly one named agent
- **THEN** its desk nameplate shows `Tab N` using the tab's number

#### Scenario: An agent asks for input and is answered

- **WHEN** a working agent becomes blocked and the user answers it
- **THEN** the agent walks to its host reception and joins the queue in age order,
  and after the answer it walks back to its seat while its pane identity and
  terminal target stay unchanged

#### Scenario: More agents are blocked than queue positions

- **WHEN** a host has more blocked agents than its reception's queue positions
- **THEN** the oldest fill the queue, the rest show a waiting cue at their seats,
  the reception shows the exact total, and every blocked agent remains reachable

#### Scenario: An agent finishes

- **WHEN** an agent becomes done
- **THEN** it walks to its host's reception behind any waiting agents and shows a
  completion marker, and inspecting it does not change Herdr state

#### Scenario: A completion checked on one device

- **WHEN** the user checks a finished agent's completion on a phone while the
  same World is open on a desktop
- **THEN** the desktop shows that agent as checked too, and when the agent
  works or asks again both devices show its next completion unchecked

#### Scenario: World restarts with checked completions

- **WHEN** the World service restarts
- **THEN** saved Desk reviews remain unresolved until fresh terminal and known
  session verification, and every browser shows the same verified review
- **AND** unknown sessions receive fresh current stops without inherited review

#### Scenario: Upgrade from separate completion checks

- **WHEN** World upgrades legacy completion receipts after compatible Chat delivery
- **THEN** only fresh same-source/terminal/known-session/unchanged native sequence
  proof converts them into the current Desk review; unknown receipts may need
  review once again
- **AND** the old completion API and browser fallback are absent; missing Desk
  stop metadata refreshes authoritatively and remains retryable if unverified

### Requirement: Pinned Town desks

The user SHALL be able to pin and unpin a Town desk from its agent window's
menu.

#### Scenario: Pinned Town desks acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** Herdr TUI pins SHALL be World-owned view settings saved on the World
  service by tab. A herdr-core desk SHALL be pinned while any of its terminals
  has `herdr.pinned`: pinning SHALL pin its agents, or all terminals when it has
  no agents, and unpinning SHALL clear every terminal's pin through that exact
  current connection. World SHALL derive core pin state from those labels and
  save only the World pin rank, without a second authoritative pin flag. Pins
  SHALL remain separate from Spaces' browser-local close-protection pins.

  Admitted pinned desks SHALL show pins and take their room's first seats in
  saved pin-rank order; other desks SHALL follow in native tab order. Dragging a
  pinned desk onto another pinned seat in the same room SHALL reorder its rank
  without unpinning it. A saved legacy cell SHALL NOT fix its seat. An agent at
  a pinned desk SHALL NOT go to the lounge: it SHALL leave its seat only for
  reception, when blocked or done and not yet checked, and SHALL return to its
  seat once checked or answered. A pin SHALL follow its tab to another workspace
  and SHALL be dropped when its tab closes. When a room has more desks than Town
  presents, admission SHALL remain the native tab-order prefix. A pin or selection
  SHALL NOT promote a hidden tab across the fold boundary. Pin ordering SHALL
  apply only among admitted tabs; expanding SHALL reveal the next tabs in
  order, including any hidden pinned or selected tab.

#### Scenario: A pinned agent finishes and is seen

- **WHEN** an agent at a pinned desk finishes and the user checks it
- **THEN** it waits at reception until checked and then walks back to its seat,
  never to the lounge

#### Scenario: A pinned desk in a crowded room

- **WHEN** a pinned or selected tab lies outside a crowded room's visible prefix
- **THEN** it remains hidden without displacing an earlier tab, and successive
  expansions reveal it in native tab order
- **AND** refolding restores the first 24 tabs without pin or selection promotion

#### Scenario: A room reflows around pinned desks

- **WHEN** tabs are added or reordered in a room with pinned desks
- **THEN** admitted pinned desks take its first seats in pin-rank order and
  the other desks follow in native tab order

#### Scenario: Reorder a pinned desk

- **WHEN** the user drags a pinned desk onto another pinned seat in its room
- **THEN** the saved pin order changes and both desks remain pinned

#### Scenario: Another core client changes a pin

- **WHEN** Herdr's app changes a terminal's `herdr.pinned` label
- **THEN** Town and Board derive the core tab's pin from the observed labels
  without retaining a conflicting World pin flag

### Requirement: Town summary

Town SHALL derive its board sign, its phone counts chip and its summary window
from one summary read model built from Town's attention entries, so they
show the same attention items and needs-you count as the reception tray and
the Needs you counter.

#### Scenario: Town summary acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** Needs-you SHALL count blocked agents plus open questions as separate
  items, including when one blocked agent also raised a question. Reception as
  a place continues to seat agents. Host and room counts describe agents;
  questions SHALL NOT acquire a guessed host or room. The board sign SHALL count
  the whole town, every building, from that read model and never from the
  scene's admitted rooms or desks: agents working, finished and quiet, items
  needing the user, every agent in the town with its number of buildings, and
  spend when a metrics provider reports it. Its Summary action, and
  on phones its counts chip, SHALL open a Town summary window in the shared
  window frame. Launching an already-open Summary SHALL restore and raise it
  through the shared window manager. It lists, in this order: open questions using the shared Ask
  cards and answer action, then blocked agents with their reason, waiting age
  and one action; unreviewed finishes with when each was last
  active when Herdr reports activity times, never presented as the finish time; every host with its rooms and their counts (needing
  the user, working, finished, quiet, unknown), where activating a room moves the
  Town camera to it, admitting the qualified requested room while preserving the
  selected room. A room request SHALL wait for renderer setup and its admitted
  layout, be consumed once, and retrigger for a later click on the same room.
  The list SHALL use the complete room roster, including rooms outside the current
  presentation bound. Blocked entries SHALL show the supplied state label, with
  "needs you" only as a fallback. Spend lists each model with its source and age. Without a
  metrics provider the summary SHALL say there is no cost data and SHALL NOT show
  zero spend.

#### Scenario: One count everywhere

- **WHEN** two agents are blocked, one of them also has an open question,
  and one agent has an unreviewed finish
- **THEN** the board sign, phone chip, reception tray, Needs you counter and summary all
  show three items needing the user, with one finished agent in the summary
- **AND** answering that question updates every needs-you count to two while
  both blocked agents remain waiting

#### Scenario: Go to a room from the summary

- **WHEN** the user opens the Town summary on a phone and activates a room
- **THEN** the summary closes and the Town camera shows that room

### Requirement: Town agent identity

Town SHALL derive an agent's identity from its connection profile and the agent
session identity reported to Herdr when present, and otherwise from its qualified
pane. Its appearance SHALL be a deterministic function of that identity. The agent
profile SHALL show only figures backed by authoritative state or an optional
provider and SHALL identify figures that are unavailable.

#### Scenario: An agent's pane moves

- **WHEN** an agent with a reported session identity moves to another desk
- **THEN** it keeps the same appearance and profile identity

#### Scenario: No session identity is reported

- **WHEN** an agent pane reports no session identity
- **THEN** Town uses the qualified pane identity and does not merge it with another agent

### Requirement: Room project signals

A room status card SHALL reserve a line for project signals, such as open pull
requests, the latest deployment and spend, supplied by optional providers mapped
to that workspace. Town SHALL omit the line when no provider supplies values and
SHALL convey a failed deployment with text as well as colour.

#### Scenario: Provider supplies deployment status

- **WHEN** a configured provider reports a failed deployment for a workspace
- **THEN** that room's card shows the failure in text and colour and its room card details show the same value

#### Scenario: No project provider

- **WHEN** no provider supplies project signals for a workspace
- **THEN** its room card shows no project line and no placeholder values

### Requirement: Town targets, motion and phone layout

Town SHALL provide keyboard- and pointer-accessible semantic targets for
buildings, rooms, desks, seats, agents and reception entries, with
names that include status text.

#### Scenario: Town targets, motion and phone layout acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** Compact targets inside desks and the reception
  SHALL be at least 24 by 24 CSS pixels and other targets at least 48 by 48. Every
  gesture SHALL have a visible control. Town SHALL honour reduced-motion
  preferences and offer a calm setting that removes ambient motion and shortens
  camera moves. On phones, Town SHALL keep one vertical navigation direction,
  open peeks as a sheet above the tray, and close the peek, card and terminal
  through the shared system Back behaviour. Town SHALL keep the established input
  acknowledgement budgets at the dense fixtures and at three hosts with eight rooms,
  fifteen desks per room and four panes per desk.

#### Scenario: Navigate Town by keyboard

- **WHEN** a keyboard user moves through Town targets
- **THEN** each building, room, desk, seat and agent is reachable with a name that
  includes its status, and activating it performs the same action as a pointer

#### Scenario: Use Town on a phone

- **WHEN** the user opens Town at a 390 px width
- **THEN** buildings are stacked vertically, room cards and the reception board are
  readable, the tray stays at the bottom, and Back closes an open peek before leaving Town

#### Scenario: Maximum observed scale

- **WHEN** three hosts present eight rooms each with fifteen desks of four panes
- **THEN** Town renders every room and keeps terminal input acknowledgement within the established budgets

### Requirement: Quiet working agents are marked, not acted on

Town SHALL mark an agent as quiet when Herdr reports it working and its last
activity time is at least the browser's threshold old.

#### Scenario: Quiet working agents acceptance rules

- **WHEN** World presents or updates Town and its qualified agents
- **THEN** The threshold SHALL be ten minutes by default, and a setting SHALL
  offer other values or off. An agent without a last activity time SHALL NOT be
  marked. A quiet agent SHALL stay seated with its room's working light on, stop
  its working animation and show a static mark; at the room and desk levels the
  mark SHALL carry how long the agent has been quiet, and a step shown at its
  seat SHALL keep its running time. Its card SHALL say how long it has been
  quiet and when it last moved. The Town board SHALL count quiet agents under
  its working count, and that count SHALL open the first one with Next stepping
  through those still quiet. Marking SHALL NOT change agent facts, counts,
  placement or attention, and SHALL NOT nudge, interrupt or restart the agent or
  add a runtime call.

#### Scenario: A quiet agent moves again

- **WHEN** a working agent last active 23 minutes ago under a ten-minute
  threshold reports a new activity time
- **THEN** its mark, card line and board count clear, and Next skips it

### Requirement: Town place buildings open their windows

A press on a Town place's building — the post office, the library, the
observatory or the warehouse — SHALL open what that place's sign opens, as a
press on the sign does. Apartments opens in place instead (*Apartments open in
place*).

#### Scenario: Town place building acceptance rules

- **WHEN** World presents or operates this feature
- **THEN** the building SHALL open its window on a mouse click and on a
  touch tap alike; hovering it SHALL mark its sign as the target; the signs
  SHALL remain the keyboard targets; a building whose sign opens nothing at
  that moment (such as the warehouse while GitHub is still being read) SHALL
  open nothing; the town center SHALL keep its radial menu

#### Scenario: Press the post office building

- **WHEN** the user clicks the post office's house away from its sign
- **THEN** Needs you opens in the place window

#### Scenario: Warehouse building follows its sign

- **WHEN** the GitHub source is off and the user taps the warehouse building
- **THEN** Integrations opens in the place window, as the warehouse's sign
  opens it

### Requirement: One Town place window

Every window a Town place opens SHALL use one frame: a centred modal of one
size over dimmed Town, with the same header, title and close button.

#### Scenario: Town place window acceptance rules

- **WHEN** World presents or operates this feature
- **THEN** Escape and Back SHALL close the topmost window through the layer
  stack; content taller than the frame SHALL scroll inside it rather than
  growing it or going full screen; on a phone the frame SHALL be a sheet
  from the bottom edge, full width, that keeps a strip of Town visible above
  it; what each window contains SHALL be unchanged; the post office's Needs
  you window SHALL leave the Needs you tab as it was when it closes, SHALL
  keep an answer typed but not sent when it opens over the tab or closes
  back to it, and SHALL not be remembered across reloads; a press on dimmed
  Town around the window SHALL close it

#### Scenario: Same frame for every place

- **WHEN** the user opens the post office, library and warehouse windows in
  turn on a wide screen
- **THEN** each is centred over dimmed Town at the same size with the same
  header and close button

#### Scenario: Phone sheet

- **WHEN** the user taps a place building on a phone
- **THEN** its window rises from the bottom edge across the full width and a
  strip of Town stays visible above it

#### Scenario: The observatory opens no window

- **WHEN** the user presses the observatory, its sign or Buildings →
  Observatory in the town center
- **THEN** no place window opens; the observatory opens in place

### Requirement: Town center ring

The town center SHALL open a ring of non-building actions plus Buildings,
with no counts. Buildings SHALL open a ring of each available place with a
building, opening what its building opens. A later ring SHALL centre on its
opening entry, fitted, with Back there; Back, Escape and phone Back SHALL
return one ring, a press outside closes all. Labels SHALL sit outside the
ring beyond their icons. Rings SHALL work with arrows, Enter, touch and a
screen reader and fit a phone with same-size targets.

#### Scenario: Open the Library through Buildings

- **WHEN** the user opens the town center, chooses Buildings, then Library
- **THEN** the ring closes and the Library opens as a press on its building does
- **AND** no ring entry shows a count

#### Scenario: The second ring opens around Buildings

- **WHEN** the user opens the town center and chooses Buildings
- **THEN** the second ring's centre is where Buildings was, unless it moved to fit the view
- **AND** that centre is Back, named Buildings

#### Scenario: Return from the second ring

- **WHEN** the second ring is open and the user presses Escape or the centre's Back
- **THEN** the first ring returns with Buildings focused
- **AND** a second Escape closes the ring

#### Scenario: Labels outside the ring

- **WHEN** any ring is open, on a desktop or a phone
- **THEN** each entry's label sits beyond its icon, outside the ring
- **AND** no label covers another entry, another label or the ring

### Requirement: A narrow Town stands every civic building

A narrow (phone or portrait) Town SHALL stand every civic building a wide
Town stands (the post office, library, observatory, Apartments, warehouse
and harbour) as that building, in the same art scaled with the town, never
as a folded sign or icon on the town center or elsewhere. Each building
SHALL keep its live contents and its own sign, and SHALL open what it opens
on a wide Town.

#### Scenario: Narrow civic building acceptance rules

- **WHEN** World presents or operates this feature
- **THEN** the library and observatory SHALL stand in the wide town's civic
  row right of the town center, on the first street; the post office SHALL
  stand left of the center with its full sign over its own house; the
  harbour SHALL stay at the town's right edge; each building SHALL be
  reachable by panning at home zoom, at least 44 CSS pixels wide and tall
  there, with its sign readable; no civic building SHALL overlap a host's
  building, the town center, another civic building or a bus stop; no
  civic building's sign SHALL cover another civic building's sign or the
  town center's plaque at home zoom or zoomed out, whatever the signs say,
  so a tap on a sign opens that sign's place; a wide Town's layout SHALL be
  unchanged

#### Scenario: Pan to the library on a phone

- **WHEN** the user pans a phone's Town right from its home view
- **THEN** the library stands with its shelves and the observatory with its
  usage sign, as on a wide Town, and no small sign for either is on the town
  center

#### Scenario: Tap a civic building on a phone

- **WHEN** the user taps the library, post office or warehouse building on
  a phone
- **THEN** the same place window opens as on a wide Town, as a sheet from
  the bottom edge

#### Scenario: Tap Apartments on a phone

- **WHEN** the user taps the Apartments building on a phone
- **THEN** Apartments opens in place, as on a wide Town, with its block
  chooser and away line in the bar along the top

#### Scenario: Tap the observatory on a phone

- **WHEN** the user taps the observatory building on a phone
- **THEN** it opens in place as on a wide Town, its cards opening as sheets
  with Limits above

### Requirement: Town status light

As the sky darkens, Town SHALL light where agents are: a room SHALL be lit
while an agent sits at a desk there working or waiting on you, or while an
agent with a desk there is open, and SHALL be dark otherwise.

#### Scenario: Town status light acceptance rules

- **WHEN** Town is shown at dusk or night
- **THEN** each desk SHALL throw its seated agent's state colour (working,
  waiting on you, done), or a warm light for an idle agent you have open.
  An agent is open while World's open windows hold its terminal or agent
  window; Town SHALL read that from World's open-windows state and keep no
  copy of its own. A desk and its room SHALL light when the agent sits down
  and go dark when it stands up to leave. An agent's desk and room SHALL
  light as its window opens, by any route, without waiting for the agent to
  walk in, and SHALL go dark when that window closes and the agent is idle
  and not seated working or waiting. An open window SHALL NOT change the
  light of a working or waiting agent. Lights SHALL switch without an animated fade, under calm and reduced
  motion as otherwise. Day SHALL leave the town as painted.

#### Scenario: An idle agent you open lights its room

- **WHEN** at night you open an idle agent, by clicking it in Town or from
  any other view, in a room where no one else is working or waiting
- **THEN** the room and that desk light, warm, in the same frame as the
  window opens, before the agent walks in; they stay lit as it sits down,
  and both go dark again when you close its window

### Requirement: Town close-up agents

Town SHALL show an agent as its close-up character whenever it is seen up
close: at the desk level once one Town pixel covers two or more of Town's
canvas pixels (zoom times the renderer's resolution), inside a place that opens in place (requirement *Places that open in
place*), and in agent portraits. Farther zooms SHALL keep today's character.
Building exteriors SHALL keep today's art.

#### Scenario: Town close-up agents acceptance rules

- **WHEN** Town draws agents at any zoom
- **THEN** it SHALL use the close-up character for seated, standing, walking,
  dragged and bus-riding agents once one Town pixel covers two or more of
  Town's canvas pixels, so a phone's desk level shows them, and return to
  today's character below 1.75, so the switch does not
  flicker during a pinch or scroll. A close-up SHALL keep the character's
  scale, seat, feet anchor, hit area and direction, so desks, targets and
  walking paths do not move. Inside a place that opens in place, the place's
  design MAY draw it at a larger size suited to its scene.

  Portraits of an agent (its peek, reception entry, Inspector header with the
  Town skin, profile editor and Apartments resident card) SHALL use the
  close-up character facing front, in the same look as at its desk, where
  the portrait is shown at least twice Town's character scale in device
  pixels; a smaller portrait SHALL show today's character in that look, so
  no art pixels are dropped.

  When the camera settles at a close-up zoom, Town SHALL settle at the nearest
  zoom where one art pixel covers a whole number of Town's canvas pixels when
  that zoom is within the view's allowed range and close to where the camera
  rests, so a settle never undoes a zoom out; while moving, and when no such
  zoom fits and one art pixel covers fewer than two canvas pixels, the
  shrinking art SHALL be smoothed rather than drop pixels. At rest with two or
  more canvas pixels per art pixel the art SHALL be drawn sharp, not smoothed.
  Status SHALL stay conveyed by marks, text and accessible names, never by the
  character alone.

  Close-ups SHALL stay within Town's frame budget and the web asset budget,
  generate frames only for agents on screen, and evict frames no longer shown.
  They SHALL follow Town's reduced-motion and calm rules as today's character
  does, and add no animation of their own.

#### Scenario: Zoom into a room

- **WHEN** the user zooms into Orbit until its desks fill the screen
- **THEN** Builder, Reviewer and FirstMate show their faces, hair and outfits
  at their desks, in the same seats and with the same marks as before

#### Scenario: Zoom back out

- **WHEN** the user zooms out to see every building
- **THEN** the agents return to today's character and nothing jumps

#### Scenario: Reduced motion

- **WHEN** reduced motion is on and an agent walks to its desk at a close zoom
- **THEN** it appears at its desk in its seated close-up without walking frames

#### Scenario: Peek

- **WHEN** the user opens the peek of Designer, whose profile gives it a cap
  and a headset
- **THEN** the peek shows Designer's portrait with the cap and the headset,
  the same look as at its desk: its close-up on a 2x screen, today's
  character on a 1x screen, where the close-up would drop art pixels

### Requirement: Harbour opens in place

The harbour (world-shipyard) SHALL open in place, as *Places that open in place* requires, with the harbour as its first level and a walked pier (world-shipyard, `Shipyard pier in Town`) as its second. The harbour's place, lanes and art at Town's normal zooms SHALL stay as they are.

#### Scenario: Harbour opens in place acceptance rules

- **WHEN** the harbour opens at either level
- **THEN** having no building, its first level SHALL fade no wall and grow nothing. Its second level SHALL grow the walked pier upward from its lowest berth row, over the harbour's sea and the sign and lanes above it, never over Town's lots or streets, and fold it back when the user leaves it. The sea and its lanes, being the place, SHALL stay undimmed, and a walked pier SHALL draw no water of its own: Town's sea shows around it, and Town's lanes and sign under it are hidden while it stands. The location path SHALL read `Town › Shipyard`, then the walked repository.

#### Scenario: Open the harbour

- **WHEN** the user presses the Shipyard sign
- **THEN** Town's camera settles on the harbour, one line over its sign says what each pier shows (releases, what waits since the last release, main's checks and running Worlds), every pier shows its full board with **Walk the pier**, the harbour master hut offers **Read GitHub again**, and no place window opens

#### Scenario: Open the harbour on a phone

- **WHEN** the user presses the Shipyard sign on a phone and the harbour holds more lanes than fit the screen's height
- **THEN** the camera settles on the harbour's top at its full width, each full board lies over its own lane and reads whole without clipping, the user pans to the lanes below, and every board, the hut and **Another repository…** take presses over at least 44 × 44 px apart from each other

#### Scenario: A pier moves while it is walked

- **WHEN** a pier is walked and lanes arriving later move it
- **THEN** the camera settles on where the pier now stands, so it stays in view

#### Scenario: Step out of a pier

- **WHEN** a pier is walked and the user presses Escape twice
- **THEN** the first press folds the pier back to the harbour with every lane as it was, and the second returns to Town with nothing dimmed

### Requirement: Town Observatory opens in place

The observatory SHALL open in place, as Places that open in place requires,
with Limits as its first level and This week as its second. Its exterior,
sign and lit tower windows SHALL keep today's art. Every fact it shows
SHALL come from the shared usage read and World's agents and rooms; it
SHALL write nothing.

#### Scenario: Town Observatory acceptance rules

- **WHEN** the user presses the observatory, its sign or Buildings →
  Observatory in the town center
- **THEN** the observatory SHALL open in place on Limits.

  A harness SHALL appear when it has agents at work, a limits reading or
  runs this week; the supported harnesses not used this week SHALL only be
  counted, "9 not used this week ›", which opens a card naming them.

  Limits SHALL hang one board per harness with a limits reading on the hall
  wall, most urgent first (limit reached, runs out early, out of date, on
  pace), then by most at work, in 3 places on a wide Town and 2 on a phone;
  when a harness in use has no limits reading, the last place SHALL be the
  Other harnesses board. A board SHALL have one row per limit window: its
  name, a large "72% used", a straight bar filled to the share used with a
  white line where even use up to the reset would be now, "Resets 01:30 (in
  2 h 30 m)" and one verdict: "Too fast: runs out about 23:58" in red, "On
  pace: about 32% by the reset" in green, "Limit reached", "Too soon to
  tell", or "Out of date" in grey with the board dimmed. Colour SHALL show
  pace only; the harness colour SHALL appear only on the name plate's dot.
  A reading of one window SHALL show that window and say the other is not
  reported, such as "5-hour limit not reported". Each board's level,
  reset, verdict and even-use line SHALL be one host's reading. One caption
  under the building SHALL say how to read the boards.

  Other harnesses SHALL list, in order, the harnesses with a limits reading
  that got no board, each with its verdict and two small bars; then those
  whose tokens World reads, as "170 M tokens this week · no limits reader";
  then the rest, as "12 h at work · tokens not read"; every row SHALL be on
  the board, the rows past its height scrolling inside it, then "9 not used
  this week ›". A harness without a limits reading SHALL
  never show a gauge, a bar or 0%.

  Agents at work SHALL stand on the hall floor in front of their harness's
  board, never over a board: up to 4 (3 on a phone), then a "+N more" plate,
  so the figures and plate add up to the board's count at work. Pressing an
  agent SHALL open its current run; "N at work ›" SHALL list them. Pressing a
  board SHALL open its budget card: each host's reading and the agents at
  work.

  A plaque right of the tower SHALL read "This week's usage › 3.1 B tokens ·
  412 runs · busiest: #101", or with more harnesses than This week colours,
  "3.4 B tokens · 9 harnesses used"; it and the tower SHALL open This week.

  This week SHALL show one board with the week's range, harness count and
  tokens, Table of every run and Back to limits; a bar split by harness with
  a Tokens / Time at work switch, the 4 harnesses with the most of the
  measure in their colour and the rest as a hatched Other (N), the same 4
  and Other on every bar of the level, with a legend of each one's value and
  share; a line naming the harnesses whose tokens are not read; seven
  stacked day bars, linear from 0, with today outlined; and What used the
  most by Work, Agent, Project or Room, every row ranked, the rows past its
  part of the board scrolling inside it (on a phone the whole board
  scrolls). Its footer SHALL say how far back each harness's logs were
  read, naming in red the part of the week not read. A day bar or row SHALL
  open its runs as a list card, and each run its run card; Table of every
  run SHALL list every run of the week and open each run's card by
  keyboard. The Tokens / Time at work switch is per-browser presentation.

  Numbers, names, verdicts and captions SHALL use World's sans text at 15 px
  or larger on a wide Town and 13.5 px or larger on a phone at the zoom the
  place opens at, the large percents 28 to 34 px; pixel lettering SHALL stay
  only on the plates and the plaque title. Close-up art SHALL follow the
  Town art rules; percents, times, names and actions SHALL be text, not
  painted. The location path SHALL read Town › Observatory › Limits or This
  week.

#### Scenario: Read the budget

- **WHEN** Claude has used 72% of its 5-hour window, even use is at 61% and
  at this rate it runs out at 23:58, before the 01:30 reset
- **THEN** Claude's board shows "72% used", a red bar with a white line at
  61%, "Resets 01:30 (in 2 h 30 m)" and "Too fast: runs out about 23:58"

#### Scenario: Agents at work

- **WHEN** nine Claude agents are at work and the user opens the observatory
- **THEN** four stand in front of Claude's board with a "+5 more" plate,
  the board says "9 at work ›", and pressing a figure opens its current run

#### Scenario: What used the most

- **WHEN** the user opens This week and groups What used the most by Agent
- **THEN** every agent stands ranked by tokens with its runs and a bar
  split by harness, the rows past the board's part scrolling inside it,
  and pressing Builder's row
  opens a card of Builder's runs, each opening its run card

#### Scenario: Many harnesses

- **WHEN** nine harnesses were used this week, two of them with limits
  readings, and nine supported harnesses were not
- **THEN** a wide Town shows Claude's and Codex's boards and Other
  harnesses with a row for each other harness used, the ones past the
  board's height scrolling inside it, then "9 not used this week ›",
  and This week's bar shows the top 4 and Other (N) under Time at work

#### Scenario: Tokens but no limits

- **WHEN** a Pi agent is at work, World reads Pi's tokens but has no limits
  reader for Pi
- **THEN** Other harnesses shows "170 M tokens this week · no limits
  reader" for Pi with no bar or percent, and its card says "World has no
  limits reader for Pi"

#### Scenario: From an agent's usage line

- **WHEN** the user presses the usage line in Builder's peek
- **THEN** the observatory opens on This week by Agent with Builder's run
  card open

#### Scenario: Phone

- **WHEN** the observatory is open on a phone
- **THEN** one full board and Other harnesses hang in the hall with three
  agents at most in front of each, the caption reads "Bar: share used ·
  ▌even use · red runs out first", the plaque reads "This week ›", This
  week stacks its bar, days and every row on one board that scrolls, and
  cards open as bottom sheets

### Requirement: Place panels scroll inside the place

A place's board, list or card that holds more than its box SHALL scroll
inside that box instead of cutting rows off or squeezing them. While its
content is taller, it SHALL show a scroll bar in the place's theme on every
screen; the wheel, touch and keyboard SHALL scroll it, stop at its ends and
never move Town's camera or leave the place. Every place SHALL get this
from the one shared in-place frame.

#### Scenario: Content that fits

- **WHEN** a panel's content fits its box
- **THEN** it shows no scroll bar and Town's zoom works through it

#### Scenario: The keyboard scrolls a panel

- **WHEN** a panel that scrolls takes focus by Tab
- **THEN** it is a named region, and the arrows, Page Up, Page Down, Home
  and End scroll it

#### Scenario: Many harnesses scroll on the board

- **WHEN** eleven harnesses were used this week and Other harnesses holds
  more rows than its board's height
- **THEN** the rows that do not fit scroll inside the board with a brass
  scroll bar, and turning the wheel past the last row neither zooms Town
  nor leaves the observatory

#### Scenario: A long card

- **WHEN** a card's content is taller than its frame, beside its object on
  a desktop or as a phone's sheet
- **THEN** its title and close button stay put and its body scrolls with
  the place's scroll bar

### Requirement: Warehouse inside

The warehouse SHALL keep today's outside art and closed state, its crates and
sign SHALL show World's pull request bays, and it SHALL open in place, as
*Places that open in place* requires, from its building, sign, a yard crate or
its pile. Its loading floor SHALL show a storey per repository with World's
bays as swimlanes, a filter board and the card docked open; its second level
SHALL be Merged this week. Its inside SHALL be close-up art, never enlarged
Town art.

#### Scenario: Warehouse inside acceptance rules

- **WHEN** the user opens the warehouse while GitHub is connected
- **THEN** no agents SHALL stand in it, and the loading floor SHALL show the
  heads of the swimlanes Ready, Your review, Failing, Waiting, Changes and
  Draft once along its top, each with its name and count, and under them a
  storey per repository with open pull requests (everyone's, in the
  repositories World follows), in the Shipyard's order,
  each with a sign naming the repository and its count and its crates in the
  swimlane under each head, labelled "#n title", author and age as text;
  storeys past the room SHALL be reached by a floor pager. The docked card
  SHALL already show the first pull request of the first non-empty bay, and
  pressing any crate SHALL swap it in place. The filter board (repository,
  your role, state, checks, author, search, sort) SHALL narrow the storeys and
  lanes at once, show "Showing n of m" and Clear, and be kept only for the
  open page. The card's actions and confirms SHALL be the existing card's. A
  button naming the merged window in plain words with its count ("Merged this
  week: 5") SHALL open that window by day, within the existing merged-history
  bounds. The wall behind the swimlanes and the merged days SHALL be one
  plain colour, the storey signs' brown.

#### Scenario: Readable headings

- **WHEN** the warehouse settles open on a desktop or a phone
- **THEN** every storey sign, lane head and crate label SHALL be text over the
  art in a colour that contrasts with the art under it, and SHALL fit its box
  at the zoom the warehouse opens at

#### Scenario: Only the failing ones in one repository

- **WHEN** the user picks repository acme/world and checks Failing
- **THEN** only acme/world's storey stays, the Failing head reads "1 of 2"
  and the lane shows only the match, and the card shows #413

#### Scenario: A crate in the yard

- **WHEN** the user presses crate #98 in the yard from Town
- **THEN** the warehouse opens in place with #98's card docked open

#### Scenario: GitHub signed out

- **WHEN** the GitHub source is off, signed out or not yet answered
- **THEN** the warehouse stays closed as today and its sign and building open
  Integrations

#### Scenario: Detail goes out of date

- **WHEN** a ready pull request's detail expires without a new read
- **THEN** its crate leaves Ready for Waiting with "details out of date" and
  its unknown mark, on the floor and in the yard, and the sign's counts follow

#### Scenario: Phone

- **WHEN** the warehouse is open on a phone
- **THEN** the inside fills the width, the filter board is a Filter button
  at the floor's foot opening a sheet, one storey shows at a time with its non-empty swimlanes
  stacked as one list, each under its own head, and a pager to the next
  floor, and the card is a bottom sheet

### Requirement: Cold Town startup admission

Cold Town SHALL submit its first scene frame before starting automatic background source, Shipyard or full Apartments reads. Hidden workspace content SHALL mount when shown. Regression protection SHALL count pre-frame requests and loaded bytes without asserting elapsed time.

#### Scenario: Cold Town with slow integrations

- **WHEN** a cold browser opens Town while source and repository reads are slow
- **THEN** Town submits its first frame before those reads start and accepts its town-center interaction without waiting for their replies
- **AND** every shared store continues to acquire and publish its normal observations after that frame

#### Scenario: Leave Town before it renders

- **WHEN** a browser chooses another view before Town's first draw or Town cannot initialize its renderer
- **THEN** background acquisition is released and the chosen surface retains its normal reads

#### Scenario: Reveal hidden workspace content

- **WHEN** the user reveals the workspace navigator or opens a terminal or dialog
- **THEN** the existing surface mounts on demand with the same controls and qualified source ownership
