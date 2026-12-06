High priority for the release. Section 1 comes first; after section 2, each building in section 3 ships on its own.

## 1. The per-host read layer

- [x] 1.1 Host ids stay today's keys, in today's order (startup default first). Add core ids as aliases (from `hello`, or from `machine.list` for linked machines), join connections by alias or SSH destination, and never split a host that is one host today. One colour per host: its first runtime connection's.
- [x] 1.2 Per-host reach, probed once per connection generation.
- [x] 1.3 A capability gate: a herdr-core host missing a needed method, or answering `needs_update`, is `unavailable` with "update hc", with no SSH fallback.
- [x] 1.4 World's `file.read` for herdr-core hosts through hc's `file.read` rather than SSH. One listing parser for `ls`/`find`/`stat` output on Linux and macOS, with fixtures for both.
- [x] 1.5 Library without Python (design D3a): checks in Bun on World's own computer; on other hosts, type and link-count checks before and after each read, a revision recheck before each save, and a temporary file renamed into place, through hc or plain `sh`. Remove `worker.py` and the `python3` call in `server/src/memory/host.ts`. Keep the limits and file protections; contained project links work. Windows core uses native reads and refuses edits until A8's safe operations land (owner decision 2026-12-06).
- [x] 1.6 File moves over SSH without Python: replace the `python3` exclusive rename in `server/src/workspace/remote-files.ts` with a move that never replaces an existing target, on Linux and macOS.
- [x] 1.7 Remote Hermes and Antigravity tab titles without Python (`server/src/connections/agent-tab-title.ts`): read the annotation file through the runtime; Hermes' database title is unavailable on other hosts until it can be read without Python.
- [x] 1.8 Two CI test hosts, each with plain `sh` but no Bun, Node, Python or `herdr-world` CLI: one running only herdr-core, one running only Herdr TUI (containers, like `test:install-linux`).
- [x] 1.9 Usage logs and account limits through the runtime, and the status-line cache only on World's own computer: done in #1743 (`usage-remote-runtime-read`).

Evidence for 1.1–1.8: `shared/hostGrouping.test.ts`, `server/src/world/world-cross-view.test.ts`, `server/src/host-access/host.test.ts`, the Library route/Windows cases, Chat process/file cases and workspace/title regressions. `scripts/test-hosts.ts` builds both interpreter-free hosts; `.github/workflows/host-files.yml` runs their shared `server/src/host-access/{core,tui}-{library-read,library-update,library-create,host-operations}.live.test.ts` acceptance in PR CI. Each runtime’s read, save, create and delete/Chat/move/title boundary starts a fresh host and retains the 20-second per-file budget. Later items build on `host_grouping.hosts` aliases/colour/reach, the generation-bound host ports and these containers. Sections and their UI remain tasks 2 onward.

## 2. Sections, shared by every building

- [x] 2.1 Publish sections per building and host (`<place>/<host id>`): label (the host's name), colour, state, reason, fix, `as_of`, the counts of design D1, allowed actions. Offline keeps the last facts with `as_of` and allows no actions. Delivered for the University first (#1654): `university/<host id>` in `world.snapshot` (`shared/townSections.ts`); the other buildings add theirs.
- [x] 2.2 `herdr-world ls --json` lists reach and every section's status. Cross-view test: Town, the World view and the CLI show the same sections (`server/src/world/world-cross-view.test.ts`). The browsers' half of the cross-view test is in #1654; the CLI's waits for `ls --json`. Delivered (#1767): `groups[].sections` with reach in `ls --json`; the `sections:` case checks Town, the World view and the CLI, offline included.
- [x] 2.3 One section strip: the host's colour and name, "this computer", counts and needs-you badges, grey offline and unavailable tabs, published order; no strip with one host; "Hosts (N)" list past six tabs (three on a phone); no sideways scrolling; phone bottom sheet. Delivered for the University first (#1654): `web/src/world/town/TownSectionStrip.tsx`; the other buildings reuse it.
- [x] 2.4 First section: the host the opener named, then the last used in this browser, then this computer's; unknown host ids count as none named. `[` and `]` as Town actions in Keyboard shortcuts, checked against existing bindings and the finder's keys. Delivered for the University first (#1654): `useTownSection` in `web/src/world/town/townSections.ts`.
- [x] 2.5 The Hosts filter hides a host's tab and search results; a hidden open section falls back to the first shown one. Delivered for the University first (#1654); search results follow with 2.7.
- [x] 2.6 Town's layout and every building's outside stay unchanged; a test checks the per-host buildings' art, plaques and signs with 1 and 10 hosts. Delivered (#1767): `web/src/world/town/townSectionsOutside.test.ts` on wide, portrait and phone.
- [ ] 2.7 Search: names kept ready per section at the slow cadence, bounded per host; Town's search naming building and host; each building's search grouped by host, lines inside files only in the open section, "This host only"; offline results "as of", reading or unavailable sections listed as not searched.
- [x] 2.8 Links `town/<place>?host=<host id>`, percent-encoded, from the Board's hub, Settings and agent windows. Delivered (#1767): `web/src/world/town/townSectionLink.ts` opens the link's section; the Board's hub and agent windows open the Library on their agent's host through `requestTownPlace`; Settings opens without a host (first-section rule).
- [x] 2.9 Storage catalog: confirm no service data is added; list the last-used section's browser key if one is stored. No service data is added; the last-used section is the browser key `townSection.v1`, listed with Town's presentation keys.

## 3. Each building's sections (each ships on its own, with the Second host acceptance for both CI test hosts)

- [x] 3.1 Library: the strip replaces the hall's host picker; update `town-library-inside`'s header requirement in the same PR (or modify it once archived). Delivered (#1767): `LibraryHallDesk.tsx`; `town-library-inside`'s header requirement updated.
- [x] 3.2 Observatory: a section's gauges and budget card show its host only; the sign stays as it is; update `town-observatory-inside` in the same PR. Delivered (#1767): `townObservatorySectionRead`; MODIFIED requirement in this change's Town delta (`town-observatory-inside` is archived).
- [x] 3.3 Apartments: each host's section holds its harness blocks and day floors (`town-apartments-blocks`). Delivered (#1767): residents and counts per host (`apartments.hosts`, `townApartmentsSectionCounts`).
- [x] 3.4 University (#1654): colleges read through the runtime with no Bun or Node; the per-launch MCP file written with `terminal.put` on core hosts and recorded in `world-remote-agents` as its one exception; hiring from a section defaults to that host; hire notes for hosts without the `herdr-world` CLI. Delivered in #1654. `world-remote-agents` (#1647) records the `terminal.put` exception once it merges; until then this design's D4 and `agent-university`'s notes record it.
- [x] 3.5 Capability notes: Code lists for the strip, readers and publication, with each building's PR. Delivered: Town notes Code list (#1654, #1767).

## 4. Later

- [ ] 4.1 Limits through the host's own World where one runs there and is reachable (numbers only); waits for `world-remote-agents` step 2.
- [ ] 4.2 The World view (`world-view`): islands per host stay; its per-host places' host picker becomes the same section strip.
- [ ] 4.3 File upstream asks A1 to A8 (design D6) after searching each project's existing issues. Replace each fallback when its ask lands.
- [ ] 4.4 Add "1, 3 and 10 hosts, two remote with nothing extra installed" to the Town brief and review checklists (`docs/agent-development.md`).
- [ ] 4.5 Settle the open questions (design).
