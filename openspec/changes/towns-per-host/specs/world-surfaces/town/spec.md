## ADDED Requirements

### Requirement: A section per host in per-host buildings

Town SHALL stay one town, with one building of each kind and an office per host. The University, Library, Observatory and Apartments SHALL each have one section per host World publishes, called a host and labelled with the host's name, the same word in every building. A section SHALL show only its host's facts and offer only its host's actions. The shared places SHALL stay as they are.

#### Scenario: Three hosts

- **WHEN** World publishes atlas, buildbox and pi-lab and the user opens the Library
- **THEN** Town still has one Library, with three hosts: atlas, buildbox and pi-lab. The buildbox section shows only buildbox's memory files.

#### Scenario: Shared places unchanged

- **WHEN** World publishes three hosts
- **THEN** the Board, Reception, Post office, Integrations, Vault, Warehouse, Shipyard and Harbour stand once each, as they do with one host, with no sections

### Requirement: What a section holds

A section SHALL hold the building's existing inside for its host only: in the University, a college per harness; in the Library, that host's shelves; in the Observatory, that host's gauges and boards per harness, never another host's reading; in the Apartments, that host's harness blocks, each with a floor per day. Hiring from a University section SHALL default the destination to that section's host.

#### Scenario: Apartments nesting

- **WHEN** pi-lab has Claude and Codex conversations from Monday and Tuesday and the user opens the Apartments on the pi-lab section
- **THEN** the section shows a Claude block and a Codex block, each with a Monday floor and a Tuesday floor, and nothing from another host

#### Scenario: Hiring from a host's University section

- **WHEN** the user hires a Codex agent from the University's buildbox section
- **THEN** the hire card's destination host is buildbox

### Requirement: Section counts

World SHALL publish each section's tab count and needs-you count as follows:
- University: ready harnesses; needs you: installed harnesses that need sign-in;
- Library: memory files; no needs-you count;
- Observatory: harnesses with limits read; needs you: harnesses whose limit is reached or runs out early;
- Apartments: past conversations found; no needs-you count.

#### Scenario: A mission that needs you

- **WHEN** buildbox's Claude limit is reached and its Codex limit is on pace
- **THEN** the Observatory's buildbox tab shows 2 limits read and a needs-you count of 1

### Requirement: Town unchanged outside the buildings

Town's layout and every building's outside SHALL stay as they are: no place SHALL be added, moved or reshaped, and no building's art, plaque or sign SHALL change for hosts. Only the insides of the University, Library, Observatory and Apartments SHALL show sections.

#### Scenario: Ten hosts outside

- **WHEN** World publishes ten hosts
- **THEN** Town's layout, the four per-host buildings' art, plaques and signs, and the Board, Post office and Waterfront are where and as they are with one host

### Requirement: The section strip

An open per-host building SHALL show its sections as one strip of tabs in its top band, in published host order. Each tab SHALL show the host's colour and name, "this computer" on World's own host, and the section's published counts. With one host there SHALL be no strip. Past six tabs on a laptop, or three on a phone, a list button SHALL list every section with its status and counts. The strip SHALL NOT scroll sideways or need a swipe.

#### Scenario: One host inside

- **WHEN** World publishes only atlas and the user opens the Library
- **THEN** the band reads "Library · atlas", with no strip, as today

#### Scenario: Three hosts on a laptop and a phone

- **WHEN** World publishes atlas, buildbox and pi-lab and the user opens the Observatory, on a 1440 × 900 window or a 390 × 844 phone
- **THEN** the band shows three tabs, "atlas · this computer", "buildbox" and "pi-lab", each with its counts

#### Scenario: Ten hosts

- **WHEN** World publishes ten hosts and the user opens the University on a laptop
- **THEN** the band shows six tabs and a "Hosts (10)" button, which lists all ten hosts with their status and counts
- **AND** on a phone it shows three tabs and the same button

### Requirement: The first section shown

Opening a per-host building SHALL show, in this order: the section of the host the opener named (a link, an agent's or room's menu, a search result); otherwise the section last used in that building in this browser; otherwise this computer's section. A named host World doesn't publish SHALL count as none named. Pressing a tab, or `[` and `]`, SHALL switch sections and keep the building open. The keys SHALL be Town actions in Keyboard shortcuts and stay silent while the user types.

#### Scenario: Opened for an agent

- **WHEN** the user opens Memory from the menu of an agent on buildbox
- **THEN** the Library opens on the buildbox section

#### Scenario: Reopened

- **WHEN** the user last viewed the pi-lab section, closed the Library and opens it again from its building
- **THEN** the Library opens on the pi-lab section

#### Scenario: Next section

- **WHEN** the atlas section is shown and the user presses `]`
- **THEN** the buildbox section shows and the Library stays open

### Requirement: Sections follow the Hosts filter

A host the Hosts filter hides SHALL have no tab in any per-host building, and its sections SHALL not be searched. If the open section's host is hidden, the building SHALL show the first shown section in published order. If every host is hidden, the building SHALL say so and offer the Hosts filter.

#### Scenario: The open section's host is hidden

- **WHEN** the pi-lab section is open and the user unticks pi-lab in the Hosts filter
- **THEN** pi-lab's tab goes, and the Library shows the first shown host

### Requirement: Section status

Each section SHALL show the status World publishes for it:
- live: its facts and its actions;
- reading: "Still reading", never zero, and no actions;
- unavailable: greyed, with the reason and what would fix it, and no actions;
- offline: greyed with "offline · as of <time>", its last facts marked "as of", and every action off with its reason.

#### Scenario: A section still reading

- **WHEN** World has connected to macbook and has not finished its first read of macbook's memory files
- **THEN** the macbook section reads "Still reading", shows no count and offers no actions

#### Scenario: An unavailable section

- **WHEN** buildbox's hc answers `needs_update` for `machine.exec` and the user opens the Library on the buildbox section
- **THEN** the block is greyed, reads the reason and "To fix: update hc on buildbox", and Edit and every other action are off

#### Scenario: A Windows host

- **WHEN** a host is a Windows computer with only a Herdr TUI runtime
- **THEN** its Library section is unavailable with "Windows hosts aren't supported", as today; its University section shows harness readiness from Herdr's `integration.list`; its Observatory and Apartments sections are unavailable with "Needs a Unix shell"; its office stands as today

#### Scenario: An offline section

- **WHEN** pi-lab disconnects while its Library block is open
- **THEN** the block stays open, greyed, reading "offline · as of 14:05", with its last books marked "as of" and Edit disabled with the reason

### Requirement: Search across sections

Town's search SHALL cover the names each shown section keeps ready (file, skill, harness and conversation names), bounded per host. Each result SHALL name its building and section; choosing one SHALL open that building on that section. A building's own search SHALL cover those names in every section, grouped by section, and lines inside files only in the open section. Offline results SHALL be marked "as of"; a reading or unavailable section SHALL be listed as not searched, with why.

#### Scenario: Town search

- **WHEN** the user searches Town for "deploy notes" and a memory file of that name exists on buildbox
- **THEN** the result reads "deploy notes · Library · buildbox", and choosing it opens the Library on the buildbox section

#### Scenario: Building search

- **WHEN** the user searches the Library for "release" and matching file names exist on atlas and pi-lab, while macbook is still reading
- **THEN** the results are grouped under the atlas section and the pi-lab section, and a line reads "macbook: not searched, still reading"

#### Scenario: Offline results

- **WHEN** pi-lab is offline and its last kept names include "release checklist"
- **THEN** the result is listed under the pi-lab section, marked "as of 14:05"

### Requirement: Second host acceptance

Every per-host building's section SHALL work for a remote host that has plain `sh` but no Bun, Node, Python or `herdr-world` CLI, whether that host runs only herdr-core or only Herdr TUI. It SHALL show the host's facts or say what is missing, and its actions SHALL work or be refused with the reason.

#### Scenario: Second host, herdr-core only

- **WHEN** World is connected to buildbox, which runs only herdr-core with none of Bun, Node, Python or the `herdr-world` CLI, and the user opens buildbox's University, Library, Observatory and Apartments sections
- **THEN** each shows buildbox's facts or is unavailable with a reason naming what is missing, and none fails with "neither Bun nor Node" or "Python 3"
- **AND** hiring onto buildbox starts the agent through herdr-core with its parent link, or is refused with the reason. The hire card says that without the `herdr-world` CLI there, the agent can report only to its parent.

#### Scenario: Second host, Herdr TUI only

- **WHEN** World is connected to pi-lab, which runs only Herdr TUI with none of Bun, Node, Python or the `herdr-world` CLI, and the user opens its sections
- **THEN** each shows pi-lab's facts read with plain `sh` over SSH, or is unavailable with its reason
- **AND** hiring onto pi-lab starts the agent with today's Herdr launch and no parent link. The hire card says that without the `herdr-world` CLI there, the agent's asks and results can't reach World.

### Requirement: Limits per host in the Observatory

Each Observatory section SHALL show its own host's usage and limits only, never a total or a gauge shared across hosts. Where World publishes the same opaque account id for two hosts, each section MAY note it ("Same account as on macbook").

#### Scenario: Limits per host

- **WHEN** atlas and macbook each have a Claude login, and World publishes the same account id for both
- **THEN** each Observatory section shows only its own host's limits and may note "Same account as on" the other host, and no view adds the two together

### Requirement: Section links carry their host

A link to a per-host building SHALL name its host's published id, percent-encoded (`town/<place>?host=<host id>`), and every view SHALL open that building on that host's section from it. A link whose host id World no longer publishes, for example after a profile's destination changed, SHALL open as if no host were named.

#### Scenario: Open from another view

- **WHEN** the user opens Memory for macbook from the Board's hub
- **THEN** Town shows, and the Library opens in place on the macbook section

#### Scenario: A stale link

- **WHEN** a link names `ssh:old-name`, and that host's profile now points at a new destination
- **THEN** the Library opens on the last used section, else this computer's

### Requirement: The World view shows the same sections

The World view SHALL keep an island per host for its offices, and its per-host buildings SHALL show the same section strip and counts Town shows, in place of a host picker. Opening one from another island's context SHALL open that island's host's section.

#### Scenario: Opened from an island

- **WHEN** the user opens the Library from buildbox's island in the World view
- **THEN** the Library opens on the buildbox section, with the same tabs Town shows

## MODIFIED Requirements

### Requirement: Town Observatory opens in place

The observatory SHALL open in place, as Places that open in place requires,
with Limits as its first level and This week as its second. Its exterior,
sign and lit tower windows SHALL keep today's art. Every fact it shows
SHALL come from the shared usage read and World's agents and rooms; it
SHALL write nothing.
With more than one host, its boards and budget cards SHALL show only the
open section's host.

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
  board SHALL open its budget card: each host's reading (with more than one
  host, the open section's host only) and the agents at work.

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

#### Scenario: One host's limits

- **WHEN** atlas and buildbox each have a Claude limits reading, and the
  observatory is open on the buildbox section
- **THEN** Claude's board shows buildbox's reading and its budget card
  lists buildbox only; choosing the atlas tab shows atlas's, and the sign
  outside is unchanged
