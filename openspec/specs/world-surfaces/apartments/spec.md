# World apartments

## Purpose

Keep agents that are no longer running discoverable, inspectable and explicitly
resumable on their original host, for both Herdr TUI and herdr-core.

## Requirements

### Requirement: Resident admission and identity

Apartments SHALL retain agents found asleep in supported harness histories,
agents whose terminals World observed end, and agents retired by the bin's bus.
One harness session SHALL identify one resident on its host; an observed ending
SHALL replace that session's found record. Disconnect, restart, runtime-generation
replacement and endings while World is stopped SHALL NOT count as observed endings.

#### Scenario: A host disconnects

- **WHEN** a host disappears while its agents were running
- **THEN** World does not invent resident endings; a later supported-history census may find their sessions asleep

### Requirement: Bounded historical discovery

World SHALL read connected hosts' Claude Code, Codex, Pi and Oh My Pi histories,
including Codex archived sessions, honouring CLAUDE_CONFIG_DIR, CODEX_HOME,
PI_CODING_AGENT_DIR and PI_CONFIG_DIR. Discovery SHALL run on first observation
and every 15 minutes, newest first, reading at most 400 transcripts per pass and
continuing longer histories one minute later. It SHALL read only initial bytes,
once per file per World run, and write nothing on the host.

#### Scenario: Histories exceed one pass

- **WHEN** a connected host has more than 400 eligible transcripts
- **THEN** World reads a bounded newest-first pass and continues a minute later
- **AND** Claude's `~/.claude/projects` and Codex's `~/.codex/sessions` and `archived_sessions` are the default roots; configured roots override them

### Requirement: Census exclusions and running sessions

Codex subagents and Claude sidechains SHALL NOT become residents. Transcripts
written within ten minutes SHALL wait for a later census. A resident whose
session runs at a desk SHALL be hidden until it stops, including when its terminal
returns to a shell; closing that terminal SHALL record its newer end. Kimi, Grok,
Muse and Antigravity histories SHALL NOT be scanned; their agents require an
observed ending.

#### Scenario: A resident runs again

- **WHEN** the resident's session is observed running at a desk
- **THEN** its asleep listing is hidden while it runs and returns when it stops
- **AND** running, recent, empty and evicted transcripts consume no resident capacity

### Requirement: Resident facts and closing reports

A resident SHALL keep its name, harness, project folder, room, tab, host, run
times, last task summary, linked PRs/issues and harness session. The closing
transcript message SHALL be added after move-in only when its host answers within
ten seconds; a World stop before that addition MAY lose the report. Found records
SHALL use the harness as name, transcript times and first request as summary,
without invented room, tab or linked work.

#### Scenario: Resolve a live session before move-in

- **WHEN** World observes the running agent
- **THEN** its session is the one Chat reads: Herdr's report, or for core a linked Codex session, Claude process record or launch command, read again while it runs
- **AND** a slow closing-report read cannot delay saving the resident's other facts

### Requirement: Apartments entry points

Town's green APARTMENTS sign on its sandstone park building, the town center
ring's Buildings and Board's hub SHALL open the same residents, in place in
Town and in a window from Board's hub. The building's sign and Board's hub SHALL
show resident counts; the ring SHALL NOT. Town SHALL place the building beside
the town center, left of the plaza or right when needed, and hide it when the
town is too small. Bus arrivals SHALL increase the sign's count as their agents
walk in.

#### Scenario: Open from Board on a phone

- **WHEN** the user opens Apartments from Board's hub
- **THEN** the same residents are available as through Town's building and ring

#### Scenario: Open from the town center ring

- **WHEN** the user chooses **Buildings → Apartments** in the town center ring
- **THEN** Apartments opens in place, as a press on its sign does

#### Scenario: Open from the ring without a building

- **WHEN** the town is too small for the Apartments building and the user
  chooses **Buildings → Apartments**
- **THEN** the residents open in the window Board's hub uses

### Requirement: Kept resident appearance

Residents SHALL show their Town character on their terminal colour with a harness
icon, in the list and larger in detail, alike for TUI and core. Move-in SHALL keep
the pane's chosen avatar, else its profile look, else its drawn character, and its
tab colour, else its spawning parent's tab colour, else its room colour.

#### Scenario: Inspect a recorded resident

- **WHEN** a resident has a kept appearance
- **THEN** list and detail retain it together with harness, project, room and host facts

### Requirement: Honest fallback appearance

A resident without a kept avatar SHALL use its profile's look, else a profile of
the same harness, else World's default character, with hover guidance naming the
basis and a plain colour tile. The one-load `?apartments-preview=avatars` fixture
SHALL show synthetic avatar cases, remove its parameter immediately and save
nothing.

#### Scenario: Census finds an old session

- **WHEN** a resident has no captured live appearance
- **THEN** its fallback identifies the basis rather than claiming an observed avatar

### Requirement: Search and resident detail

Apartments SHALL list newest residents first, 200 at a time, with Newer and
Older to page through every resident. Search SHALL find residents by name,
harness, project/folder, room, host, summary/report, issue or PR number,
repository and run or move-in day. Detail SHALL show
facts, admission reason, summary, report and linked work. Read history SHALL
use Inspector's host-qualified transcript reading, with the latest 200
messages and expandable full messages, requiring the owning host connected.

#### Scenario: Find an older pull request

- **WHEN** the user searches `#42`, `PR 42`, a repository or a day such as `2026-11-19`
- **THEN** matching older residents remain discoverable beyond the first 200-row page

#### Scenario: Page through every resident

- **WHEN** 256 residents are listed
- **THEN** the window shows "1–200 shown, newest first", and Older shows the
  remaining 56

### Requirement: Explicit same-host resume

Resume in room SHALL run Claude's `claude --resume <session>` or Codex's
`codex resume <session>` on the resident's original host, in its old room if
present or a chosen room. TUI SHALL open the new terminal; core SHALL report it
back. World SHALL also show the manual command. Another host, missing session or
another harness SHALL refuse resume. The resident SHALL remain stored either way.

#### Scenario: The old room is gone

- **WHEN** the user resumes a supported resident whose original room no longer exists
- **THEN** the user chooses a current room on that same host before launch

### Requirement: Eviction and resident bounds

Evict SHALL require the Evict… then Evict confirmation, forget the resident and
leave its host transcript intact. Later census SHALL NOT recreate it; running
again followed by an ending World observes MAY do so. Apartments SHALL list
every resident from World's agent store, whatever its age or number, and
SHALL never trim the records automatically.

#### Scenario: Census sees an evicted transcript

- **WHEN** a later pass encounters a session the user evicted
- **THEN** it stays absent until it runs again and World witnesses its ending

#### Scenario: A session World did not start

- **WHEN** the census finds a session in a harness history that no World agent ran
- **THEN** World records it as an ended agent record holding that conversation, and Apartments lists it from the agent store like every other resident

#### Scenario: More than 5,000 residents

- **WHEN** the agent store holds more than 5,000 residents, or the census finds more than 5,000 past conversations
- **THEN** Apartments lists every one of them and every record stays in the store

#### Scenario: The residents table retires

- **WHEN** World upgrades a database whose residents table is full
- **THEN** every resident that table listed is still listed, and the census adds the sessions the table had trimmed

#### Scenario: Records repeating one conversation

- **WHEN** several agent records hold the same conversation and are the newest
- **THEN** that conversation is one resident, listed once

### Requirement: Apartments resident avatars

The Apartments window SHALL draw every resident, in its list and in the
opened resident view, with the avatar components live agents use: its Town
character on its colour tile with its harness icon, alongside its harness,
project, room and host.

#### Scenario: Apartments resident avatars acceptance rules

- **WHEN** World presents or operates this feature
- **THEN** Herdr TUI and herdr-core residents SHALL share one
  look. A resident's avatar SHALL be, in order: the Town character kept at
  move-in; else, when the kept record names no profile, the character Town
  draws from the resident's terminal identity; else the named profile's current
  look; else the look of a profile with the same harness; else World's default
  character for its terminal identity. The window SHALL say, on the avatar,
  when it shows a profile's, a same-harness or the default avatar. A resident
  without a kept colour SHALL show the plain tile. The window SHALL never show
  a blank or broken avatar.

#### Scenario: Resident with a kept avatar

- **WHEN** an agent with an avatar chosen for its pane ends and moves in
- **THEN** its resident shows that character on the colour its table had in
  Town, in the list and in the resident view

#### Scenario: Spawned resident keeps its inherited colour

- **WHEN** a spawned agent whose table has no colour of its own, in a room
  of another colour, ends while its parent's table is teal
- **THEN** its resident shows teal, the colour Town showed, not the room's

#### Scenario: Resident from before avatars were kept

- **WHEN** a resident record has no appearance and no profile with its
  harness exists
- **THEN** the window shows World's default character for its terminal
  identity on the plain tile and says it is the default avatar

#### Scenario: Profile deleted after move-in

- **WHEN** a resident's kept look is unreadable, its profile was deleted and
  another profile of the same harness exists
- **THEN** the window shows that profile's look and names it as the nearest
  avatar

### Requirement: Apartments resident usage

Apartments SHALL show, under each listed resident and in the opened
resident, its usage over the seven days Usage keeps, summed over its usage
agent IDs and worded as an agent card's line: time at work, waiting on you
and tokens. A harness World reads no token log of SHALL read "tokens and
cost not available for this harness". With none counted in those days it
SHALL read "Usage unknown" and why, never zero, and SHALL be empty while the
read is not in.

#### Scenario: Resident with counted runs

- **WHEN** a resident ran twice this week under two usage agent IDs
- **THEN** its line shows the two runs' time and tokens added together

### Requirement: Resident usage shared with other runs

When other listed residents share any of a resident's usage agent IDs (runs
of one harness that followed each other in one shell terminal are counted
as one agent), its line SHALL say so after "This week": "This week, with 1
other run in its terminal: …" or "with N other runs".

#### Scenario: Two runs in one shell terminal

- **WHEN** two residents ran one after the other in one shell terminal and
  carry the same usage agent ID
- **THEN** both lines read "This week, with 1 other run in its terminal:"
  followed by the shared time and tokens

### Requirement: A first census says it is still reading

What the census finds SHALL be kept in World's agent store. While a host's
census pass leaves transcripts for a later pass, World SHALL publish the
Apartments counts as still reading, and views SHALL say so instead of a count.

#### Scenario: A first census still reading

- **WHEN** a host's first census needs more than one pass
- **THEN** `world.snapshot` counts say it is still reading until the pass that reads the last transcript, or until the host disconnects
- **AND** Town's Apartments sign, its lobby board, the Apartments window and Board show that it is still reading rather than a number that keeps climbing

#### Scenario: Restart after a census

- **WHEN** World restarts after a census has recorded a host's residents
- **THEN** the residents list from the agent store at once and the census reads none of their transcripts again

### Requirement: Apartments open in place

Apartments SHALL open in place, as the Town requirement *Places that open in
place* requires, keeping the building's exterior. Its first level SHALL be
the lobby and the harness blocks; its second level SHALL be one block's
older floors.

#### Scenario: Apartments in place acceptance rules

- **WHEN** the user presses the Apartments building or its sign in Town
- **THEN** the front wall fades to the lobby and blocks, no window opens, and
  Escape returns to Town

### Requirement: Apartments blocks per harness

Apartments SHALL show one block per harness that has residents, with its
product name and resident count. A block's lowest floors SHALL be today and
yesterday, each flat showing one of that day's newest residents asleep, with
a name-tag button opening its detail. Counts and each floor's residents SHALL
come from the service.

#### Scenario: Apartments blocks acceptance rules

- **WHEN** Apartments opens with residents of Claude Code, Codex and Pi
- **THEN** three blocks show, each with its name and count, and flats show
  each block's newest residents asleep with name-tag buttons.

  Blocks SHALL run Claude Code, Codex, Pi, Oh My Pi, then the others by name;
  residents with no recorded harness SHALL share an Other block. A sleeping
  resident SHALL be its close-up character in its kept or fallback look.
  Names, counts and actions SHALL be text and buttons over the art. Days
  SHALL be move-in days in the service's local time.

#### Scenario: A day with more residents than flats

- **WHEN** 28 Claude Code residents moved in today and a floor holds three flats
- **THEN** today's floor shows the three newest and its plate reads "+25 more",
  which lists all 28

#### Scenario: No residents yet

- **WHEN** no harness has a resident
- **THEN** the lobby says no one lives here yet and how agents move in, and no
  block shows

### Requirement: Apartments away agents in place

When agents are away after a runtime restart, the lobby SHALL show "N agents
are away" with **Resume agents** before the blocks, with the resume and
binding rules of `world-agent-identity` unchanged. An away agent's
conversation SHALL stay a resident of its harness's block, and its detail
SHALL say it is away.

#### Scenario: Resume agents from the lobby

- **WHEN** a runtime restart leaves two Claude Code agents away and the user
  opens Apartments in Town
- **THEN** the lobby says "2 agents are away" with **Resume agents**, and
  resuming brings back the same two agents, each walking out of the building.

  The away line SHALL come from the service's residents that name an away
  agent, whatever floors are shown.

#### Scenario: Away line on a phone

- **WHEN** agents are away and the user opens Apartments on a phone
- **THEN** the away line and **Resume agents** show at the top of the lobby,
  above the block chooser, without panning

#### Scenario: Away conversation on an older day

- **WHEN** an away agent's conversation moved in on a day older than
  yesterday
- **THEN** the away line still counts it, and search, the directory and that
  day's floor reach the resident, whose detail says it is away and offers
  Resume in room

### Requirement: Apartments older floors by day

A block's older floors control SHALL open the second level: that block grows
upward with one floor per move-in day, newest nearest the ground, at most one
directory page of days at a time, while other blocks dim. Each floor SHALL
name its day, how many moved in and how many more it holds, and open that
day's full list. A directory SHALL page through older days and say how many
earlier residents remain, reachable by search. Growth SHALL rise over dimmed
Town without moving any lot.

#### Scenario: Jump to an older day

- **WHEN** the user opens the Claude Code block's directory and chooses its
  second page
- **THEN** the block shows those days' floors, each with its count, and a
  floor's plate lists every resident of that day

### Requirement: Apartments lobby search and resume walk-out

The lobby SHALL open the existing resident search across every block. A
confirmed Resume in room SHALL show the resident waking and walking out
toward its room, its flat then empty while it runs. A refused resume SHALL
leave it asleep with the reason in its detail. Under reduced motion the flat
SHALL simply empty. On a phone a block chooser SHALL reach every block
without panning or swiping.

#### Scenario: Resume a Codex resident

- **WHEN** the user resumes a Codex resident in Orbit and the start is confirmed
- **THEN** the resident walks out of the building toward Orbit and its flat
  is empty while it runs

#### Scenario: Resume refused for Pi

- **WHEN** the user opens a Pi resident
- **THEN** its card says World cannot resume it and no walk-out happens

### Requirement: Resident usage opens the observatory

Activating any resident's usage line, from Town or from Board, including
one whose usage is unknown, SHALL close Apartments, show Town and open the
observatory's This week grouped by Agent. A resident with usage rows this
week SHALL open with its agent's card open; one without rows SHALL open
This week with no card.

#### Scenario: Opening a resident from Board

- **WHEN** Board is shown and the user activates a resident's usage line in
  Apartments
- **THEN** Apartments closes, Town is shown and the observatory opens on
  This week by Agent with that resident's card open

### Requirement: Resident unknown usage names its reason

A resident's unknown usage SHALL name its reason: one found in its
harness's history without usage agent IDs reads "Usage unknown: found in
its history, World kept no usage for it"; another without them reads
"Usage unknown: World did not record it while it ran"; one with IDs but no
row this week reads "Usage unknown: nothing recorded this week".

#### Scenario: Resident found in a harness history

- **WHEN** a resident World found asleep in its harness's history is listed
- **THEN** its line reads "Usage unknown: found in its history, World kept
  no usage for it"

### Requirement: Bounded Apartments pages

Views SHALL read Apartments counts only from `world.snapshot` and SHALL ask
`world.apartments.list` only for the page they show: a search's matches
from an offset, residents by ID, which of some terminals are listed, or the
away agents' residents (the newest per away agent World can resume) from
an offset. A page SHALL hold at most 200 residents and 256 KiB of resident
JSON, newest first, with the total and the number matching. No view SHALL
read every resident.

#### Scenario: Thousands of residents

- **WHEN** a Town tab opens with 5,500 residents listed
- **THEN** it reads the counts from `world.snapshot` and no Apartments reply
  holds more than one page

### Requirement: Bounded floors and away agents

A floors, directory or day query SHALL carry at most 256 KiB of residents
across its floors and day list, while its counts still count every
resident. Away agents' residents SHALL come only as their own pages.
**Resume agents** SHALL read the first away page while World publishes away
agents, and the remaining away pages one at a time when pressed, so it
still resumes every away agent.

#### Scenario: Thousands of away agents with long reports

- **WHEN** hundreds of away agents' residents, or a day of 200 residents,
  carry long summaries and reports
- **THEN** each Apartments reply stays within 256 KiB of residents, and
  **Resume agents** reads the away pages one by one and resumes every agent

### Requirement: Apartments reads follow the revision

`world_apartments_changed` SHALL carry the service's revision. A view SHALL
ask again only when that revision passes the revision of the page it shows,
or its connection is new; no view SHALL read on connect. The revision SHALL
also move when a fact residents show from another source changes (a host's
label or runtime, the profiles their looks come from), so shown pages ask
again and show it.

#### Scenario: An agent finishes with Town open in several tabs

- **WHEN** an agent ends while three tabs show Town
- **THEN** each tab asks again only for the page it shows, if any

#### Scenario: A host is renamed while a page shows its residents

- **WHEN** a host's label changes and no resident changed
- **THEN** the revision moves and the shown page, asked again, names the
  host by its new label

### Requirement: Apartments writes return their changes

A storage write SHALL return only the residents it changed, by slot, and
the service SHALL apply them to the list it holds without reading, copying
or comparing the whole list, and SHALL keep each unchanged resident's shown
object, even when the profiles it read are a new copy with the same content.
Evict SHALL answer with the new revision only.

#### Scenario: An agent ends among 5,500 residents

- **WHEN** an agent's record ends while 5,500 residents are listed
- **THEN** the write returns that agent's residents only, and every other
  resident keeps its object in the service's list
