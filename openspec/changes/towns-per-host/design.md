## Context

Hosts used in examples are synthetic: **atlas** (the computer World runs on), **buildbox** (Linux, herdr-core over SSH), **pi-lab** (Linux, Herdr TUI over SSH) and **macbook** (macOS, herdr-core over SSH).

Town draws office buildings per host: per machine, or per runtime under "Group runtimes". It draws one civic place of each kind for all hosts together. What each place reads today (`origin/main` 478a561c1, with #1654 open):

| Place | Reads | Source | Per host or global | Another host today | Needs on that host |
| --- | --- | --- | --- | --- | --- |
| Office buildings | rooms, tabs, agents | runtime API | per host | shown | nothing |
| Reception, Post office, Board | queue, asks, elements | World's store | global | shown, all hosts together | nothing |
| University (#1654) | harness readiness, skills, MCP servers | a JavaScript program on the host | per host | **broken** without Bun or Node | Bun or Node |
| Library | harness memory files | a Python program on the host | per host | works only with Python 3; Windows refused | Python 3 |
| Observatory, spend boards | usage, cost, limits | a usage program on the host; account limits through the harness login (#1685); the Claude status-line tap | per host | a host without Bun or Node is missing | Bun or Node |
| Apartments | past conversations | `find`/`stat` with `sh` over SSH; records in World's store | source per host | shown | nothing |
| Warehouse, Shipyard, Harbour | pull requests, unreleased work, releases | GitHub via the World computer's sign-in; each room's git remote | global | shown | `git` |

## Goals / Non-Goals

**Goals**
- Every host's own facts readable, and drawn in its own town, with nothing installed on that host.
- One map that shows every town at once, for 1, 3 and 10 hosts, on desktop and phone.
- One published answer for every view: towns, reach and place status.
- A check that keeps remote hosts working: the Second host acceptance.

**Non-Goals**
- World nodes (a World on each host: #187, and step 2 of `world-remote-agents`).
- Adding up usage, limits or memory across hosts.
- Changing how agents are started on other hosts (`world-remote-agents`, #1647).

## Decisions

### D1. The rule: per host or shared

A fact lives in the town of the host where its source of record is. A fact whose source is World itself, or a service that belongs to no host, stands once, outside every town.

- **Per host:**
  - runtimes, rooms and agents;
  - harnesses with their readiness, skills and MCP servers (the University);
  - memory files (the Library);
  - usage, cost and limits (the Observatory);
  - past conversations found on the host (Apartments);
  - folders, worktrees and the Code view.
- **The Town square, the grid's top-left cell:** the Board, the Post office (Needs you, Outbox) and Reception, which stands in the Town hall. Where Integrations and Vault stand is an open question; the default is the Town square.
- **The Waterfront, a quay and sea strip down the map's whole right edge** (as the harbour stands in today's Town): the Warehouse (pull requests), the Shipyard (merged, not yet released) and the Harbour (releases and running Worlds). Their order is an open question; the default is top to bottom.
- **Not drawn in any town:** saved agent profiles (the University's hiring hall lists them, and hiring picks a town), search, weather, and the bus and bin.

Every place carries its **block**: a host's published id, the Town square or the Waterfront. Focus, dimming and the open place's ring follow the block.

### D2. One map with a town per host

- **The grid.** Town is one continuous map: a street grid of blocks, each at working size. The cells are filled in reading order: the Town square first, then the towns in the order World publishes (this computer first). The Waterfront stands outside the grid, on the right. Until the first row is full, it moves out with that row's right end (1 to 3 hosts on a laptop). After that it never moves.
- **A fixed number of columns for the window's width:** 4 at 1024 CSS px and wider, 3 from 600 to 1023 px, 2 below 600 px. The first row holds only the cells it needs until it is full, and later rows are added below. Spare cells in the last row are parks. Adding a host adds a cell at the end and never moves a town. Only a change of width class, or a change in the Hosts filter, reflows the grid, keeping the order. A host the filter hides leaves the grid, and the towns after it close up.

| Hosts | Laptop (4 columns) | Phone (2 columns) |
| --- | --- | --- |
| 1 | 2 × 1: Town square, atlas | 2 × 1 |
| 3 | 4 × 1: Town square, atlas, buildbox, pi-lab | 2 × 2 |
| 4 | 4 × 2, three parks | 2 × 3, one park |
| 10 | 4 × 3, one park | 2 × 6, one park |

- **This differs from the round-3 prototype.** The prototype picks columns by host count (2 × 2 for 3 hosts, 3 × 2 for 4), so going from 3 to 4 hosts moves a town. The design keeps fixed columns, so that towns never move. One cost: on a 1440 × 900 laptop, 3 hosts open at about 1× (four blocks in a row) instead of the prototype's 1.5×, so plaques need a zoom. Expected opening zooms on that laptop: 1 host about 1.5×, 3 and 10 hosts 1×. The builder measures them.
- **Every town has the same row of places in the same spots.** A place a host can't serve stands greyed, with its reason and what would fix it.
- **Opening:** the whole map, at the largest crisp zoom where it fits, whatever was shown last.
- **Moving between towns is panning.** When zoomed in, edge markers name the nearest towns off screen, with their published needs-you counts. These sit alongside today's edge arrows for agents who need you. `[` and `]` pan to the previous and next town, `1`–`9` to the first nine towns, and `0` to the whole map. All of them are Town actions in Keyboard shortcuts, next to `N` and Shift+N. They replace no existing binding and stay silent while the user types. Search covers every town.
- **Labels by zoom:** town banners (name, state, needs-you count, and offline with its as-of time) are always readable. Building plaques show from 1.5×, room plaques from 2×. Agents can be pressed from 1×.
- **Places open in place inside their block,** with the other blocks dimmed. They stay open until Close, Escape or Back; zooming and panning never close them. A per-host place has `◂ town ▸` in its header, which opens the same place in the previous or next town. A Front desk in every town's lobby, showing and opening Reception for that host, is an open question; the default is yes.
- **Phone:** the same map in two columns, sized to the width. With 10 hosts every banner is on the first screen, and the last row's buildings are one scroll down. Places open as a bottom sheet with `‹ Back`. No swipes, targets of at least 24 px, no text under 11 px.
- **Links carry the host's published id:** `town/<host id>/<place>`. Other views (the Board's Memory hub, Settings, agent windows) open the right town's place.
- **The 3D view** takes the same rules and the same layout function: one island per machine, shared places outside every island, the same order.

### D3. Reading another host: the runtime's API

World reads a host's files through the runtime the host already runs. It installs nothing there and parses everything on its own computer. Every host in World has at least one runtime, because that is how World connects to it.

| Host runs | Route |
| --- | --- |
| herdr-core (`hc` 0.1.23 or later) | the host's own core connection with no `on` when World has one; otherwise the bound relay route of `world-remote-agents` (relay R plus the linked machine whose id equals the host's core id, fenced by R's ID and generation; the link is made by `hc machine add` when the connection is added, as that change specifies). A read never switches between the two within a connection generation. `file.read` reads text by lines, up to 8 MB. `machine.exec` runs a program and its arguments with no shell (or a `line` for the machine's shell), with stdin in and up to 8 MB of output. A missing method or `needs_update` makes the place unavailable with "update hc", with no SSH fallback |
| Herdr TUI only | plain `sh` over SSH (`cat`, `ls`, `find`, `stat`, `git`) until Herdr has a file read (ask A4); `integration.list` for harness hooks |
| A World (later) | that World's published facts |

World's own `file.read` for herdr-core hosts runs over SSH today (`server/src/workspace/files.ts`). It moves to hc's API too.

Per place:
- **University:** readiness from `integration.list`, or from `machine.exec` of the harness's version and status commands. Skills come from listing the skill folders and reading each `SKILL.md`'s name. MCP servers come from reading the harness's own config files and parsing them on World's side (`codex mcp list --json` through `machine.exec`). Only names, sources, transports and states leave the parser (#1654 D5).
- **Library:** list the memory folders and read each file. Edits use hc `file.write` and `file.edit`, which write a whole file atomically, or SSH on Herdr-TUI-only hosts, with today's revision checks. Python is no longer needed. Windows hosts still refuse, as today.
- **Observatory, usage:** list the harness log folders and read the lines added since the last pass, then parse them on World's side. Read positions are kept in memory per connection generation.
- **Observatory, account limits (#1685, #1734):** by default the request runs on the host, so the token never leaves it. One line through `machine.exec` (or `sh` over SSH on Herdr-TUI-only hosts) reads the token from the harness's own file and passes it to `curl` on standard input (`curl -K -`), never on a command line. Only the answer comes back. Only where the host can't run that line does World make the request itself, holding the token in memory for that one request, never storing, logging or publishing it. A login kept in a locked macOS keychain, or in a keyring World doesn't read, is "not read" with that reason. A limits command from the harnesses (ask A7) would replace the line.
- **Apartments:** as today (`find`/`stat`), through `machine.exec` on core hosts.

### D4. Nothing stored on another host, with one exception

World stores nothing on another host except the University's per-launch MCP file (#1654 D7).
- **On a herdr-core host,** it is written beside the agent's terminal with hc's `terminal.put`, so hc removes it with the terminal. This is what `world-remote-agents` already allows ("what hc itself keeps").
- **On a Herdr-TUI-only host,** it is written over SSH, readable only by the user, removed when the agent ends and swept at reconnect.

The Claude status-line tap's lasting cache (`~/.cache/herdr-world/claude-status-line.json`) is not used on other hosts, because limits come from the harness's own login. On World's own computer the tap stays as it is today; this design doesn't change it.

### D5. What World publishes

Every view reads these; none works out a state, count, order or grouping itself.

- **Towns are machines:** `host_grouping.hosts`, with this computer first, then World's host order.
  - **The id stays stable.** A host keeps today's key (`local` or `ssh:<destination>`) as its published id.
  - **Core ids are aliases.** A permanent core id is added as an alias: from `hello` for a directly connected core, or from `machine.list` for a linked machine.
  - **Joining.** Core connections join the host whose alias matches their core id. A Herdr TUI connection joins the host with its SSH destination, or `local`.
  - **No splits.** Adding core ids never splits a host that is one host today.
  - "Group runtimes" decides only the office buildings inside a town.
- **Reach, per host:** the route that answered, and what is missing. It is probed once per connection generation.
- **Place status, per host and place** (`university`, `library`, `observatory`, `apartments` and the office buildings): `state` (`live`, `reading`, `unavailable` or `offline`), `reason`, `as_of`, the plaque's counts, and the allowed actions. The shared places (`board`, `post`, `reception`, `warehouse`, `shipyard`, `harbour`) have the same shape.
- **Counts per host:** each host's needs-you count (for banners and edge markers), and Reception's and the Post office's counts per host.
- **Limits per host,** published under that host. Optionally, an opaque account id from the harness's own answer, never a name.
- **Layout:** one shared function (in `shared/`) turns the published order, the count and the width class into cells. Town and the 3D view both use it.
- **CLI:** `herdr-world ls --json` lists each host's reach and place status.
- **Offline is non-actionable:** an offline host's places keep their last facts with `as_of`, and allow no action.

### D6. Upstream asks

Filing is approved, after a search of each project's existing issues. Nothing waits on them: World uses the fallback until each lands.

| Ask | To | Until then |
| --- | --- | --- |
| A1. `file.list`: entries with kind, size and modified time, with depth, pattern and count limits | hc | `machine.exec` of `ls`/`find`, parsed for Linux and macOS |
| A2. Size and modified time on `file.read`, or `file.stat` | hc | `machine.exec` of `stat` |
| A3. Byte offsets and binary (base64) reads | hc | line offsets; `machine.exec` of `cat` for compressed logs |
| A4. Read-only `file.read` and `file.list` | Herdr | plain `sh` over SSH |
| A5. A permanent machine id | Herdr | the SSH destination as identity |
| A6. Harness readiness next to `integration.list` | Herdr | probes over SSH |
| A7. A non-interactive limits command | Claude Code, Codex | the on-host request line (D3) |

### D7. The Second host check

Every Town place's acceptance names two remote hosts, each with plain `sh` but no Bun, Node, Python or `herdr-world` CLI. One runs only herdr-core; the other runs only Herdr TUI.
- **On each,** the place shows the host's facts, or says what is missing.
- **Hiring onto the herdr-core host** starts the agent with its parent link. The hire card says that without the `herdr-world` CLI there, the agent can report only to its parent (`world-remote-agents` Q13).
- **Hiring onto the Herdr-TUI-only host** starts it with today's Herdr launch and no parent link. The hire card says that without the `herdr-world` CLI there, the agent's asks and results can't reach World (`world-remote-agents` Q13).
- **CI** runs two test hosts of these shapes, as containers like `test:install-linux`.
- **Briefs and reviews** for Town places add "1, 3 and 10 hosts, two remote with nothing extra installed (core-only and TUI-only)".

## Risks / Trade-offs

- **More reads.** Every town reads its own places. Mitigation: plaque counts and states at the slow cadence, full contents only when a place is opened, and reads that are bounded, read-only and cached per connection generation.
- **Parsing `ls` and `stat` output across Linux and macOS** is fragile until asks A1 and A2 land. Mitigation: one parser with fixtures from both systems, and an `unavailable` state instead of wrong numbers.
- **Fixed columns open 3 hosts at about 1×** on a laptop, rather than 1.5×. This is the price of towns that never move (D2).
- **The one-host Town changes.** The Board, Post office and Reception move into the Town square, top left. Mitigation: the Waterfront stays on the right edge, as today.
- **Herdr TUI machine identity** waits on ask A5. Until then, a Herdr TUI connection joins by its SSH destination, so two SSH aliases for one Herdr-TUI-only machine are two towns.

## Migration Plan

1. #1654: the University reads colleges through D3, with no Bun or Node. `world-remote-agents` records the per-launch MCP file as its one exception, written with `terminal.put` on core hosts.
2. #1734: usage logs and account limits through D3 (tasks 1.3 to 1.5), and the tap's lasting cache no longer used on other hosts.
3. The Library through D3.
4. The Second host acceptance, with its two CI test hosts.
5. Publish host ids and aliases, reach, place status and counts (D5). Board and `herdr-world ls` show them first.
6. Town: one map, a town per machine, the Town square and the Waterfront. The 3D view takes the same rules.
7. Replace each fallback as its upstream ask lands.

Nothing to roll back in storage: no data is added or moved.

## Open Questions

Each has a default the specs follow until it is answered.

- **Integrations and Vault:** stand in the Town square (default).
- **A Front desk in every town,** showing and opening Reception for that host: yes (default).
- **Waterfront order:** Warehouse, Shipyard, Harbour, top to bottom (default).
- **Where the account-limit request runs:** on the host, so the token never leaves it. World makes the request only where the host can't, holding the token in memory only (default, as specified).
- **Reception** stands in the Town square with the Board (default).
- **Fixed columns or the prototype's larger opening zoom:** towns never move when a host is added (default). The cost: on a laptop, 3 hosts open at about 1× in one row of four cells, rather than at 1.5× in a 2 × 2 grid, and building plaques need a zoom. The alternative chooses the grid by host count and moves towns when the shape changes.
