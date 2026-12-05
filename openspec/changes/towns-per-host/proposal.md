## Why

Town's civic buildings only work for the computer World runs on. Hiring an agent onto another computer over SSH failed with "The host has neither Bun nor Node to read colleges with." Three of the four places that read a host's files need a program installed there: the University and the Observatory's usage and limit reads need Bun or Node, and the Library needs Python 3. Most hosts have none of these. Town also draws one University, Library, Observatory and Apartments for all hosts together, mixing hosts or hiding them behind a dropdown, so a missing host is a quiet gap rather than a visible one.

The design never asked about other hosts. No Town place's spec has a remote-host scenario, previews run one local host, and the scale scene replaces every reader with test data.

## What Changes

- **One town, each per-host building split by host.** Town stays one town, with an office per host and one building of each kind. The University, Library, Observatory and Apartments each get a section per host, labelled with the host's name; "hosts" is the one word in every building. A section holds the building's existing inside for that host (colleges, shelves, gauges, harness blocks). Each building's UI changes only slightly: a strip of host tabs in its band (the Library's host dropdown becomes it), flags outside, one per host, and a plaque line such as "Library · 3 hosts". With one host nothing changes.
- **Shared places unchanged.** The Board, Reception, Post office, Integrations, Vault, Warehouse, Shipyard and Harbour stay as they are.
- **Opening, status and search.** A building opens on the host the opener named, else the last section used there, else this computer's. Sections show live, still reading, unavailable with a reason, or offline with their last facts and no actions. Town's search covers every section.
- **Limits per host.** Each host's Observatory section shows only that host's own usage and limits. Nothing is added up across hosts.
- **No Python on any host,** World's own included. The Library keeps its file protections without its Python worker; file moves over SSH and remote tab titles stop needing Python too.
- **High priority for the release.** The per-host read layer comes first; then each building's section ships on its own.
- **Read another host through its runtime, with nothing installed there.** herdr-core's API (`file.read`, `machine.exec`) on core hosts; plain `sh` over SSH only on hosts whose only runtime is Herdr TUI, until Herdr has a file read. Later, a World on that host. Account limits: where a World also runs on that host, that World reads them locally and shares only the numbers; otherwise the request runs on the host so the token never leaves it, and World makes it, with the token in memory only, only where the host can't.
- **World publishes, for every view:** hosts as machines, each host's reach (how World reads it), and each section's label, colour, status, counts and allowed actions. Town, the World view (3D), Board and the CLI read the same facts; the World view keeps its islands per host and shows the same sections.
- **A Second host check.** Every per-host building's acceptance includes two remote hosts with plain `sh` but no Bun, Node, Python or `herdr-world` CLI: one running only herdr-core, one running only Herdr TUI.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/town`: adds a section per host in the University, Library, Observatory and Apartments (what it holds, counts, strip, flags, opening order, Hosts filter, status, search, links, the World view), and the Second host acceptance.
- `runtime-federation`: adds reading a host through its runtime with nothing installed, and publishes hosts as machines, host reach and sections.
- `world-memory`: the Library needs no Python on any host, with its file protections on every route.
- `world-usage`: limits read through the host's own World where one runs there, and opaque account ids; the rest of reading usage per host without Bun or Node is `usage-remote-runtime-read` (#1743).

## Impact

- Town: the four per-host buildings' components in `web/src/world/town/` (the Library's band and host dropdown, the Observatory's cards, the Apartments, the University), their lots for flags and plaques, and Town search.
- Readers: `server/src/agent/colleges.ts` and `college-host.ts` (#1654), `server/src/memory/host.ts` and `worker.py` (removed), `server/src/workspace/remote-files.ts`, `server/src/connections/agent-tab-title.ts`, `server/src/usage/reader.ts`, `program.ts` and `account.ts`, `server/src/usage/claude-tap.ts` (its lasting cache is no longer used on other hosts), `server/src/agent/session-census-files.ts`, and `server/src/herdr-core/host.ts`.
- Publication: `shared/hostGrouping.ts`, `server/src/world/snapshot.ts`, and the CLI's `herdr-world ls`.
- The World view (`world-view`): its host picker in per-host places becomes the same section strip; islands per host stay.
- The remote-agents design (#1647): the per-launch MCP file becomes its one exception to "store nothing on the remote computer".
- Storage: none on the service. Section status, reach and read positions are kept in memory and rebuilt on reconnect. The last-used section is per-browser presentation.
- Upstream asks to hc, Herdr and the harnesses (design D6); nothing waits on them.
