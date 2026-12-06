## ADDED Requirements

### Requirement: Published host observation

The World service SHALL read each ready Herdr TUI host once for every view, browser and the
CLI, and SHALL publish what Spaces shows in `world.snapshot`. A browser SHALL show only the
published host and SHALL NOT list a host, read a tab's layout, or keep a host fact of its own.

#### Scenario: What one host read publishes

- **WHEN** World reads a ready Herdr TUI host
- **THEN** It SHALL read the host's workspaces, tabs, panes and agents once, enriched with
  worktree parents, Git status and session activity, and SHALL publish them with the host's
  navigation facts (navigation mode, whether tabs move, endpoint availability) and the geometry
  of every split tab and of each room's active tab that the host's published topology admits,
  up to the published tab bound. Active tabs SHALL be read first.

  A tab's geometry SHALL be reused from the previous read of the same runtime generation while
  that tab keeps the same panes and no runtime event or write invalidated the host. A geometry
  reply for another tab SHALL NOT be published. Geometry World could not read SHALL be left out,
  and a view SHALL draw that tab provisionally from its published panes until World reads it.
  Pane scroll positions SHALL NOT be published.

#### Scenario: The host watch

- **WHEN** at least one browser is connected
- **THEN** World SHALL re-read its ready Herdr TUI hosts every 5 seconds, one read at a time, and
  SHALL announce `world_invalidated` only when the published revision changed. With no browser
  connected, World SHALL NOT re-read hosts on a timer. A runtime event, a resynchronization, a
  Git status change World observed, or a successful topology write SHALL invalidate that host's
  publication and announce it, so the next read starts after it.

  An observation request whose base matches the current publication SHALL be answered with
  `unchanged` and no snapshot. A failed host read SHALL keep the last publication stale and
  non-actionable.

#### Scenario: Session activity is the service's maximum

- **WHEN** World reads an agent's session activity
- **THEN** World SHALL publish, for each pane, terminal, agent and agent session on a host
  connection, the latest activity it has read. A later reading that is older or unavailable SHALL
  NOT lower it, a new runtime generation of the same connection SHALL keep it, and an entry for
  another agent session SHALL NOT apply. World SHALL keep at most 4,096 sessions per connection
  and drop the longest unlisted first. A service restart starts from its first reading. Every
  browser, every view and the CLI SHALL show the published value; a browser SHALL NOT keep its
  own maximum or history.

#### Scenario: Git status changes during a read

- **WHEN** World observes a Git status change for a host while a browser's projection of that
  host is in progress
- **THEN** the browser keeps showing the published value, and the change reaches it in the next
  publication; no browser patches its own copy from the event

#### Scenario: Two browsers, one read

- **WHEN** two browsers show the same host, one opened before an activity reading of 3500 and
  one opened after a later reading of 100 for the same session
- **THEN** World reads the host once per period and both browsers show 3500

#### Scenario: A host with many split tabs

- **WHEN** a host has 600 split tabs and 1,200 panes, within the published bounds
- **THEN** World publishes geometry for all 600 tabs, and the next unchanged read reuses all of
  them without another geometry read

#### Scenario: Idle host

- **WHEN** browsers are connected and nothing on a host changes for many periods
- **THEN** World re-reads it once per period, announces nothing, and no browser makes a request
  for it

#### Scenario: A pane prints output and nothing else changes

- **WHEN** a host's terminals print output, with no other change
- **THEN** the published revision does not advance and no browser receives a notice

#### Scenario: Unannounced change

- **WHEN** a host's lists or World-enriched fields change without a Herdr event, such as Git
  status after a commit or new session activity
- **THEN** within one period World publishes the change and every connected browser receives
  one notice

#### Scenario: Runtime replaced

- **WHEN** a host's runtime is replaced, for example after an SSH recovery
- **THEN** World publishes the new generation's read, browsers admit it after the catalogue
  change, and no reading, geometry or reply of the old generation is published for the new one

#### Scenario: Service without the capability

- **WHEN** the World service does not advertise `world_shared_acquisition`, for example after a
  rollback
- **THEN** the browser projects the published host and fetches the catalogue every 5 seconds

### Requirement: Shared Desk reads with reference-counted interest

The World service SHALL acquire each declared Desk read at most once per period for all browsers.
Host observation and session activity are not declared; World reads them for every view
(Published host observation).

#### Scenario: Interest ownership and acquisition fences

- **WHEN** World shares Desk reads across browsers
- **THEN** It SHALL publish each change to the browsers that hold
  it. Interest SHALL be keyed by connection ID and runtime generation, plus pane and agent session
  for session-scoped targets.

  A browser SHALL hold interest only while its page is visible. It SHALL hold the Desk targets it
  shows. It SHALL replace its whole declaration on every change and SHALL release it when hidden.
  The service SHALL count holders across sockets, and SHALL release a socket's declarations when
  that socket closes. When no holder remains, the service SHALL stop that acquisition and discard
  its cached results.

  It SHALL NOT overlap two acquisitions of one resource. It SHALL NOT publish a result whose
  runtime lease or generation is no longer current, or whose last holder has released it. It SHALL
  NOT send a placeholder before a result exists. Malformed declarations SHALL be rejected and
  well-formed unknown owners ignored. Interest SHALL NOT grant operation authority, select or wake
  a host, or change a view filter.

#### Scenario: Two browsers hold one Desk target

- **WHEN** two visible browsers hold the same Desk target
- **THEN** the service reads it once per period, and each browser receives the changes it has not
  yet received

#### Scenario: One of two browsers is hidden

- **WHEN** one of two browsers holding a Desk target is hidden
- **THEN** the other keeps receiving its changes, the hidden one receives none, and the service
  keeps reading it once per period

#### Scenario: Last holder leaves

- **WHEN** the last browser holding a Desk target closes its socket or is hidden
- **THEN** the service stops reading that target and publishes nothing for it, including a read
  already in flight

#### Scenario: Runtime replaced during an acquisition

- **WHEN** a host's runtime generation changes while a Desk read is in flight
- **THEN** its result is not published, and acquisition for the new generation starts only when a
  browser declares it

#### Scenario: Declaration names a removed profile

- **WHEN** a well-formed declaration names a connection that no longer exists
- **THEN** that owner is ignored and the browser's other owners are still read

## REMOVED Requirements

### Requirement: Focused observation without per-client polling

**Reason**: Browsers no longer re-list hosts, mark focused list calls, receive pushed recency or
keep session maxima. World reads each host once for every view and publishes the lists,
navigation, geometry and session activity in `world.snapshot` (world-one-object task 10.1).

**Migration**: `world.focused.observe`, marked list replies and the `world_agent_activity` push
are removed. Browsers read hosts through `world.snapshot` and its `world_invalidated` notices;
see Published host observation.

### Requirement: Shared acquisition with reference-counted interest

**Reason**: Focused observations and recency readings are no longer declared or reference-counted
per browser; World reads every ready host for all views (Published host observation). Only Desk
reads remain declared.

**Migration**: Desk reads keep their declarations, holder counting and fences under Shared Desk
reads with reference-counted interest. Session recency is the service's published maximum, so a
World restart starts from its first reading instead of a browser-held maximum.
