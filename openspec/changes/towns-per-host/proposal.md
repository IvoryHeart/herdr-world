## Why

Town's civic buildings only work for the computer World runs on. Hiring an agent onto another computer over SSH failed with "The host has neither Bun nor Node to read colleges with." Three of the four places that read a host's files need a program installed there: the University and the Observatory's usage and limit reads need Bun or Node, and the Library needs Python 3. Most hosts have none of these. Town also draws one University, Library, Observatory and Apartments for all hosts together, adding up or picking between them, so a missing host is a quiet gap rather than a visible one.

The design never asked about other hosts. No Town place's spec has a remote-host scenario, previews run one local host, and the scale scene replaces every reader with test data.

## What Changes

- **One town per host, all on one map.** Town shows every host's town at once, as blocks in one street grid, each at working size, with a fixed number of columns for the screen's width so that adding a host never moves a town. Every town has the same row of per-host places (University, Library, Observatory, Apartments) and its office buildings. You move between towns by panning; there is no overview or switcher. Town opens on the whole map at the largest crisp zoom that fits.
- **Shared places outside every town.** World's own places stand once, in the Town square, the grid's first cell at top left: the Board, the Post office and Reception. GitHub's places stand once, on the Waterfront, a quay and sea strip down the map's whole right edge as in today's Town: the Warehouse, the Shipyard and the Harbour. Where Integrations and Vault stand, a Front desk per town, the Waterfront's order, and fixed columns against a larger opening zoom are open questions with defaults (design).
- **Limits per host.** Each town's Observatory shows only that host's own usage and limits. Nothing is added up across hosts.
- **Read another host through its runtime, with nothing installed there.** herdr-core's API (`file.read`, `machine.exec`) on core hosts; plain `sh` over SSH only on hosts whose only runtime is Herdr TUI, until Herdr has a file read. Later, a World on that host. A sign-in token is used on its own host: the account request runs there, and World makes it only where the host can't, holding the token in memory only. Bun, Node and Python are no longer required on another host for colleges, memory, usage or limits. World stores nothing on another host except the University's per-launch MCP file, which is removed with its agent's terminal.
- **World publishes, for every view:** towns as machines, each host's reach (how World reads it), and each place's status: live, reading, unavailable with a reason, or offline with its last facts and no actions. Town, the 3D view, Board and the CLI read the same facts.
- **A Second host check.** Every Town place's acceptance includes two remote hosts with plain `sh` but no Bun, Node, Python or `herdr-world` CLI: one running only herdr-core, one running only Herdr TUI.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/town`: adds one town per host on one map, the Town square and the Waterfront, place states, and the Second host acceptance.
- `runtime-federation`: adds reading a host through its runtime with nothing installed, and publishes towns as machines, host reach and place status.
- `world-memory`: the Library no longer requires Python 3 on the host.
- `world-usage`: usage and limits per host, read without Bun or Node on the host.

## Impact

- Town: `web/src/world/town/` (layout, places, navigation, the grid, the Town square and the Waterfront), and the place components (University, Library, Observatory, Apartments, Post office, Warehouse, Shipyard).
- Readers: `server/src/agent/colleges.ts` and `college-host.ts` (#1654), `server/src/memory/host.ts` and `worker.py`, `server/src/usage/reader.ts`, `program.ts` and `account.ts`, `server/src/usage/claude-tap.ts` (its lasting cache is no longer used on other hosts), `server/src/agent/session-census-files.ts`, and `server/src/herdr-core/host.ts`.
- Publication: `shared/hostGrouping.ts`, `server/src/world/snapshot.ts`, and the CLI's `herdr-world ls`.
- The 3D view (#1638): islands per machine, shared places apart from every host, the same order as Town.
- The remote-agents design (#1647): the per-launch MCP file becomes its one exception to "store nothing on the remote computer".
- Storage: none. Place status, reach and read positions are kept in memory and rebuilt on reconnect.
- Upstream asks to hc, Herdr and the harnesses (design D6); nothing waits on them.
