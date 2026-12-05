## 1. Remote hosts stop breaking (readers)

- [ ] 1.1 University colleges read through herdr-core's `file.read`/`machine.exec`, else plain `sh` over SSH; no Bun or Node on the host (#1654).
- [ ] 1.2 Library reads, searches and saves through the same routes; drop the Python worker requirement; keep revision checks and limits.
- [ ] 1.3 Usage logs listed and read through the same routes, from the last read position per connection generation; parsed on World's computer.
- [ ] 1.4 Account limits (#1685) as one on-host request line with `curl` (token stays on the host, numbers only back); "not read on this host" with the reason when it can't run.
- [ ] 1.5 Stop using the Claude status-line tap's lasting cache on other hosts; keep the tap on World's own computer.
- [ ] 1.6 World's `file.read` for herdr-core hosts through hc's `file.read` rather than SSH.
- [ ] 1.7 One listing parser for `ls`/`find`/`stat` output on Linux and macOS, with fixtures for both.

## 2. The Second host check

- [ ] 2.1 A CI test host with a runtime and plain `sh` but no Bun, Node or Python (a container, like `test:install-linux`).
- [ ] 2.2 The Second host acceptance in every Town place's tests: University, Library, Observatory, Apartments, office buildings.
- [ ] 2.3 Add "1, 3 and 10 hosts, one remote with nothing extra installed" to the Town brief and review checklists (`docs/agent-development.md`).

## 3. Publication

- [ ] 3.1 Machine ids from hc's `machine.list`; one host per machine in `host_grouping.hosts`, this computer marked.
- [ ] 3.2 Per-host reach, probed once per connection generation.
- [ ] 3.3 Place status per host and place, and for the shared places; Reception and Post office counts per host; offline keeps last facts with `as_of` and no actions.
- [ ] 3.4 Limits per host; optional opaque account id.
- [ ] 3.5 One shared layout function (`shared/`) for map positions, used by Town and the 3D view.
- [ ] 3.6 `herdr-world ls --json` lists reach and place status.
- [ ] 3.7 Storage catalog: confirm no persisted data is added (read positions and status stay in memory).

## 4. Town

- [ ] 4.1 One map: a grid of town blocks per machine, parks for empty cells, the Square top left, the Harbour front along the far-right edge as today.
- [ ] 4.2 Every town's row of per-host places; greyed places with their reason; offline towns greyed in place.
- [ ] 4.3 Opens on the whole map at the largest crisp zoom; edge markers; `[` `]`, `1`–`9`, `0`; search across towns.
- [ ] 4.4 Places open in place with other towns dimmed; the previous and next town in each per-host place's header; links carry the host.
- [ ] 4.5 Front desk in each town's lobby.
- [ ] 4.6 Phone: the same map in two columns.
- [ ] 4.7 When `world-runtime-grouping` and the other active Town deltas have archived, modify the Town scene requirement ("each presented host is one building along a road") to one town per host.
- [ ] 4.8 Capability notes: Code lists for the new layout, readers and publication.

## 5. Elsewhere

- [ ] 5.1 The 3D view (#1638): islands per machine, shared places apart from every host, the same order.
- [ ] 5.2 #1647: record the per-launch MCP file as the one exception to "store nothing on the remote computer".
- [ ] 5.3 File upstream asks A1–A7 (design D6) after checking each project's existing issues; replace each fallback when its ask lands.
