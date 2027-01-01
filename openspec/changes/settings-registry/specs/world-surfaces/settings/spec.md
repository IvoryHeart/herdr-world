## MODIFIED Requirements

### Requirement: Settings home and short Menu

World SHALL offer one Settings screen and one search over one registry of settings,
panels and commands, and Settings SHALL be the common settings menu.

#### Scenario: Settings home and short Menu acceptance rules

- **WHEN** World presents or operates this feature
- **THEN** Each entry SHALL
  have a stable ID, a category, a title and search words, and SHALL read and change its
  value through the store that owns it, so the value in Settings and on a view is one
  value. Features SHALL add entries from their own modules without changing the Settings
  screen, the Menu or the command box; duplicate IDs SHALL fail at once. Every setting
  and command SHALL be reachable from Settings; there SHALL be no second configuration
  dialog.

  The Menu SHALL list only these rows, grouped by what people do under a title
  each, in this order on desktop and phone: Upgrade first when an update is
  offered; Agents and rooms (Find or act; Agent profiles where World has the
  profile editor); Views (Zen mode where Zen changes something; Focus; Chimes);
  Integrations and Settings (Settings; Integrations; Add a device and Log out
  when the server requires a password); Help and community (Help; Tell us on Discord; Tell us
  in Discussions). Help SHALL open Settings at its Help category and
  Integrations at its Integrations page. Tell us on Discord SHALL open the
  community invite and Tell us in Discussions the project's Show and tell
  discussions, each in a new tab without opener or referrer; the command box
  SHALL also find the Discord. While Zen, or a phone's agent window in its
  place, parks the topbar, the agent window's bar and Zen's view controls SHALL
  offer the Menu, and the Menu SHALL open with the topbar in.

  The command box SHALL find the same settings and commands with the same search and
  SHALL change a setting or run a command from a result. Commands the command box
  offers SHALL be listed in the registry with the command box's admission: an action
  it refuses SHALL be shown disabled with its reason, it SHALL run only through the
  command box for the current connection, and the entries SHALL be withdrawn when the
  command box unmounts. Board surface, Board status pulses and Town lens SHALL share
  subscribed browser stores with their view controls. Settings and command-box choices
  SHALL update an already open view in the same tab without a reload, and each row SHALL
  say where its view control also appears. Other controls that require their view SHALL
  be listed and SHALL open that view's control. An entry whose availability depends on
  another value SHALL appear or disappear as soon as that value changes. A dialog opened from a Settings
  row SHALL return to Settings at that row when it closes.

  `?setting=<entry id>` SHALL open Settings at that entry and `?setting=<category>` at
  that category; the parameter SHALL be removed from the address once read. The retired
  `?settings=` preview parameter SHALL be removed from the address and SHALL change
  nothing.

#### Scenario: Menu in Zen

- **WHEN** Zen mode is on, or a phone shows an agent window in place of the
  topbar
- **THEN** the agent window's bar and Zen's view controls offer **Menu**
- **AND** a compact or narrow window bar offers it as a **⋯** item, so Back to
  chat keeps its place on the bar
- **AND** choosing it opens the Menu with Settings, Help and every other row

#### Scenario: Find a view-only control

- **WHEN** a user searches Settings or the command box for "lighting" or "night"
- **THEN** Town time of day is a result and choosing Night changes Town's lighting
  without opening Town's control

#### Scenario: Change the open Board or Town from Settings search

- **WHEN** the user chooses a Board surface, toggles Board status pulses or chooses
  a Town lens from Settings or the command box
- **THEN** the open view SHALL reflect that choice immediately in the same tab
- **AND** changing the same control on the view SHALL update Settings's value
- **AND** a fresh page SHALL start Town in Attention, remembering the last other lens
  for L and the ring; a choice from Settings before Town mounts SHALL still apply

#### Scenario: One command inventory

- **WHEN** a user searches Settings for "new workspace"
- **THEN** Settings lists the command box's Create workspace, runs it through the
  command box, and shows it disabled with the refusal reason when the active
  connection cannot create workspaces

#### Scenario: Open a setting by link

- **WHEN** a user opens World at `?setting=appearance.terminal-font-size`
- **THEN** Settings opens at Terminal font size, the address loses the parameter,
  and a reload does not open Settings again

#### Scenario: Unknown link

- **WHEN** a user opens World at `?setting=` with an ID no entry or category has
- **THEN** Settings opens at its All tab and no setting changes

#### Scenario: Old preview link

- **WHEN** a user opens World at `?settings=next`
- **THEN** World opens as usual with the short Menu, and the address loses the
  parameter

#### Scenario: Return from a dialog

- **WHEN** a user opens Layout from Settings and closes it
- **THEN** Settings opens again at the Layout row with focus on its Open button
