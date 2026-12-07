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
- No Python on any host, World's own included. The Library's worker and the other Python uses go (D3a).
- High priority for the release: the per-host read layer first, then each building's section ships on its own (tasks).
- A check that keeps remote hosts working: the Second host acceptance.

**Non-Goals**
- Any change to Town's layout: no town or map per host, and no place added, moved or reshaped.
- Changing the shared places (Board, Reception, Post office, Integrations, Vault, Warehouse, Shipyard, Harbour).
- World nodes (a World on each host: #187, and step 2 of `world-remote-agents`). The one ruled route that needs them, limits read by the host's own World, stays in the `world-usage` delta until step 2 lands, and nothing else waits for it.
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
| Library: memory files | one building, a host dropdown in its band | a section per host |
| University: harnesses, skills, MCP servers (#1654) | one building, this computer only | a section per host |
| Observatory: usage, cost, limits | one building, hosts mixed inside its cards | a section per host |
| Apartments: past conversations | one building, hosts together | a section per host |

**One word, "hosts", in every building.** A section is labelled with its host's name ("buildbox"); the strip's list button reads "Hosts (10)". The requested word was "blocks", with campuses and missions, but the Apartments' blocks are already one per harness (`town-apartments-blocks`), so a generic word keeps every level distinct.

**What a section holds.** The building's existing inside, for its host only:

| Building | Host section holds | Defined by |
| --- | --- | --- |
| University | a college per harness, with its floors | `agent-university` |
| Library | that host's shelves and books | `town-library-inside` |
| Observatory | a gauge and boards per harness | `town-observatory-inside` |
| Apartments | a block per harness, a floor per day | `town-apartments-blocks` |

**Counts.** World publishes each section's tab count and needs-you count: the University counts ready harnesses, and installed harnesses that need sign-in need you; the Library counts memory files and has no needs-you count; the Observatory counts harnesses with limits read, and a limit reached or running out early needs you, and its live section's reason names each harness whose limits were not read and why ("Codex limits not read: …"; every harness when none was read), while a host whose limits were never read is live with no count and no reason until its section opens; the Apartments count past conversations and have no needs-you count.

A section's id is `<place>/<host id>` (for example `library/ssh:buildbox`), with the host id World publishes today (`local` or `ssh:<destination>`). A section shows only its host's facts and offers only its host's actions.

### D2. How a building shows its sections

- **Outside: nothing changes.** Town's layout, every building's art, plaque and sign, and every other place stay exactly as today. Only the insides of the four per-host buildings change.
- **Inside: the section strip.** It sits in the building's top band, where the Library's host dropdown is today, and is the same in every per-host building. Each tab shows the host's colour swatch and name, a "this computer" tag on World's own host, its published count and needs-you badge. An offline or unavailable section's tab is grey with its tag. Tabs follow World's published host order.
- **1, 3 and 10 hosts.**
  - 1 host: no strip; the band reads "Library · atlas", as today.
  - 3 hosts: three tabs in one row, on a laptop and a phone.
  - 10 hosts: on a laptop the first six tabs and a "Hosts (10) ▾" button, which lists every section with its status and counts. On a phone, past three tabs, the same button. No swipes and no sideways scrolling.
- **Which section opens first:**
  1. the host the opener named (a link, an agent's or room's menu, a search result);
  2. otherwise the section last used in that building in this browser (presentation kept per browser, like the camera);
  3. otherwise this computer's section.

  A named host World no longer publishes (for example after a profile's destination changed) counts as none named.
- **Moving between sections:** a tab press, or `[` and `]` while a building is open. These keys are Town actions in Keyboard shortcuts, replace no binding and stay silent while the user types. Switching sections keeps the building open.
- **Status.** A section is `live` (facts and actions), `reading` ("Still reading", never zero, no actions), `unavailable` (greyed, with the reason and what would fix it) or `offline` (greyed, "offline · as of 14:05", its last facts marked "as of", every action off with its reason).
- **Search.** Each section keeps its names ready at the slow cadence (file, skill, harness and conversation names), bounded per host. Town's search (World's one search) covers those names, each result naming its building and host ("CLAUDE.md · Library · buildbox"); choosing one opens the building on that section. A building's own search covers the names in every section, grouped by host, and lines inside files only in the open section, with a "This host only" toggle. Offline results are marked "as of"; a reading or unavailable section is listed as not searched, with why.
- **Hosts filter.** A hidden host has no tab and isn't searched. If the open section's host is hidden, the building shows the first shown section; if every host is hidden, it says so and offers the filter.
- **Hiring** from a University section defaults the destination host to that section's host.
- **Phone.** The building opens as today's bottom sheet with `‹ Back`, the strip in its band. Targets of at least 24 px, no text under 11 px.
- **Links** carry the host, percent-encoded: `town/<place>?host=<host id>`. Other views (the Board's Memory hub, Settings, agent windows) open the right section.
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
- **Library:** list the memory folders and read each file, with the protections of D3a. Windows herdr-core hosts read known project instruction files through native `file.read`. Native folder listings, home discovery and metadata are shown only when hc provides them; World never substitutes Unix tools or Windows shell scripts. Edits are read-only until the safe file primitives of A8 are available.
- **Observatory, usage:** list the harness log folders and read the lines added since the last pass, then parse them on World's side. Read positions are kept in memory per connection generation.
- **Observatory, account limits (#1685, #1734):** where a World also runs on that host and this World can reach it, that host's World reads its own limits locally and shares only the numbers. Otherwise, as `usage-remote-runtime-read` (#1743) specifies, the host makes the request with its own `curl`, the token never leaving the host and never appearing in a program's arguments. Only where the host has no `curl` does World make the request itself, holding the token in memory only. A login kept in a locked macOS keychain, or in a keyring World doesn't read, is "not read" with that reason. A limits command from the harnesses (ask A7) would replace the request.
- **Apartments:** as today (`find`/`stat`), through `machine.exec` on core hosts.

### D3a. No Python, and the Library's file protections

No host runs Python, World's own included. Today three places do:
- the Library's worker (`server/src/memory/host.ts` runs `worker.py` with `python3` on every host, local too);
- file moves over SSH (`server/src/workspace/remote-files.ts` runs `python3` for an exclusive rename);
- remote tab titles for Hermes and Antigravity (`server/src/connections/agent-tab-title.ts`).

The Library's protections hold on every route without the worker:

| Protection | World's own computer | herdr-core host | Herdr-TUI-only host |
| --- | --- | --- | --- |
| Contained links only; regular file, one link | Bun `lstat`, `realpath` and no-follow opens of the resolved target | argv `stat` (no `-L`) on the file and folders before/after a read; `realpath` must remain within the project | the same individual commands over plain `sh` |
| Unchanged while reading | signature (device, inode, size, times, mode) before and after | `stat` before and after `file.read`; any difference refuses | the same, in separate single-command requests around the read |
| Size, UTF-8, no NUL, Markdown only | checked on World's side | checked on World's side | checked on World's side |
| Revision on save | hash of signature and content, rechecked just before writing | recheck with `stat` and `file.read` just before writing | the same over `sh` |
| Atomic save, never through a link | temporary file opened exclusively in the same folder, then rename | exclusive private `mkdir` in the same folder, `file.write` inside it, then argv `mv` | a private directory made by exclusive `mkdir`, stdin to `dd`, then `mv` (each a single command) |

Links within the project are followed for reads and edits: `CLAUDE.md` linked to `AGENTS.md` saves the resolved `AGENTS.md` and keeps the link. Deleting a link removes the link itself. Links outside the project and hard-linked files refuse. Folder discovery belongs to each memory adapter. Chat uses the same generation-bound host port for transcript metadata, contents, discovery and process evidence; it never sends a remote script.

The remote checks and the action are separate requests, which leaves a small check-then-act gap (Risks). Ask A8 asks herdr-core to close it.

File moves over SSH keep a move that never replaces an existing target, without Python: for a file, `ln` then `rm` (`ln` fails if the target exists); for a folder, the method each platform supports, chosen in task 1.6. Hermes and Antigravity tab titles on other hosts are read through the runtime as files, and Hermes' database title is unavailable there until it can be read without Python.

### D4. Nothing stored on another host, with one exception

World stores nothing on another host except the University's per-launch MCP file (#1654 D7).
- **On a herdr-core host,** it is written beside the agent's terminal with hc's `terminal.put`, so hc removes it with the terminal. This is what `world-remote-agents` already allows ("what hc itself keeps").
- **On a Herdr-TUI-only host,** it is written over SSH, readable only by the user, removed when the agent ends and swept at reconnect.

The Claude status-line tap's lasting cache (`~/.cache/herdr-world/claude-status-line.json`) is not used on other hosts, because limits come from the harness's own login. On World's own computer the tap stays as it is today; this design doesn't change it.

### D5. What World publishes

Every view reads these; none works out a section's label, status, count, order or colour itself.

- **Hosts are machines:** `host_grouping.hosts`, in today's order (the startup default first).
  - **The id stays stable.** A host keeps today's key (`local` or `ssh:<destination>`) as its published id.
  - **Core ids are aliases.** A permanent core id is added as an alias: from `hello` for a directly connected core, or from `machine.list` for a linked machine.
  - **Joining.** Core connections join the host whose alias matches their core id. A Herdr TUI connection joins the host with its SSH destination, or `local`.
  - **No splits.** Adding core ids never splits a host that is one host today.
  - "Group runtimes" decides only the office buildings.
- **Reach, per host:** the route that answered, and what is missing. It is probed once per connection generation.
- **One colour per host:** the colour of its first runtime connection in that order, so a machine reached by Herdr TUI and herdr-core has one colour.
- **Sections, per building and host** (`university`, `library`, `observatory`, `apartments`): the section id, host id, label (the host's name), the host's colour, `state` (`live`, `reading`, `unavailable` or `offline`), `reason`, what would fix it, `as_of`, the tab count, the needs-you count and the allowed actions.
- **Limits per host,** published under that host's Observatory section. Optionally, an opaque account id from the harness's own answer, never a name.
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
| A8. A `file.read` that won't follow links and returns a revision; a `file.write` that checks an expected revision and writes through a temporary file; Windows file metadata, directory listing, link resolution and atomic rename | herdr-core | the checks and temporary-file rename of D3a on Linux/macOS; native text reads and a read-only Library on Windows |

### D7. The Second host check

Every per-host building's acceptance names two remote hosts, each with plain `sh` but no Bun, Node, Python or `herdr-world` CLI. One runs only herdr-core; the other runs only Herdr TUI.
- **On each,** the host's section shows its facts, or says what is missing.
- **Hiring onto the herdr-core host** starts the agent with its parent link. The hire card says that without the `herdr-world` CLI there, the agent can report only to its parent (`world-remote-agents` Q13).
- **Hiring onto the Herdr-TUI-only host** starts it with today's Herdr launch and no parent link. The hire card says that without the `herdr-world` CLI there, the agent's asks and results can't reach World (`world-remote-agents` Q13).
- **CI** runs two test hosts of these shapes, as containers like `test:install-linux`.
- **Briefs and reviews** for per-host buildings add "1, 3 and 10 hosts, two remote with nothing extra installed (core-only and TUI-only)".

## Risks / Trade-offs

- **Windows Library is read-only.** Today hc has native text reads but no native metadata, listing, canonical-link or atomic-rename API. Known project instruction files can be read; unknown folders and metadata say why they cannot be read. Writes, moves and deletes refuse with "Editing on this Windows host needs herdr-core's safe file operations (requested upstream)". Native reads retain hc's own link behaviour; World cannot claim the Unix link checks there. No PowerShell, cmd scripts or installed Unix tools are used for this path. Windows editing is not a release requirement.
- **Chat prefix checks use individual commands.** Without a native prefix-hash operation, a TUI-only host sends the old prefix for World to compare before sending the tail. Rewrites outside the overlap are still detected; the trade-off is extra transferred bytes. Core text reads use native line pages.

- **More reads.** Every section reads its own host. Mitigation: tab counts and states at the slow cadence, full contents only for the open section, and reads that are bounded, read-only and cached per connection generation.
- **Parsing `ls` and `stat` output across Linux and macOS** is fragile until asks A1 and A2 land. Mitigation: one parser with fixtures from both systems, and an `unavailable` state instead of wrong numbers.
- **One building hides other hosts' facts behind tabs.** Mitigation: the counts and needs-you badges on every tab, and Town's search across every section.
- **Check-then-act gap on other hosts.** A remote check and the read or write it guards are separate requests, so a process on that host could swap a file for a link between them. World is local-first and single-user, the host is the user's own, and reads are checked again afterwards. Mitigation: the window is one request long, saves never write through a link (temporary file and rename), and ask A8 closes it.
- **Herdr TUI machine identity** waits on ask A5. Until then, a Herdr TUI connection joins by its SSH destination, so two SSH aliases for one Herdr-TUI-only machine are two sections.

## Migration Plan

High priority for the release. The order follows tasks.md:

1. The per-host read layer: host ids and aliases, reach, the capability gate, the listing parser, `file.read` through hc, and no Python anywhere (D3a). The two CI test hosts come with it.
2. Publication of sections, the shared section strip, first section, Hosts filter, links and search.
3. Each building's section, each shipping on its own: the Library, the Observatory, the Apartments, the University (#1654).
4. Later: limits through the host's own World (after `world-remote-agents` step 2), the World view's strip, and replacing each fallback as its upstream ask lands.

Usage and account limits through the runtime are done (#1743, `usage-remote-runtime-read`).

Nothing to roll back in storage: no data is added or moved. The last-used section is per-browser presentation; if it needs storing, it joins the existing browser storage keys in `server/src/storage/catalog.ts`.

## Reconciling with active changes

| Active change | What it says today | With this change |
| --- | --- | --- |
| `town-library-inside` | the hall's header has a host picker | the section strip replaces the picker; task 3.1 updates that delta, or modifies the requirement once it archives |
| `town-observatory-inside` | the budget card lists each host's reading; the sign shows 5 h and week per harness | a section's card shows its host only; the sign stays as it is; task 3.2 |
| `town-apartments-blocks` | a block per harness, a floor per day | unchanged, inside each host's section; task 3.3 |
| `agent-university` | the hire card's destination defaults to the town's current host | hiring from a section defaults to that section's host; task 3.4 |
| `world-view` | per-host places use a host picker | the same strip, required here ("The World view shows the same sections"); task 4.2 |

## Settled questions

- **Town's layout is unchanged:** only the insides of the University, Library, Observatory and Apartments change, with the per-host read layer behind them. No flags, plaque lines or sign changes outside.
- **One word, "hosts",** in every building, each section labelled with its host's name. Requested: blocks, campuses and missions; changed because the Apartments' blocks are per harness.
- **No Python on any host,** World's own included; the Library's protections as D3a, with the check-then-act gap under Risks and ask A8 to herdr-core.
- **Hosts in buildings are high priority** for the release; tasks put the read layer first and let each building ship alone.
- **Account limits:** where a World also runs on that host, that World reads its host's limits locally and shares only the numbers. Otherwise the request runs on the host, so the token never leaves it, as `usage-remote-runtime-read` specifies.
- **Town's layout stays as it is.** The report and config side (the Board, the expense boards, the Post office) stays across the road from the work area, and the Board stays exactly where it is, above the Town hall.

## Open Questions

Each has a default the specs follow until it is answered.

1. **Which section opens first.** Default: the host the opener named, then the last used in that building in this browser, then this computer's.
2. **A building's own search.** Default: names in every section, grouped by host, lines inside files only in the open section, with a "This host only" toggle.
3. **Many hosts.** Default: a list button after six tabs on a laptop, or three on a phone; no sideways scrolling.

## Future note (out of scope, not a task)

If the Town hall is later expanded, the Board would move to the left of the Post office as a fuller Town summary board.
