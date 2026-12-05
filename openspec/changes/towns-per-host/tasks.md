## 1. Remote hosts stop breaking (readers), in this order

- [ ] 1.1 #1654: University colleges read through D3 (herdr-core's `file.read`/`machine.exec`; plain `sh` over SSH only on Herdr-TUI-only hosts), with no Bun or Node on the host. Write the per-launch MCP file with `terminal.put` on core hosts, and record it in `world-remote-agents` as the one exception to "store nothing on the remote computer".
- [ ] 1.2 #1734: usage logs listed and read through D3, from the last read position per connection generation, and parsed on World's computer.
- [ ] 1.3 #1734: account limits read by that host's World where one runs there (numbers only); otherwise the on-host request, with the token on `curl`'s standard input. World makes the request only where the host can't, with the token in memory only. "Not read" reasons for a locked keychain, an unread keyring, and no way to make the request.
- [ ] 1.4 #1734: stop using the Claude status-line tap's lasting cache on other hosts. The tap on World's own computer is unchanged.
- [ ] 1.5 Library reads, searches and saves through D3. Drop the Python worker requirement; keep the revision checks, the limits and today's Windows refusal.
- [ ] 1.6 World's `file.read` for herdr-core hosts through hc's `file.read` rather than SSH.
- [ ] 1.7 One listing parser for `ls`/`find`/`stat` output on Linux and macOS, with fixtures for both.
- [ ] 1.8 A capability gate: a herdr-core host missing a needed method, or answering `needs_update`, is `unavailable` with "update hc", with no SSH fallback.

## 2. The Second host check

- [ ] 2.1 Two CI test hosts, each with plain `sh` but no Bun, Node, Python or `herdr-world` CLI: one running only herdr-core, one running only Herdr TUI (containers, like `test:install-linux`).
- [ ] 2.2 The Second host acceptance in every Town place's tests (University, Library, Observatory, Apartments, office buildings) for both hosts, including hiring onto each.
- [ ] 2.3 Add "1, 3 and 10 hosts, two remote with nothing extra installed" to the Town brief and review checklists (`docs/agent-development.md`).

## 3. Publication

- [ ] 3.1 Host ids stay today's keys. Add core ids as aliases (from `hello`, or from `machine.list` for linked machines), join connections by alias or SSH destination, and never split a host that is one host today. This computer first in `host_grouping.hosts`.
- [ ] 3.2 Per-host reach, probed once per connection generation.
- [ ] 3.3 Place status per host and place, and for the shared places. Offline keeps the last facts with `as_of` and allows no actions.
- [ ] 3.4 Per-host counts: needs you, Reception and the Post office.
- [ ] 3.5 Limits per host; optional opaque account id.
- [ ] 3.6 One shared layout function (`shared/`): order, count and window size to cells, used by Town and the 3D view.
- [ ] 3.7 `herdr-world ls --json` lists reach and place status.
- [ ] 3.8 Storage catalog: confirm no persisted data is added (read positions and status stay in memory).

## 4. Town

- [ ] 4.1 One map: the grid's shape follows the cell count and window (largest blocks, ties to fewer parks; two columns on a phone), the Town square in the first cell, then the towns in published order, parks in the last row, the Waterfront down the right edge (Warehouse, Shipyard, Harbour from top to bottom).
- [ ] 4.2 Every town's row of per-host places. Greyed places show their reason; offline towns stay greyed in place.
- [ ] 4.3 Opens on the whole map at the largest crisp zoom. Edge markers. `[`, `]`, `1`–`9` and `0` registered as Town actions in Keyboard shortcuts, checked against existing bindings and the finder's keys.
- [ ] 4.4 Places open in place, with other blocks dimmed by block key. The previous and next town in each per-host place's header. Links carry the host's published id.
- [ ] 4.5 Adding or hiding a host reshapes the grid keeping the order; towns move without animation under calm or reduced motion.
- [ ] 4.6 Phone: the same map in two columns.
- [ ] 4.7 Once `world-runtime-grouping` and the other active Town deltas have archived, modify the Town scene requirement ("each presented host is one building along a road") to one town per host.
- [ ] 4.8 Capability notes: Code lists for the new layout, readers and publication.
- [ ] 4.9 The Front desk in every town's lobby, and Integrations and the Vault in the Town square.

## 5. Elsewhere

- [ ] 5.1 The 3D view (#1638): islands per machine, shared places outside every island, the same layout function.
- [ ] 5.2 File upstream asks A1 to A7 (design D6) after searching each project's existing issues. Replace each fallback when its ask lands.
