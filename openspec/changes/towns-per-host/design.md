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
- Every host's own facts readable in Town, with nothing installed on that host.
- One Town, as today: an office per host, one building of each kind, and each per-host building split into a section per host. Each building's UI changes only slightly.
- One published answer for every view: sections, their status and counts, and each host's reach.
- A check that keeps remote hosts working: the Second host acceptance.

**Non-Goals**
- A town or map per host. Round 3's one-map grid of towns is replaced by this design.
- Changing the shared places (Board, Reception, Post office, Integrations, Vault, Warehouse, Shipyard, Harbour).
- World nodes (a World on each host: #187, and step 2 of `world-remote-agents`).
- Adding up usage, limits or memory across hosts.
- Changing how agents are started on other hosts (`world-remote-agents`, #1647).

## Decisions

### D1. The rule: a section per host, or shared

A fact whose source of record is on one host is shown in that host's **section** of its building. A fact whose source is World itself, or a service that belongs to no host, stays in its shared place, as today.

| Place | Today | This design |
| --- | --- | --- |
| Offices (rooms, desks, agents) | a building per host | unchanged |
| Board, Reception, Post office, Integrations, Vault | shared | unchanged |
| Warehouse, Shipyard, Harbour | shared | unchanged |
| Library: memory files | one building, a host dropdown in its band | a **block** per host |
| University: harnesses, skills, MCP servers (#1654) | one building, this computer only | a **campus** per host |
| Observatory: usage, cost, limits | one building, hosts mixed inside its cards | a **mission** per host |
| Apartments: past conversations | one building, hosts together | a **block** per host |

A section's id is `<place>/<host id>` (for example `library/ssh:buildbox`), with the host id World publishes today (`local` or `ssh:<destination>`). A section shows only its host's facts and offers only its host's actions.

### D2. How a building shows its sections

- **Outside.** The building's art stays. A row of small flags stands in front of it, one per host in the host's colour as World publishes it for the Board, in published order. An offline host's flag hangs grey. After six flags comes a "+N" flag. The plaque adds a short line: "Library · 3 blocks", plus a needs-you mark when a section needs the user. With one host: no flags and no extra line, exactly as today.
- **Inside: the section strip.** It sits in the building's top band, where the Library's host dropdown is today, and is the same in every per-host building. Each tab shows the host's colour swatch and name, a "this computer" tag on World's own host, its published count and needs-you badge. An offline or unavailable section's tab is grey with its tag. Tabs follow World's published host order.
- **1, 3 and 10 hosts.**
  - 1 host: no strip; the band reads "Library · atlas", as today.
  - 3 hosts: three tabs in one row, on a laptop and a phone.
  - 10 hosts: on a laptop the first six tabs and a "Blocks (10) ▾" button, which lists every section with its status and counts. On a phone, past three tabs, the same button. No swipes and no sideways scrolling.
- **Which section opens first:**
  1. the host the opener named (a link, an agent's or room's menu, a search result);
  2. otherwise the section last used in that building in this browser (presentation kept per browser, like the camera);
  3. otherwise this computer's section.
- **Moving between sections:** a tab press, or `[` and `]` while a building is open. These keys are Town actions in Keyboard shortcuts, replace no binding and stay silent while the user types. Switching sections keeps the building open.
- **Status.** A section is `live` (facts and actions), `reading` ("Still reading", never zero, no actions), `unavailable` (greyed, with the reason and what would fix it) or `offline` (greyed, "offline · as of 14:05", its last facts marked "as of", every action off with its reason).
- **Dimming.** While a section is open, the building and that host's office stay lit and the rest of Town dims, as Town dims around an open place today.
- **Search.** Town's search (World's one search) finds items in every section, each result naming its section ("CLAUDE.md · Library · buildbox block"); choosing one opens the building on that section. A building's own search covers every section, grouped by section, with a "This block only" toggle.
- **Phone.** The building opens as today's bottom sheet with `‹ Back`, the strip in its band. Targets of at least 24 px, no text under 11 px.
- **Links** carry the host: `town/<place>?host=<host id>`. Other views (the Board's Memory hub, Settings, agent windows) open the right section.
- **The World view (3D).** Islands per host stay, each with its host's offices. The four per-host buildings stand once on the home island, as the World view's design places them, and open with the same section strip, which replaces its host picker. Opening one from another island's context opens that island's host's section.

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
- **Observatory, account limits (#1685, #1734):** where a World also runs on that host and this World can reach it, that host's World reads its own limits locally and shares only the numbers. Otherwise, as `usage-remote-runtime-read` (#1743) specifies, the host makes the request with its own `curl`, the token never leaving the host and never appearing in a program's arguments. Only where the host has no `curl` does World make the request itself, holding the token in memory only. A login kept in a locked macOS keychain, or in a keyring World doesn't read, is "not read" with that reason. A limits command from the harnesses (ask A7) would replace the request.
- **Apartments:** as today (`find`/`stat`), through `machine.exec` on core hosts.

### D4. Nothing stored on another host, with one exception

World stores nothing on another host except the University's per-launch MCP file (#1654 D7).
- **On a herdr-core host,** it is written beside the agent's terminal with hc's `terminal.put`, so hc removes it with the terminal. This is what `world-remote-agents` already allows ("what hc itself keeps").
- **On a Herdr-TUI-only host,** it is written over SSH, readable only by the user, removed when the agent ends and swept at reconnect.

The Claude status-line tap's lasting cache (`~/.cache/herdr-world/claude-status-line.json`) is not used on other hosts, because limits come from the harness's own login. On World's own computer the tap stays as it is today; this design doesn't change it.

### D5. What World publishes

Every view reads these; none works out a section's label, status, count, order or colour itself.

- **Hosts are machines:** `host_grouping.hosts`, with this computer first, then World's host order.
  - **The id stays stable.** A host keeps today's key (`local` or `ssh:<destination>`) as its published id.
  - **Core ids are aliases.** A permanent core id is added as an alias: from `hello` for a directly connected core, or from `machine.list` for a linked machine.
  - **Joining.** Core connections join the host whose alias matches their core id. A Herdr TUI connection joins the host with its SSH destination, or `local`.
  - **No splits.** Adding core ids never splits a host that is one host today.
  - "Group runtimes" decides only the office buildings.
- **Reach, per host:** the route that answered, and what is missing. It is probed once per connection generation.
- **Sections, per building and host** (`university`, `library`, `observatory`, `apartments`): the section id, host id, label (host name and the building's word), the host's colour, `state` (`live`, `reading`, `unavailable` or `offline`), `reason`, what would fix it, `as_of`, the plaque count, the needs-you count and the allowed actions.
- **Limits per host,** published under that host's mission. Optionally, an opaque account id from the harness's own answer, never a name.
- **CLI:** `herdr-world ls --json` lists each host's reach and every section's status.
- **Offline is non-actionable:** an offline host's sections keep their last facts with `as_of`, and allow no action.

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

Every per-host building's acceptance names two remote hosts, each with plain `sh` but no Bun, Node, Python or `herdr-world` CLI. One runs only herdr-core; the other runs only Herdr TUI.
- **On each,** the host's section shows its facts, or says what is missing.
- **Hiring onto the herdr-core host** starts the agent with its parent link. The hire card says that without the `herdr-world` CLI there, the agent can report only to its parent (`world-remote-agents` Q13).
- **Hiring onto the Herdr-TUI-only host** starts it with today's Herdr launch and no parent link. The hire card says that without the `herdr-world` CLI there, the agent's asks and results can't reach World (`world-remote-agents` Q13).
- **CI** runs two test hosts of these shapes, as containers like `test:install-linux`.
- **Briefs and reviews** for per-host buildings add "1, 3 and 10 hosts, two remote with nothing extra installed (core-only and TUI-only)".

## Risks / Trade-offs

- **More reads.** Every section reads its own host. Mitigation: plaque counts and states at the slow cadence, full contents only for the open section, and reads that are bounded, read-only and cached per connection generation.
- **Parsing `ls` and `stat` output across Linux and macOS** is fragile until asks A1 and A2 land. Mitigation: one parser with fixtures from both systems, and an `unavailable` state instead of wrong numbers.
- **One building hides other hosts' facts behind tabs.** Mitigation: the flags outside, the counts and needs-you badges on every tab, and Town's search across every section.
- **Two buildings call their sections "blocks"** (Library and Apartments). Mitigation: the building's name is always beside the word (open question 1).
- **Herdr TUI machine identity** waits on ask A5. Until then, a Herdr TUI connection joins by its SSH destination, so two SSH aliases for one Herdr-TUI-only machine are two sections.

## Migration Plan

1. #1654: the University reads colleges through D3, with no Bun or Node. `world-remote-agents` records the per-launch MCP file as its one exception, written with `terminal.put` on core hosts.
2. #1734: usage logs and account limits through the runtime, and the status-line cache only on World's own computer: done in #1743 (`usage-remote-runtime-read`). Limits through the host's own World follow once one World can reach another.
3. The Library through D3.
4. The Second host acceptance, with its two CI test hosts.
5. Publish host ids and aliases, reach and sections (D5). Board and `herdr-world ls` show them first.
6. Town: the section strip in each per-host building (the Library's dropdown becomes the strip), the flags and plaque line, search across sections. The World view replaces its host picker with the same strip.
7. Replace each fallback as its upstream ask lands.

Nothing to roll back in storage: no data is added or moved. The last-used section is per-browser presentation; if it needs storing, it joins the existing browser storage keys in `server/src/storage/catalog.ts`.

## Settled questions

- **Account limits:** where a World also runs on that host, that World reads its host's limits locally and shares only the numbers. Otherwise the request runs on the host, so the token never leaves it. World makes the request itself, holding the token in memory only, only where the host can't.
- **The shared places** stay as they are today (round 4). Round 3's placement answers (the Town square, the Waterfront's order, Integrations and Vault) no longer apply, because there is no grid of towns.

## Open Questions

Each has a default the specs follow until it is answered.

1. **Section words.** Library and Apartments both use "blocks". Default: keep the owner's words; the building's name is always beside them. Option: Apartments "floors".
2. **Which section opens first.** Default: the host the opener named, then the last used in that building in this browser, then this computer's.
3. **A building's own search.** Default: every section, grouped by section, with a "This block only" toggle.
4. **Many hosts.** Default: a list button after six tabs on a laptop, or three on a phone; no sideways scrolling.
5. **A Front desk per office** (yes in round 3). Default: dropped, since Reception stays shared.
6. **Outside the building.** Default: a flag per host in the host's colour, grey when offline, "+N" after six.
