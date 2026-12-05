# World shell navigation

## Purpose

Define the user-facing shell navigation contract across World views, preserving qualified runtime ownership and explicit failure behavior.

## Requirements

### Requirement: Visual-route Actions

Desk, Town and Board SHALL expose a common named Actions control for the explicitly selected
space, agent or terminal.

#### Scenario: Visual-route Actions acceptance rules

- **WHEN** World presents the shared shell or dispatches navigation and Actions
- **THEN** The control SHALL be reachable by pointer and keyboard on desktop and
  compact layouts, identify the captured host, space and pane as applicable, and offer the
  target's existing applicable Terminal, Files, Changes, Agent History and Go to Spaces actions.
  It SHALL additionally provide New tab for the selected entity's workspace and New
  workspace with an explicitly confirmed destination host, following the shared
  creation preparation and completion requirements.
  It SHALL also expose view-wide window arrangements independently of entity selection. The shell's
  right-side Roamgate-derived Actions command menu SHALL retain its original shell commands and add
  target actions, Pin, Unpin, Pinned only and arrangements in visual views, without a duplicate
  view-toolbar Actions control; the view toolbar SHALL keep search available.
  Inspector resource and Go to Spaces actions SHALL reuse the shared Inspector and explicit owning-context focus path; they SHALL NOT use
  hidden Spaces focus, create another terminal owner, send terminal input, assign tasks or control
  an agent lifecycle. A missing or unavailable target SHALL explain why no target action can run.

  Before dispatch, Actions SHALL validate the captured connection ID, runtime generation, entity
  identity and current selected entity against current qualified target admission. Changing the
  selected entity or its generation, or losing target admission, SHALL invalidate the capture and prevent
  an action from falling through to a colliding entity or hidden Spaces state. Go to Spaces SHALL
  focus the exact validated target before changing the visible view and SHALL leave the visual view
  visible if that focus fails.

#### Scenario: Open Actions for a selected agent

- **WHEN** a user selects an actionable agent in Desk, Town or Board and opens Actions
- **THEN** the menu identifies that agent and offers its admitted Inspector resources and Go to
  Spaces

#### Scenario: No actionable selection exists

- **WHEN** a user opens Actions without an actionable space or pane selected
- **THEN** it asks the user to select a visual entity for target actions, keeps window arrangements and explicitly targeted New workspace available, and does not use the last focused Spaces pane

#### Scenario: Choose an Inspector resource

- **WHEN** a user chooses Terminal, Files, Changes or Agent History from Actions
- **THEN** the shared Inspector opens or focuses that resource for the exact selected entity while
  preserving the current visual view and terminal ownership

#### Scenario: Go to Spaces

- **WHEN** a user chooses Go to Spaces for a current space or pane
- **THEN** World focuses that qualified target before Spaces becomes visible without changing the
  host filter or creating a pane

#### Scenario: The capture retires before dispatch

- **WHEN** the selected entity, its runtime generation or its current target admission changes while Actions
  is open
- **THEN** World invalidates the capture, reports that target actions are unavailable, and performs no target action

### Requirement: Common view navigation

The native World shell SHALL offer Town, Board, Desk and Spaces once each and SHALL keep rendered
view, browser history and canonical paths `/town`, `/board`, `/desk` and `/spaces` consistent.

#### Scenario: Common view navigation acceptance rules

- **WHEN** World presents the shared shell or dispatches navigation and Actions
- **THEN** The
  World root and unknown paths SHALL resolve to Town. Invalid view values SHALL resolve to Town, except
  the retired values covered by Retired view addresses; explicit canonical paths, including `/desk`,
  SHALL retain their requested views.
  The view selector SHALL occupy the existing Roamgate-derived top bar between the World version and
  Hosts filter; a muted aggregate health indicator with the bounded space/agent/stale summary
  in its accessible label and tooltip SHALL remain in that top bar. The shell SHALL provide one shared
  view-control slot there for view-specific search and controls. World SHALL NOT stack a second
  view-navigation, Visual Control Plane status bar or view-local search/zoom header above the
  application stage.
  The inherited Spaces workspace navigator, focused tab strip and review-annotations control SHALL
  remain the common frame around Town, Board, Desk and Spaces. Changing views SHALL replace only the
  center surface. Inspector-created review drafts SHALL remain visible and editable through the same
  workspace-qualified annotation panel in every view. Selecting a workspace or pane through either
  the navigator or the focused tab strip SHALL resolve through the same qualified World selection
  path and update the docked Inspector only after exact focus succeeds.
  Town SHALL be the primary default surface after a valid managed profile is selected. Town and Board
  SHALL remain spatial views of the same topology, and Spaces SHALL remain the first-class
  operational workspace and profile-management surface rather than being removed or embedded into
  another view.
  The common shell SHALL expose Manage connections separately from its Hosts filter using the
  existing managed catalogue. Every operational workspace or Inspector SHALL identify its owning host
  and state. The common navigator SHALL group workspaces by host within the filter; an already-open
  workspace outside that filter SHALL retain its labelled context.
  Inspector presentation, Town calm motion and optional observability configuration SHALL live in the
  common settings menu on desktop, compact and Zen layouts.

#### Scenario: Browser history across views

- **WHEN** a user selects Board, selects Desk and then navigates Back
- **THEN** the URL and rendered view return to Board while the same shell retains terminal and
  Inspector ownership and each context's owning host

#### Scenario: Use the single application top bar

- **WHEN** a user changes among Town, Board, Desk and Spaces
- **THEN** the view selector, version, aggregate health summary, Hosts filter, Manage connections,
  applicable view controls and shell tools remain in one top bar and the selected view receives all
  remaining vertical workspace

#### Scenario: Use the common workspace frame

- **WHEN** a user changes among Town, Board, Desk and Spaces with the current host filter
- **THEN** the same workspace navigator, focused tab context and annotations control remain
  available while only the center presentation changes

#### Scenario: Edit visual-view annotations

- **WHEN** a user creates or edits a terminal, file or diff review annotation from a visual-view
  Inspector
- **THEN** the common annotation panel opens for that exact connection-qualified workspace and all
  Inspector presentations observe subsequent edits without switching to Spaces

#### Scenario: Manage a host

- **WHEN** a user needs to add, edit, test, connect or remove a profile from a visual World view
- **THEN** Manage connections exposes the existing workflow from the common shell without changing
  the current view, filter or unrelated contexts

#### Scenario: Open World with a managed profile

- **WHEN** a user opens the World root with a valid restored or default managed profile
- **THEN** World opens Town as the primary surface and keeps Board, Desk and Spaces available
  through the same navigation and shell

#### Scenario: Open the default view

- **WHEN** a user loads the World root, an unknown route or an invalid view value
- **THEN** Town appears within the common shell and connection onboarding remains
  available if no admitted runtime exists

#### Scenario: Open an explicit view route

- **WHEN** a user loads `/town`, `/board`, `/desk` or `/spaces`
- **THEN** the requested view appears and subsequent browser history preserves that
  explicit selection

### Requirement: Persist host filters without operational side effects

The common shell SHALL offer All hosts and an explicit set of managed hosts as view
filters, independently of connection management and operation targets. An explicit
empty set SHALL show no hosts; it SHALL NOT mean All hosts.

#### Scenario: Persist host filters without operational side effects acceptance rules

- **WHEN** World presents the shared shell or dispatches navigation and Actions
- **THEN** All hosts SHALL be the
  initial scope. World SHALL restore an explicitly saved filter on reload, including an empty
  one, prune removed profile identities and restore All hosts with an explanation if no saved
  identity remains. A legacy
  operational-host preference SHALL NOT silently become a restrictive filter. Filter changes SHALL
  preserve open contexts, their resource state and their pending requests. A selected visual target
  hidden by filtering SHALL no longer supply visual Actions; its open Inspector SHALL retain its
  own independently qualified actions.

#### Scenario: Upgrade from a selected-host browser
- **WHEN** the browser has an old selected-host preference and no saved multi-host filter
- **THEN** World starts with All hosts and requires explicit current admission for operational work

#### Scenario: Restore a saved filter
- **WHEN** a browser reloads with two saved filter identities and one profile has been removed
- **THEN** it retains the remaining profile in the filter without connecting or disconnecting any host

#### Scenario: Every saved filter identity was removed
- **WHEN** no identity in a saved filter remains managed
- **THEN** World restores All hosts and explains the change

#### Scenario: Filter hides the selected visual entity
- **WHEN** the filter excludes a selected entity with an open Inspector and an open visual Actions menu
- **THEN** the visual selection/menu capture clears while the Inspector remains usable under its
  own admitted context and is labelled outside the filter

### Requirement: Search and summarize the filtered aggregate honestly

World search SHALL cover the full admitted observation within the host filter and Pinned only
scope when enabled, independently of renderer truncation.

#### Scenario: Search and summarize the filtered aggregate honestly acceptance rules

- **WHEN** World presents the shared shell or dispatches navigation and Actions
- **THEN** Results SHALL preserve qualified ancestry,
  use bounded presentation and report omitted matches. Selecting an actionable result SHALL reveal
  its qualified target by reprioritizing the bounded view without changing the host filter or attaching
  a different entity. Observation bounds SHALL remain explicit; search SHALL NOT imply access to
  entities absent from the service's bounded observation.

  Counts SHALL identify their filter scope and distinguish observed matches, rendered entities,
  omissions and stale or unavailable coverage. Missing observations SHALL NOT be counted as zero
  agents. Board SHALL retain all filtered host roots within the managed catalogue limit,
  at most 128 presented spaces total and 16 leaves per presented space. They SHALL prioritize
  selected, focused, watched and attention-requiring entities, then distribute remaining space
  capacity across hosts before assigning additional capacity to one host.

#### Scenario: Find an entity omitted by rendering
- **WHEN** a current agent exists in admitted topology but falls beyond a view's rendering bound
- **THEN** search can return it and choosing it reveals that qualified agent within the same bounds
  while omission counts account for displaced entities

#### Scenario: Some hosts lack current observations
- **WHEN** two filtered hosts are current and a third has only stale or unavailable topology
- **THEN** the summary identifies that coverage and does not present its total as a complete current count

#### Scenario: Dense hosts compete for presentation capacity
- **WHEN** one filtered host has more than 128 spaces and another has a small workspace set
- **THEN** priority entities remain favored, remaining capacity is distributed across hosts and
  exact global and branch omissions explain what was not rendered

#### Scenario: Pinned only across hosts
- **WHEN** the user enables Pinned only with current watches on two hosts in the filter
- **THEN** both qualified host branches are eligible regardless of keyboard focus, and filtering
  out one host changes visibility without removing its watches or open contexts

### Requirement: Transient layers close top first

Menus, popovers, pickers and lists opened over a terminal or view SHALL form one
last-in, first-out stack.

#### Scenario: Transient layers close top first acceptance rules

- **WHEN** World presents the shared shell or dispatches navigation and Actions
- **THEN** Escape and Back SHALL close only the top layer, one
  per key or Back. A press outside all layers (including on the terminal) SHALL
  close every open layer, so one tap returns to the terminal. A press inside a
  lower layer SHALL close only the layers above it. These rules SHALL hold whether focus is in
  the terminal or a layer and whether the press is a mouse click or a touch. A
  press outside SHALL still reach what was pressed. A dialog outside the stack
  keeps its own keys and presses while it is above the top layer. The on-screen Back SHALL close an
  open layer before it leaves a terminal. Closing a layer by Escape, Back or a
  choice SHALL return focus to what had it before the layer opened, the terminal
  included; closing it by a press SHALL leave focus with what was pressed.

#### Scenario: Dismiss a dropdown by tapping the terminal

- **WHEN** a dropdown is open over a terminal on a phone and the user taps the terminal
- **THEN** the dropdown closes and the terminal is shown

#### Scenario: Nested layers

- **WHEN** a terminal window's menu and the colour picker inside it are open
- **THEN** Escape or Back closes the picker, and a second one closes the menu

#### Scenario: A press outside nested layers

- **WHEN** a terminal window's menu and the colour picker inside it are open
- **THEN** a press on the terminal closes both and shows the terminal, while a press on the menu closes only the picker

#### Scenario: Back from the workspace list

- **WHEN** the user opens the workspace list from a terminal's title on a phone and taps Back
- **THEN** the list closes and the terminal is shown; the next Back leaves the terminal

#### Scenario: Focus returns to the terminal

- **WHEN** the user, typing in a terminal, opens its window menu and presses Escape
- **THEN** the menu closes and keyboard focus is back in the terminal

### Requirement: Retired view addresses

World SHALL NOT offer Office, Tree or Graph views. Loading `/office` SHALL show Town, and loading
`/graph` or `/tree` SHALL show Board, replacing the browser history entry so Back does not return
to the retired address. A saved or invalid view value of `office` SHALL resolve to Town, and `graph`
or `tree` to Board.

#### Scenario: Open an old Office bookmark

- **WHEN** a user loads `/office`
- **THEN** Town appears within the common shell, the address shows `/town`, and Back leaves World
  rather than returning to `/office`

#### Scenario: Open an old Graph or Tree bookmark

- **WHEN** a user loads `/graph` or `/tree`
- **THEN** Board appears within the common shell and the address shows `/board`

### Requirement: Town in the World shell

Town SHALL be a World view with its own route and entries in the shell's view switcher and phone
navigation. Town SHALL render inside the shared World shell and SHALL NOT add a second application
top bar. What needs the user SHALL open in the shared Needs you tab, as in every view. Town search,
settings and full terminals SHALL use the shell's search, common menu and shared Inspector, so a
terminal opened from Town remains the same presentation after switching views.

#### Scenario: Switch from Town to Board with a terminal open

- **WHEN** the user opens an agent's terminal from a Town peek and switches to Board
- **THEN** the shell's view switcher changes the view and the same qualified
  terminal presentation remains open without being recreated

#### Scenario: Switch views on a phone

- **WHEN** the user is in Town on a phone
- **THEN** the shell's bottom navigation remains available to switch to Board, Desk or Spaces,
  and the Town tray sits above it

### Requirement: Mobile shell agent commands require explicit selection

Ordinary mobile shell panes SHALL offer editable agent launch commands beside
Message and the Direct-mode hint. Preferences SHALL be isolated to this browser, connection and
agent. Selection SHALL require an empty Message draft, validate a single-line
command and send it once with Enter to the captured pane. Detection or editing
SHALL NOT execute a command. Failed sends SHALL retain the command for recovery.
Existing agent and pad panes SHALL NOT offer this launcher.

#### Scenario: Selection fails after command detection

- **WHEN** an eligible user chooses a command and the captured pane rejects input
- **THEN** Message SHALL retain the command and report the error without retrying it
- **AND** a connection or pane replacement SHALL dismiss obsolete detection results

### Requirement: Hosts filter lists machines

The Hosts filter SHALL list one row per machine, where a machine is this
computer or one exact SSH destination, the same identity Town uses for its
machine buildings; a connection with no profile type SHALL be a machine of its
own. Checking or unchecking a row SHALL show or hide every runtime of that
machine.

#### Scenario: Hosts filter acceptance rules

- **WHEN** World lists hosts in the Hosts filter
- **THEN** each row SHALL be named by the machine's first runtime in catalogue
  order and SHALL show one lifecycle state when all of its runtimes share it,
  otherwise how many of its runtimes are in each state other than ready. The
  top bar and the phone's corner menu SHALL show the same rows and change the
  same selection. The selection SHALL remain stored as connection IDs. A
  stored selection naming any runtime of a machine SHALL show the whole
  machine. The filter SHALL stay view-only: every operation SHALL remain
  qualified by its own connection ID and generation, and per-runtime state
  SHALL remain in Manage connections.

#### Scenario: One machine with two runtimes

- **WHEN** this computer runs a Herdr TUI connection and a herdr-core
  connection and the user opens Hosts
- **THEN** one row names this computer with a summary of both runtimes' states
- **AND** unchecking it hides both runtimes' rooms from Town and Board

#### Scenario: A selection saved per connection

- **WHEN** a stored Hosts selection names only a machine's Herdr TUI connection
- **THEN** the machine's row is checked and its herdr-core rooms are shown too,
  without rewriting the stored selection

#### Scenario: Unchecking the last selected machine

- **WHEN** one machine is selected, or the only machine is shown under All
  hosts, and the user unchecks it
- **THEN** the selection is explicitly empty, the menu reads No hosts and Town
  and Board show no rooms
- **AND** the empty selection is restored on reload until the user checks a
  machine or chooses All hosts

### Requirement: One runtime grouping for every view

World SHALL keep one Group runtimes setting, in Settings under This World:
one per machine (the default) or one per runtime, where a machine is the
Hosts filter's identity. Town's buildings, the common navigator, Desk's
other-host summaries and Board's zones SHALL each derive their grouping from this one value
through one shared derivation over World's host catalogue.

#### Scenario: Runtime grouping acceptance rules

- **WHEN** World stores, loads or applies Group runtimes
- **THEN** the World service SHALL store the value in its UI settings and
  push changes to every connected browser; a browser MAY keep a read-through
  copy for the first paint and SHALL adopt the service's value when it
  arrives. Every answer and push SHALL carry the service's commit revision,
  and a browser SHALL settle on the value of the newest revision it has seen,
  whichever order its own acknowledgements and other browsers' pushes arrive
  in; after every browser's saves and pushes are delivered, every connected
  browser SHALL show the value the service holds, and that value SHALL be the
  last explicit choice the service committed. While the service holds no
  value, a browser whose earlier Town buildings choice was one per runtime
  SHALL offer that choice once per connection as an only-if-absent write that
  the service applies inside its serialized settings writer: it SHALL be
  stored only while the service holds no value, and no browser's earlier
  choice SHALL ever replace a stored value. A failed save SHALL restore the
  last value the service confirmed. Grouping
  SHALL stay presentation only: hosts, rooms, agents and operations SHALL
  remain qualified by their own connection ID and generation, and a group's
  state SHALL summarise its runtimes' lifecycle states without hiding a stale
  or failed runtime.

#### Scenario: One machine with two runtimes, grouped per machine

- **WHEN** this computer runs a Herdr TUI connection and a herdr-core
  connection and Group runtimes is one per machine
- **THEN** Town shows one building for it, the navigator shows one heading for
  it with a Herdr TUI row and a herdr-core row beneath, Desk counts it as
  one host in its other-host summaries, and Board shows it as one zone
- **AND** selecting a workspace under either row acts on that runtime's own
  connection and generation

#### Scenario: Grouped per runtime

- **WHEN** the user sets Group runtimes to one per runtime
- **THEN** Town, the navigator, Desk and Board each show the two runtimes apart, in
  every open browser, without a reload

#### Scenario: An earlier Town choice moves once

- **WHEN** a browser had chosen one building per runtime before this setting
  existed and the World service holds no Group runtimes value
- **THEN** the browser keeps one per runtime and saves it for every browser
- **AND WHEN** another browser that also holds an earlier choice connects later
- **THEN** it adopts the service's value and sends nothing
- **AND WHEN** an older browser's offer reaches the service after another
  browser saved a value
- **THEN** the service keeps the saved value and answers with it

#### Scenario: Two browsers save at once

- **WHEN** one browser saves one per runtime while another saves one per
  machine, and the first browser receives the other's push only after its
  own save is acknowledged, or before it
- **THEN** both browsers end showing the value the service committed last

### Requirement: Find any agent from the command box

The command box SHALL find World's agents, rooms, tables and terminals on every
connected runtime and machine from every view, reading the one World object whatever
the Hosts filter shows; Spaces SHALL NOT keep its own agent list beside it. Opening a
result SHALL show its terminal in the current view (Spaces, or the view's window) on
its own connection and runtime generation, on any runtime, never another connection
and never changing the view; choosing follows One search.

#### Scenario: Find an agent by any of its facts

- **WHEN** the user types part of an agent's name, room, table, machine, runtime,
  harness id or name (such as `Claude Code`), status word or task summary
- **THEN** the agent is listed with its harness icon in its tab colour, its name,
  place, runtime and status mark, without a server request per keystroke and within
  100 ms for 300 agents

#### Scenario: Open an agent on another connection

- **WHEN** Spaces shows connection A and the user finds an agent on Herdr TUI
  connection B and chooses it
- **THEN** World focuses B's exact workspace, tab and pane at B's current runtime
  generation and shows Spaces on B

#### Scenario: Open a herdr-core agent from another view

- **WHEN** the user in Town, Board, Desk or Code finds a live herdr-core agent and
  opens it
- **THEN** its terminal window opens in that view, on its connection at that
  connection's current runtime generation, as a Herdr TUI agent's does, and the view
  stays the same

#### Scenario: Open a herdr-core agent in Spaces

- **WHEN** the user in Spaces finds a live herdr-core agent and chooses it
- **THEN** Spaces shows that agent's terminal, on its connection at that connection's
  current runtime generation, named with its room and tab and marked herdr-core, as it
  opens a Herdr TUI agent
- **AND** a core room opens its focused terminal, else its first agent or terminal,
  and Spaces never follows the agent to another generation or connection

#### Scenario: Open a found agent over an expanded Inspector

- **WHEN** Spaces shows an expanded Inspector, or any Inspector on a phone, and the
  user finds an agent on any runtime and chooses it
- **THEN** the Inspector closes and Spaces shows the agent's terminal and its controls,
  as choosing a terminal in Spaces does

#### Scenario: Find an agent on a host the Hosts filter hides

- **WHEN** the Hosts filter shows only machine A and the user finds an agent on
  connected machine B
- **THEN** the agent is listed and choosing it opens its window in the current view,
  because the view does not show B, and the row says so

#### Scenario: Find an agent on an offline host

- **WHEN** the user finds an agent whose host is offline, stale or reconnecting and
  opens it
- **THEN** the result stays listed with its mark, World says why it cannot open it,
  no other connection is focused and the view does not change

### Requirement: One search

World SHALL have one search, the command box: `/`, Ctrl+F or Cmd+F, Ctrl+K or Cmd+K, a
view's search button and Find or act SHALL open the same box, and no view SHALL keep its
own. Its results SHALL come from pluggable sources, commands in their own group.
Choosing a found World object SHALL go to it in the current view, or open it there where
the view cannot show it; opening its terminal SHALL be a second action. Nothing chosen
SHALL change the view.

#### Scenario: The same box from every key

- **WHEN** the user presses `/` in Town and types part of an agent's name, then closes
  the box and presses Cmd+K and types the same name
- **THEN** both open the same box with the same results in the same order, drawn from
  World's objects through World's one matcher, places only the current view draws, the
  box's commands and the settings registry

#### Scenario: Choose goes to the result in Town

- **WHEN** the user in Town types part of an agent's name and chooses it
- **THEN** Town moves its camera to the agent's table and marks it, the view stays Town,
  no terminal opens, and the box stays open with its list of matches
- **AND** choosing the same result again closes the box and opens its Inspector

#### Scenario: Choose goes to the result in Board

- **WHEN** the user in Board types part of an agent's name and chooses it
- **THEN** Board pans to the agent's card, unfolding its workspace if folded, and marks
  it, the view stays Board, no window opens, and the box stays open with its list
- **AND** choosing the same result again closes the box and opens its Inspector, as in
  Town; Desk and Code, which have no map, open it on the first choice

#### Scenario: A click chooses as Enter does

- **WHEN** the user clicks a found result
- **THEN** it is chosen exactly as Enter on that row chooses it, and when the box stays
  open its input keeps focus so Enter chooses again

#### Scenario: Open its terminal instead

- **WHEN** the user in Town, Board, Desk or Code presses Shift+Enter on a found agent,
  or the row's Open terminal
- **THEN** its terminal window opens in that view on the agent's own connection and
  runtime generation, on Herdr TUI and herdr-core alike, and the view stays the same
- **AND** in Spaces the same action opens it in Spaces, and Spaces stays the view

#### Scenario: A result the view cannot show

- **WHEN** the user is in Spaces or Code, or finds an agent on a host the Hosts filter
  hides, and chooses it
- **THEN** it opens without changing the view (Spaces shows it; elsewhere its window
  opens), and its row says so before it is chosen

#### Scenario: Every match stays reachable

- **WHEN** a search finds more World objects than one page of the box shows, including
  ones whose names, places and status read alike so that no further word tells them apart
- **THEN** the box shows a bounded page of them with rows to the next and previous pages
  that keep it open, and every match can be reached and chosen
- **AND** matches that read alike stay separate rows

#### Scenario: A command from the same box

- **WHEN** the user in Board presses Cmd+K and types "new workspace" and chooses it
- **THEN** the new workspace command runs

#### Scenario: The view keeps a chosen search

- **WHEN** the user in Town or Board types a search and chooses a result
- **THEN** the view lights its matches and its toolbar shows the search and its count
  until the user ends it, presses Escape in the view or changes view
- **AND** closing the box without choosing ends the search
- **AND** the search holds only what was typed and chosen, never a copy of World state

#### Scenario: Typing in a terminal

- **WHEN** a terminal or text field has focus and the user types `/` or Ctrl+F
- **THEN** the key reaches the terminal or field and the box stays closed

### Requirement: Switch herdr-core terminals in Spaces

While Spaces shows a herdr-core terminal, its tab strip SHALL list the live
terminals of that connection and runtime generation from the World object, grouped
by World's rooms, labelled by agent name or terminal label, the open one marked.
Choosing a tab by click or the TUI tab keys SHALL show that terminal and send nothing
to herdr-core. Navigator rows on a live core host SHALL only choose. Herdr TUI hosts
SHALL keep their strip.

#### Scenario: Choose a herdr-core agent in Spaces' navigator

- **WHEN** a live herdr-core host is listed in Spaces' navigator and the user clicks
  one of its agents
- **THEN** Spaces shows that agent's terminal, and the row offers no Herdr TUI menu,
  dragging or new workspace

#### Scenario: Switch between a core host's terminals

- **WHEN** Spaces shows a herdr-core terminal and the user clicks another tab in the
  strip, or presses the next, previous or numbered tab key
- **THEN** Spaces shows that terminal and marks its tab open, and no request is sent
  to herdr-core

#### Scenario: Terminals start and stop

- **WHEN** a terminal starts or stops on the core host while Spaces shows one of its
  terminals
- **THEN** the strip adds or drops that tab; if the open terminal stops it stays in
  the strip as gone, and Spaces moves to no other connection or runtime generation

#### Scenario: Core strip on a phone

- **WHEN** Spaces shows a herdr-core terminal on a phone
- **THEN** the strip scrolls when it overflows and hides while the host has one
  terminal, as the Herdr TUI strip does

### Requirement: Agents point the owner at a part of World

`herdr-world open <kind> <id>` SHALL show one element of World in the World browser page that saw the owner last, or with `--all` in every open page. It SHALL print a link, in the notification link format and without a login token, that does the same; `--print` SHALL print only the link. It SHALL never change anything, and an unverified caller SHALL get the link only.

#### Scenario: Open an agent's Chat in the page the owner uses

- **WHEN** a verified agent runs `herdr-world open agent Rowan --chat`, and World knows one agent named Rowan
- **THEN** the page that saw the owner last opens Rowan's window on Chat, on Rowan's connection at its runtime generation
- **AND** the command prints the link and exits 0

#### Scenario: A plain open shows the agent's Chat

- **WHEN** an agent runs `herdr-world open agent Rowan` with no `--chat`, `--terminal` or `--files`
- **THEN** Town, Board and Desk open Rowan's window on Chat, or on its terminal when Rowan's harness has no Chat

#### Scenario: An unverified caller gets the link only

- **WHEN** a process World cannot verify runs `herdr-world open view board`
- **THEN** no page changes, and the command prints the link with a line saying it was not opened

### Requirement: Open resolves through World

`open` SHALL resolve its id through the service's published World object, its questions and each host's Library. It SHALL accept these kinds, registered in one place beside the search kinds:

- an agent (`--chat`, `--terminal` or `--files`; Chat when none is given and its harness has one);
- a room;
- a question;
- a Library entry;
- a view.

It SHALL accept World names, `pane:`, `tab:` and `workspace:` IDs, ask IDs, and memory entry and artefact IDs.

#### Scenario: A room opens by its name

- **WHEN** an agent runs `herdr-world open room Lighthouse`, and World knows one room named Lighthouse
- **THEN** the page that saw the owner last opens that room's Inspector

### Requirement: Open refuses what it cannot name

`open` SHALL refuse:

- an unknown id: exit 4;
- an ambiguous id: exit 3, listing its matches;
- an element on an offline host: exit 3.

#### Scenario: An ambiguous or unknown id is refused

- **WHEN** two agents on different hosts are named Juniper and an agent runs `herdr-world open agent Juniper`
- **THEN** the command exits 3, lists both with their `pane:` ID and `--connection`, and opens nothing
- **AND** an id World does not know exits 4

### Requirement: Each view shows an opened element as search does

A page SHALL show an opened element through the path that choosing it in World's search takes, so both land in the same place. A view that can't show the kind SHALL say so. A page that has not yet heard from the element's host SHALL keep the element until it has; a Library entry SHALL also wait for the Library's first read of that host, so an entry made by agents that have since stopped still opens.

#### Scenario: A link to what a stopped agent made opens in a fresh page

- **WHEN** the owner opens a printed Library link to an artefact on a host whose agents have all stopped, in a new browser tab
- **THEN** the page opens the Library at that artefact once the host's shelf has been read

#### Scenario: A view that cannot show the kind says so

- **WHEN** Spaces receives a question to open
- **THEN** it shows a notice that Spaces has no Needs you, and opens nothing
