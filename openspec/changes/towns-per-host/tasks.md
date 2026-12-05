## 1. Remote hosts stop breaking (readers), in this order

- [ ] 1.1 #1654: University colleges read through D3 (herdr-core's `file.read`/`machine.exec`; plain `sh` over SSH only on Herdr-TUI-only hosts), with no Bun or Node on the host. Write the per-launch MCP file with `terminal.put` on core hosts, and record it in `world-remote-agents` as the one exception to "store nothing on the remote computer".
- [x] 1.2 #1734: usage logs read through the runtime: done in #1743 (`usage-remote-runtime-read`).
- [x] 1.3 #1734: account limits as the on-host request, World only where the host has no `curl`: done in #1743.
- [ ] 1.3a Limits through the host's own World where one runs there and is reachable (numbers only); depends on reaching another World (`world-remote-agents` step 2).
- [x] 1.4 #1734: the status-line cache read only on World's own computer: done in #1743.
- [ ] 1.5 Library reads, searches and saves through D3. Drop the Python worker requirement; keep the revision checks, the limits and today's Windows refusal.
- [ ] 1.6 World's `file.read` for herdr-core hosts through hc's `file.read` rather than SSH.
- [ ] 1.7 One listing parser for `ls`/`find`/`stat` output on Linux and macOS, with fixtures for both.
- [ ] 1.8 A capability gate: a herdr-core host missing a needed method, or answering `needs_update`, is `unavailable` with "update hc", with no SSH fallback.

## 2. The Second host check

- [ ] 2.1 Two CI test hosts, each with plain `sh` but no Bun, Node, Python or `herdr-world` CLI: one running only herdr-core, one running only Herdr TUI (containers, like `test:install-linux`).
- [ ] 2.2 The Second host acceptance in every per-host building's tests (University, Library, Observatory, Apartments) and the offices, for both hosts, including hiring onto each.
- [ ] 2.3 Add "1, 3 and 10 hosts, two remote with nothing extra installed" to the Town brief and review checklists (`docs/agent-development.md`).

## 3. Publication

- [ ] 3.1 Host ids stay today's keys. Add core ids as aliases (from `hello`, or from `machine.list` for linked machines), join connections by alias or SSH destination, and never split a host that is one host today. This computer first in `host_grouping.hosts`.
- [ ] 3.2 Per-host reach, probed once per connection generation.
- [ ] 3.3 Sections per building and host (`<place>/<host id>`): label, the host's colour, state, reason, fix, `as_of`, plaque and needs-you counts, allowed actions. Offline keeps the last facts with `as_of` and allows no actions.
- [ ] 3.4 Limits per host under its mission; optional opaque account id.
- [ ] 3.5 `herdr-world ls --json` lists reach and every section's status.
- [ ] 3.6 Cross-view test: Town, the World view and the CLI show the same sections (`server/src/world/world-cross-view.test.ts`).
- [ ] 3.7 Storage catalog: confirm no service data is added; list the last-used section's browser key if one is stored.

## 4. Town

- [ ] 4.1 One shared section strip for the four per-host buildings: the host's colour and name, "this computer", counts and needs-you badges, grey offline and unavailable tabs, published order. No strip with one host; a list button past six tabs (three on a phone); no sideways scrolling.
- [ ] 4.2 The Library's host dropdown becomes the strip; the Observatory's cards become per-mission; the Apartments and the University (#1654) show one block or campus at a time.
- [ ] 4.3 First section: the host the opener named, then the last used in this browser, then this computer's. `[` and `]` as Town actions in Keyboard shortcuts, checked against existing bindings and the finder's keys.
- [ ] 4.4 Section status in place: still reading, unavailable with the fix, offline with "as of" and actions off. The open section's host office stays lit while Town dims.
- [ ] 4.5 Outside: a flag per host in its colour (grey when offline, "+N" after six), and the plaque's section line. With one host, the building as today.
- [ ] 4.6 Search: Town's search across every section, results naming building and section; each building's search grouped by section with a "this block only" toggle.
- [ ] 4.7 Links `town/<place>?host=<host id>` from the Board's hub, Settings and agent windows.
- [ ] 4.8 Phone: the strip in the bottom sheet's band, targets of at least 24 px.
- [ ] 4.9 Capability notes: Code lists for the strip, readers and publication.
- [ ] 4.10 Settle the open questions (design): section words, first section, building search, many hosts, the Front desk, the outside flags.

## 5. Elsewhere

- [ ] 5.1 The World view (`world-view`): islands per host stay; its per-host places' host picker becomes the same section strip.
- [ ] 5.2 File upstream asks A1 to A7 (design D6) after searching each project's existing issues. Replace each fallback when its ask lands.
