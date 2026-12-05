## Context

Hosts used in examples are synthetic: **atlas** (the computer World runs on), **buildbox** (Linux, herdr-core over SSH), **pi-lab** (Linux, Herdr TUI over SSH) and **macbook** (macOS, herdr-core over SSH).

Town draws office buildings per host (per machine, or per runtime under "Group runtimes"). It draws one civic place of each kind for all hosts. What each place reads today (`origin/main` 478a561c1, with #1654 open):

| Place | Reads | Source | Per host or global | Another host today | Needs on that host |
| --- | --- | --- | --- | --- | --- |
| Office buildings | rooms, tabs, agents | runtime API | per host | shown | nothing |
| Reception, Post office, Board | queue, asks, elements | World's store | global | shown, all hosts together | nothing |
| University (#1654) | harness readiness, skills, MCP servers | a JavaScript program on the host | per host | **broken** without Bun or Node | Bun or Node |
| Library | harness memory files | a Python program on the host | per host | works only with Python 3; Windows refused | Python 3 |
| Observatory, spend boards | usage, cost, limits | a usage program on the host; account limits through the harness login (#1685); the Claude status-line tap | per host | a host without Bun or Node is missing | Bun or Node |
| Apartments | past conversations | `find`/`stat` with `sh` over SSH; records in World's store | source per host | shown | nothing |
| Warehouse, Shipyard and Harbour | pull requests, releases | GitHub via the World computer's sign-in; each room's git remote | global | shown | `git` |

## Goals / Non-Goals

**Goals**
- Every host's own facts readable and drawn in its own town, with nothing installed on that host.
- One map that shows every town at once, for 1, 3 and 10 hosts, on desktop and phone.
- One published answer for every view: towns, reach, place status.
- A check that keeps remote hosts working: the Second host acceptance.

**Non-Goals**
- World nodes (a World on each host, #187 and #1647 step 2). This design reads through one when it exists, but doesn't build it.
- Adding up usage, limits or memory across hosts.
- Changing how agents are started on other hosts (#1647).

## Decisions

### D1. The rule: per host or shared

A fact lives in the town of the host where its source of record is. A fact whose source is World itself, or a service that belongs to no host, stands once, at the edge of the map.

- **Per host:** runtimes, rooms and agents; harnesses and their readiness, skills and MCP servers (University); memory files (Library); usage, cost and limits (Observatory); conversations found on the host (Apartments); folders, worktrees and the Code view.
- **The Square, top left:** Board, Post office (Needs you, Outbox), Reception, Integrations and Vault, Town master.
- **The Harbour front, along the map's far-right edge, as in today's Town:** Shipyard and Harbour (releases), Warehouse (pull requests). A repository is one project with folders on several hosts (#1647 §6). Releases are rare and change slowly.
- **Not drawn in any town:** saved agent profiles (the University's hiring hall lists them; hiring picks a town), search, weather, the bus and bin.

### D2. One map with a town per host

- Town is one continuous map: a street grid of town blocks, each at working size. This computer's town comes first, next to the Square. The rest follow in World's host order. Empty cells are parks. The grid uses the fewest empty cells for a 16:10 screen: 2 × 1 for 1 host, 2 × 2 for 3 hosts, 3 × 2 for 4 hosts, 4 × 3 for 10 hosts. The Square stands in the top-left corner and the Harbour front along the far-right edge, outside the grid. Adding a host adds a block and moves no other town or shared place.
- **Every town has the same row of places in the same spots.** A place a host can't serve stands greyed (shuttered), with its reason and what would fix it.
- **Opening:** Town opens on the whole map at the largest crisp zoom where every town fits: on a 1440 × 900 laptop, 2× for 1 host, 1.5× for 3 and 1× for 10. It doesn't depend on where you were last.
- **Moving between towns is panning.** When zoomed in, edge markers name the nearest towns off screen and how many agents there need you. `[` and `]` pan to the previous and next town, `1`–`9` to a town, and `0` to the whole map. Search covers every town.
- **Labels by zoom:** town banners (name, state, agents needing you, offline with its as-of time) are always readable. Building plaques show from 1.5×, room plaques from 2×. Agents can be pressed from 1×.
- **Places open in place inside their town**, with other towns dimmed around them. They stay open until Close, Escape or Back; zooming and panning never close them. A per-host place has `◂ town ▸` in its header to open the same place in the previous or next town. The Front desk in each town's lobby opens Reception filtered to that host, in that town.
- **Phone:** the same map in two columns sized to the width. With 3 hosts every town fits on one screen; with 10, one scroll shows the last. Places open as a bottom sheet with `‹ Back`. No swipes; targets at least 24 px; no text under 11 px.
- **Links carry the host:** `town/<host>/<place>`. Other views (the Board's Memory hub, Settings, agent windows) open the right town's place.
- **The 3D view** takes the same rules: one island per machine, shared places apart from every host, the same order.

### D3. Reading another host: the runtime's API first

World reads a host's files through what the host already runs. It installs nothing there and parses everything on its own computer. Every host in World has at least one runtime, because that is how World connects to it.

| Order | Route | What it gives |
| --- | --- | --- |
| 1 | A World on that host (later) | its published facts |
| 2 | herdr-core (`hc` 0.1.23) | `file.read`: text by lines, up to 8 MB, on any machine (`on`). `machine.exec`: a program and its arguments with no shell (or a `line` for the machine's shell), stdin in, up to 8 MB of output. `machine.list`: a permanent machine id |
| 3 | Herdr TUI | `integration.list` (harness hooks); no file read |
| 4 | SSH with plain `sh` | `cat`, `ls`, `find`, `stat`, `git`: the fallback for Herdr-TUI-only hosts until Herdr has a file read |

World's own `file.read` for herdr-core hosts runs over SSH today (`server/src/workspace/files.ts`); it moves to hc's API too.

Per place:
- **University:** readiness from `integration.list` or `machine.exec` of the harness's version and status commands; skills by listing skill folders and reading each `SKILL.md`'s name; MCP servers by reading the harness's own config files with `file.read` and parsing them on World's side (`codex mcp list --json` through `machine.exec`). Only names, sources, transports and states leave the parser (#1654 D5).
- **Library:** list memory folders, `file.read` each file. Edits use hc `file.write`/`file.edit` (whole-file, atomic) or SSH on TUI hosts, with today's revision checks. Python is no longer needed.
- **Observatory, usage:** list the harness log folders, read new lines since the last pass (positions kept in memory per connection generation), and parse on World's side.
- **Observatory, account limits (#1685):** the sign-in token must not leave its host, so the request runs there as one `machine.exec` line (or SSH `sh`). It reads the token from the harness's own file, calls the harness's usage endpoint with `curl`, and prints only the answer. World parses it and keeps only the numbers. A host without `curl` says "limits not read on this host". A limits command from the harnesses (ask A7) replaces the line when one exists.
- **Apartments:** as today (`find`/`stat`), through `machine.exec` on core hosts.

Bun, Node and Python found on a host may still be used to go faster, never required. Windows core hosts become readable through `file.read`.

### D4. Nothing stored on another host, with one exception

World stores nothing on another host except the University's per-launch MCP file (#1654 D7). It belongs to one launch, is readable only by the user, and is removed when the agent ends and swept at reconnect. #1647 records it as the one exception to "no new persisted data on the remote computer". Limits come from the harness's own login (#1685), so the Claude status-line tap's lasting cache (`~/.cache/herdr-world/claude-status-line.json`) isn't used on other hosts. The tap stays available on World's own computer.

### D5. What World publishes

Every view reads these; none works out a state, count, order or grouping itself.

- **Towns are machines:** `host_grouping.hosts`, in World's host order, with this computer marked and a `machine_id` when known (hc's permanent id; Herdr's once it has one), so two connections to one machine are one town. "Group runtimes" decides only office buildings inside a town.
- **Reach, per host:** the route that answered (`world`, `hc`, `herdr`, `ssh`) and what is missing, probed once per connection generation.
- **Place status, per host and place** (`university`, `library`, `observatory`, `apartments`, and the office buildings): `state` (`live`, `reading`, `unavailable`, `offline`), `reason`, `as_of`, the plaque's counts, and the allowed actions. Shared places (`board`, `post`, `reception`, `integrations`, `shipyard`, `warehouse`) have the same shape under `shared`. Reception and the Post office also carry counts per host, for each town's Front desk.
- **Limits per host,** published under that host. Optionally, each harness login carries an opaque account id from the harness's own answer (never a name), so a town may note "same account as macbook". Nothing is added up.
- **Layout:** one shared function (in `shared/`) turns World's host order and count into grid cells, so Town and the 3D view place towns the same way.
- **CLI:** `herdr-world ls --json` lists each host's reach and place status.
- **Offline is non-actionable:** an offline host's places keep their last facts with `as_of`, and their actions are empty.

### D6. Upstream asks

The owner approved filing these, after checking each project's existing issues. Nothing waits on them; World uses the fallback until each lands.

| Ask | To | Until then |
| --- | --- | --- |
| A1. `file.list` (entries with kind, size, modified time; depth, pattern and count limits) | hc | `machine.exec` of `ls`/`find`, parsed for Linux and macOS |
| A2. Size and modified time on `file.read`, or `file.stat` | hc | `machine.exec` of `stat` |
| A3. Byte offsets and binary (base64) reads | hc | line offsets; `machine.exec` of `cat` for compressed logs |
| A4. Read-only `file.read` and `file.list` | Herdr | SSH with plain `sh` |
| A5. A permanent machine id | Herdr | the SSH destination as identity |
| A6. Harness readiness next to `integration.list` | Herdr | probes over SSH |
| A7. A non-interactive limits command | Claude Code, Codex | the `curl` line (D3) |

### D7. The Second host check

Every Town place's acceptance names a second, remote host that has a runtime and plain `sh` but no Bun, Node or Python. On that host the place shows the host's facts, or says what is missing. Actions on that host either work or are refused with the reason. A test host of that shape runs in CI: a container, like `test:install-linux`. Briefs and reviews for Town places add "1, 3 and 10 hosts, one remote with nothing extra installed".

## Risks / Trade-offs

- **More reads.** Every town reads its own places. Mitigation: plaque counts and states at the slow cadence; full contents only when a place is opened; bounded, read-only, cached per connection generation.
- **Parsing `ls`/`stat` output across Linux and macOS** is fragile until A1 and A2. Mitigation: one parser with both systems' fixtures, and a "can't read here" state instead of wrong numbers.
- **Running `curl` with a token on the host.** The token never leaves the host and isn't put on a command line visible to other users (it is read inside the line, not passed as an argument from World). A host without `curl` shows no limits rather than wrong ones.
- **The one-host Town changes.** The Board, Post office and Reception move to the top-left corner. Mitigation: the Harbour front stays on the far-right edge as today, so the rest of the arrangement is familiar.
- **Machine identity for Herdr TUI** waits on A5. Until then, two SSH aliases for one TUI machine are two towns.

## Migration Plan

1. #1654: the University reads colleges through D3, with no Bun or Node.
2. The Library, the usage reader and the account limits read through D3. The Claude tap's lasting cache is no longer used on other hosts.
3. The Second host acceptance and the bare CI host.
4. Publish reach, place status and machine ids (D5); Board and `herdr-world ls` show them first.
5. Town: one map, a town per machine, shared places at the edges. The 3D view takes the same rules.
6. Replace fallbacks as the upstream asks land.

Nothing to roll back in storage: no data is added or moved.

## Open Questions

- Reception stands with the Board in the Square unless the owner says otherwise.
- The account-limit `curl` line is the default until ask A7; an alternative is to leave limits unread on hosts without Bun or Node.
