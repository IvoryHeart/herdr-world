## MODIFIED Requirements

### Requirement: Common view navigation

The native World shell SHALL offer the World view, Town, Board, Desk, Code and Spaces once each in every
view switcher, on the desktop and the phone layout, in Zen and with the bars, and SHALL keep rendered view, browser
history and canonical paths `/world`, `/town`, `/board`, `/desk`, `/code` and `/spaces` consistent.

#### Scenario: Common view navigation acceptance rules

- **WHEN** World presents or operates this feature
- **THEN** The
  World root and unknown paths SHALL resolve to the default view: the World view when the shell's resolved
  layout is desktop and a hardware WebGL2 probe passes, otherwise Town. Invalid view values SHALL resolve to
  that default view, except the retired values covered by Retired view addresses; explicit canonical paths,
  including `/town`, `/world`, `/desk` and `/code`, SHALL retain their requested views. The default SHALL be
  decided once per page load.
  The view selector SHALL occupy the existing Roamgate-derived top bar between the World version and
  Hosts filter; a muted aggregate health indicator with the bounded space/agent/stale summary
  in its accessible label and tooltip SHALL remain in that top bar. The shell SHALL provide one shared
  view-control slot there for view-specific search and controls. World SHALL NOT stack a second
  view-navigation, Visual Control Plane status bar or view-local search/zoom header above the
  application stage.
  The inherited Spaces workspace navigator, focused tab strip and review-annotations control SHALL
  remain the common frame around the World view, Town, Board, Desk, Code and Spaces. Changing views SHALL replace only the
  center surface. Inspector-created review drafts SHALL remain visible and editable through the same
  workspace-qualified annotation panel in every view. Selecting a workspace or pane through either
  the navigator or the focused tab strip SHALL resolve through the same qualified World selection
  path and update the docked Inspector only after exact focus succeeds.
  The default view SHALL be the primary surface after a valid managed profile is selected. The World view,
  Town and Board SHALL remain spatial views of the same topology, and Spaces SHALL remain the first-class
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

- **WHEN** a user changes among the World view, Town, Board, Desk, Code and Spaces
- **THEN** the view selector, version, aggregate health summary, Hosts filter, Manage connections,
  applicable view controls and shell tools remain in one top bar and the selected view receives all
  remaining vertical workspace

#### Scenario: Use the common workspace frame

- **WHEN** a user changes among the World view, Town, Board, Desk, Code and Spaces with the current host filter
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
- **THEN** World opens the default view as the primary surface and keeps the other views available
  through the same navigation and shell

#### Scenario: Open the default view

- **WHEN** a user loads the World root, an unknown route or an invalid view value on the phone layout, or
  where the hardware WebGL2 probe fails
- **THEN** Town appears within the common shell and connection onboarding remains
  available if no admitted runtime exists

#### Scenario: Open an explicit view route

- **WHEN** a user loads `/world`, `/town`, `/board`, `/desk`, `/code` or `/spaces`
- **THEN** the requested view appears and subsequent browser history preserves that
  explicit selection

#### Scenario: Code is another World projection

- **WHEN** a user opens a qualified room in Code and navigates back to Town or Board
- **THEN** history, shell and entity context remain consistent without creating another app or duplicating terminal ownership

#### Scenario: Open the default view on the desktop layout

- **WHEN** a user loads the World root on the desktop layout and the hardware WebGL2 probe passes
- **THEN** the World view appears within the common shell, connection onboarding remains available
  there if no admitted runtime exists, and `/town` still opens Town

#### Scenario: Resize after load

- **WHEN** a user resizes the window across the layout breakpoint after the World root opened
- **THEN** the open view stays; the default is not decided again until the next load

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
- **THEN** the box closes, the agent is selected with its card and the camera on it, the
  view stays Town and nothing opens, so the card's keys work at once
- **AND** the World view does the same

#### Scenario: The camera follows the list

- **WHEN** the user in Town or the World view moves through the results with the arrow keys
- **THEN** the camera goes to the highlighted result once the highlight rests, and the
  selection does not change; a pointer over the list moves nothing

#### Scenario: Opened with nothing typed

- **WHEN** the user opens the box
- **THEN** it lists who needs the user, then the agents active last, then the actions of
  what is selected on the map with their real keys, then its commands

#### Scenario: A state is searched

- **WHEN** the user types "idle"
- **THEN** the idle agents come before any setting or command with that word

#### Scenario: Choose goes to the result in Board

- **WHEN** the user in Board types part of an agent's name and chooses it
- **THEN** Board pans to the agent's card, unfolding its workspace if folded, and marks
  it, the view stays Board, no window opens, and the box stays open with its list
- **AND** choosing the same result again closes the box and opens its Inspector;
  Desk and Code, which have no map, open it on the first choice

#### Scenario: Choose closes the list on a phone

- **WHEN** the user on the phone layout in Town, Board or the World view types part of a
  name and chooses a result
- **THEN** the box closes, because its list covers the whole map, and the view goes to
  the result and marks it as on a wider screen, so the result is in view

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

- **WHEN** the user in Board types a search and chooses a result
- **THEN** the view lights its matches and its toolbar shows the search and its count
  until the user ends it, presses Escape in the view or changes view
- **AND** closing the box without choosing ends the search
- **AND** the search holds only what was typed and chosen, never a copy of World state

#### Scenario: Typing in a terminal

- **WHEN** a terminal or text field has focus and the user types `/` or Ctrl+F
- **THEN** the key reaches the terminal or field and the box stays closed


## ADDED Requirements

### Requirement: World view in the shell

The shell SHALL offer the World view at `/world`, placed before Town in
every view switcher (the desktop's, the phone's bottom navigation, Zen's
view menu and the command box's views), and SHALL load it only when first
shown. It SHALL
render inside the shared shell and use its Needs you, One search, Settings
and shared Inspector, so a terminal opened from it stays the same
presentation after switching views. The root on the phone layout SHALL
still open Town.

#### Scenario: Open the World view

- **WHEN** the user presses World in the view switcher
- **THEN** the address shows `/world`, the view loads, and switching to Town keeps any open terminal

#### Scenario: Order in the switcher

- **WHEN** the shell lists its views on the desktop or the phone layout
- **THEN** World comes immediately before Town

#### Scenario: Phone navigation

- **WHEN** the shell shows its phone navigation, with the bars or as Zen's view menu
- **THEN** it offers the World view first, then Town, Board, Desk, Code and Spaces, and pressing World opens `/world`
