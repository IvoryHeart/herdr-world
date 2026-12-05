## Why

Town's civic buildings only work for the computer World runs on. Hiring an agent onto another computer over SSH failed with "The host has neither Bun nor Node to read colleges with." Three of the four places that read a host's files need a program installed there: the University and the Observatory's usage and limit reads need Bun or Node, and the Library needs Python 3. Most hosts have none of these. Town also draws one University, Library, Observatory and Apartments for all hosts together, adding up or picking between them, so a missing host is a quiet gap rather than a visible one.

The design never asked about other hosts. No Town place's spec has a remote-host scenario, previews run one local host, and the scale scene replaces every reader with test data.

## What Changes

- **One town per host, all on one map.** Town shows every host's town at once, as blocks in one street grid, each at working size. Every town has the same row of per-host places (University, Library, Observatory, Apartments) and its office buildings. You move between towns by panning; there is no overview or switcher. Town opens on the whole map at the largest crisp zoom that fits.
- **Shared places at the map's edges.** World's own places stand once, in the top-left corner (the Square): Board, Post office, Reception, Integrations and Vault. GitHub's places stand once, along the map's far-right edge as in today's Town (the Harbour front): Shipyard, Warehouse and Harbour. Each town's office lobby has a Front desk showing Reception's queue for that host.
- **Limits per host.** Each town's Observatory shows only that host's own usage and limits. Nothing is added up across hosts.
- **Read another host through its runtime, with nothing installed there.** The order is: herdr-core's API (`file.read`, `machine.exec`), then Herdr's API, then plain `sh` over SSH for Herdr-TUI-only hosts until Herdr has a file read. Later, a World on that host. Bun, Node and Python are no longer required on another host for colleges, memory, usage or limits. World stores nothing on another host except the University's per-launch MCP file, which is removed when its agent ends.
- **World publishes, for every view:** towns as machines, each host's reach (how World reads it), and each place's status: live, reading, unavailable with a reason, or offline with its last facts and no actions. Town, the 3D view, Board and the CLI read the same facts.
- **A Second host check.** Every Town place's acceptance includes a remote host that has a runtime and plain `sh` but no Bun, Node or Python.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/town`: adds one town per host on one map, the shared places at the map's edges, place states, and the Second host acceptance.
- `runtime-federation`: adds reading a host through its runtime with nothing installed, and publishes towns as machines, host reach and place status.
- `world-memory`: the Library no longer requires Python 3 on the host.
- `world-usage`: usage and limits per host, read without Bun or Node on the host.

## Impact

- Town: `web/src/world/town/` (layout, places, navigation, the grid, the edges), and the place components (University, Library, Observatory, Apartments, Post office, Warehouse, Shipyard).
- Readers: `server/src/agent/colleges.ts` and `college-host.ts` (#1654), `server/src/memory/host.ts` and `worker.py`, `server/src/usage/reader.ts`, `program.ts` and `account.ts`, `server/src/usage/claude-tap.ts` (its lasting cache is no longer used on other hosts), `server/src/agent/session-census-files.ts`, and `server/src/herdr-core/host.ts`.
- Publication: `shared/hostGrouping.ts`, `server/src/world/snapshot.ts`, and the CLI's `herdr-world ls`.
- The 3D view (#1638): islands per machine, shared places apart from every host, the same order as Town.
- The remote-agents design (#1647): the per-launch MCP file becomes its one exception to "store nothing on the remote computer".
- Storage: none. Place status, reach and read positions are kept in memory and rebuilt on reconnect.
- Upstream asks to hc, Herdr and the harnesses (design D6); nothing waits on them.
