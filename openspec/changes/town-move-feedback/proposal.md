## Why

A desk dragged onto a crowded room seemed to do nothing. Herdr moved the tab in
under two seconds, but World published the result 24 seconds after accepting
the move. Each read of a Herdr host also read every agent's turn times and
session activity, which takes seconds in a busy room, and any change meanwhile
discards the read. The read after Herdr's answer could also join one that had
begun before it, and the next waited for every other host. Meanwhile Town's "Moving…" note had gone after 2.6
seconds, the desk had sprung back, and every further drag was ignored without
a word. Once moved, the desk was among the room's folded tables.

## What Changes

- A host's rooms, tabs and panes are published without waiting for its agents'
  turn times and session activity, which follow when they are read.
- After a runtime's acknowledgement World reads that host at once, and again
  if the read under way began before the acknowledgement. It publishes the
  result without waiting for any other host.
- A `world.snapshot` reply that waits for other hosts is sent as soon as a
  command settles, with those hosts marked unfinished.
- Town's "Moving … to …" note stays until the move ends, followed by the
  result: moved to the room, not moved and why, or unknown.
- A drop while another move runs says so instead of being ignored.
- A carried desk rests on its target room even when every drawn table is taken.
- The moved desk is drawn in its new room even when the room is folded, brought
  into view and marked for a moment.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `runtime-federation`: A host's topology never waits for its agents' transcripts;
  a command's host is read at once after its acknowledgement.
- `world-surfaces/town-moves`: Town says how a move is going and shows the moved desk.

## Impact

- Service: `server/src/world/snapshot.ts`, `server/src/service/world-commands.ts`,
  `server/src/rpc/world.ts`, `server/src/world/late-facts.ts`,
  `server/src/world/host-read.ts`, `server/src/world/agent-activity-cache.ts`,
  `server/src/world/host-watch.ts`, `server/src/storage/catalog.ts`
- Browser: `web/src/world/town/townMoveActions.tsx`,
  `web/src/world/town/townTeamActions.ts`, `web/src/world/town/townMoves.ts`,
  `web/src/world/town/TownToasts.tsx`, `web/src/world/town/townRendererDrag.ts`,
  `web/src/world/town/useTownMovedDesk.ts`, `web/src/world/town/useTownOffice.ts`,
  `web/src/world/town/useTownCanvasSearch.ts`, `web/src/world/TownView.tsx`
- No stored data, published fact or protocol field is added.
