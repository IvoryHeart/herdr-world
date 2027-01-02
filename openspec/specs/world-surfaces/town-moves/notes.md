# Town Moves notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- Town moves desks by mouse drag or touch hold-and-drag; M on a focused target opens destinations.
- A desk can reorder within its room or move rooms; an agent can join another desk.
- Town's and Board's Herdr desk and agent moves are World commands (the `placement` field of `world.command`, world-one-object 9.1); Board cross-workspace moves and CLI town desk/group membership moves share service orchestration.
- TUI exports/replays split trees; core uses placement operations in herdr-core-runtime.

**Code:**

- `web/src/world/town/TownCanvas.tsx`
- `web/src/world/TownView.tsx`
- `web/src/world/officeRoomActions.test.ts`
- `web/src/world/town/townMoveActions.tsx`
- `web/src/world/town/townTeamActions.ts`
- `web/src/world/town/TownToasts.tsx` (`progress`: a move's note, kept until it ends)
- `web/src/world/town/useTownMovedDesk.ts` (the desk just moved; `useTownOffice.ts` draws it in a folded room, `useTownCanvasSearch.ts` brings it into view and marks it)
- `web/src/world/town/townMoveMenu.ts`
- `web/src/world/town/townMoves.ts` (`requestPlacement` reads a published `placement` command as a move outcome)
- `web/src/world/worldCommands.ts` (`placeThroughWorld`)
- `web/src/world/board/boardPaneMove.ts`
- `server/src/service/world-moves.ts`
- `web/src/components/PaneMoveMenu.tsx`
- `server/src/world/town-move.ts`
- `server/src/herdr-core/town-move.ts`
- `server/src/cli/world-groups.ts`

**Tests:**

- `web/src/world/town/townMoves.test.ts`
- `web/src/world/town/coreTownMoves.test.ts`
- `web/src/world/town/townMovedDesk.dom.test.ts`
- `server/src/service/world-move-read.test.ts`
- `server/src/world/town-move.test.ts`
- `server/src/herdr-core/town-moves.test.ts`
- `server/src/cli/world-groups.test.ts`

**Pitfalls:**

- Do not infer all move entry points from scene buttons: Town has drag and M controls.
- Also inspect Spaces pane handles/tab menus and Inspector split-pane controls (the #990 trap).
- The service queue is per connection; captured generations cannot fall back.
- Replacement pane IDs must flow through every later step and compensation.
- Last-room confirmation and unknown outcomes cannot be bypassed or automatically retried.

## Usage reference

  - Drag a table onto another room of the same host, or an agent onto another
    table, to move it (hold, then drag on phones; **M** on a focused table or
    agent from the keyboard). Tables lift from the room-summary zoom in, even
    under a room summary, whose tap still zooms in; agents lift once zoomed
    into a room. A carried table lifts and sways after the
    pointer, lands with a bounce and a puff of dust, and shakes and springs
    back when a move is refused; calm and reduced motion keep it under the
    pointer and end with a short fade. The live panes move, agents keep running, a failed
    move attempts rollback and reports partial or unknown results. Moving a
    room's last table asks first because the room closes. When a table closes, the tables after it close up.
  - **Moving … to …** stays at the top of the town until the move ends; then it
    says where the table moved, why it did not, or that its place is unknown.
    One table moves at a time: a drop meanwhile says which is still moving.
    A table moved to another room is shown there even when the room is folded
    (until the next move or a reload), scrolled into view and outlined briefly.
  - Tables sit in Herdr's tab order, left to right and row by row, so moving a
    tab in Spaces or Herdr moves its table. Drag a table onto another table in
    its room to put it in that place, or onto the room's free spot to put it
    last of the tables shown (**M** lists the same places). Rooms extend as
    tabs open: rooms grow up to eight tables wide on wide screens, six on
    portrait and half-width screens and four on phones, then downward. Each
    building takes as many rooms per row as keep it about square (a little
    wider than tall), from two up to five as the view's width allows, so a
    machine with twenty rooms is no tall tower; phones keep three compact
    room cards per row. **Settings → Town & views → Rooms per row** sets 2, 3,
    4 or 5 for every building instead; it applies at once, is kept in this
    browser, and **Auto** is the default. Moved rooms keep their spots either
    way, and rooms never moved fill the rows around them. A folded room normally shows up to
    24 tables: pinned desks first, then the first tabs in the same order as
    Spaces, without promoting later working or recent tabs into that prefix. The bottom-right
    **» +N** tile sits beside the dashed **+** seat and counts hidden tables.
    Each click appends the next 20 tables until all are shown; **Fold** is
    available after the first expansion and returns to the first 24 in one click.
    A red **!** in the tile's top-left marks hidden desks that need you; a green
    **✓** in its top-right marks hidden unreviewed completions. These icons clear
    as desks are revealed or their attention is resolved. Plaques count all
    agents, including hidden desks. A growing room moves
    only the rooms below it, and never
    while you hold the town. Town asks Herdr to move the tab and
    shows the new order when Herdr reports it; agents stay with their table.


## Desktop app publication (#1993)

The active [app-view-publication change](../../../changes/app-view-publication/proposal.md)
adds kind-first desk moves and held reads. `agent move TARGET DESTINATION` and
`pane move TARGET DESTINATION` retain the desk's connection and generation;
`--allow-close-room` confirms a last-desk move, `--expected-room` retains its source.
Use `ls --after REVISION --wait-ms 30000 --json` for one completed response on a
change or an explicit unchanged timeout. `board show --json` reads the saved
layout/folds, notes, strings, drawings, elements and zones. New fields retain
contract version 1; removals or semantic changes increment it. These reads expose
no requests, reports, questions or terminal lines and afford only terminal opening
and desk movement to app consumers.

Code: `server/src/world/world-cli-move.ts`, `server/src/world/revision-wait.ts`,
`server/src/world/world-cli-ls.ts`, `shared/deskColumns.ts`,
`shared/deskPublication.ts`, `shared/elements/index.ts`,
`shared/elements/actions.ts`, `server/src/world/host-read.ts`,
`server/src/service/world-moves.ts`, `server/src/world/snapshot.ts` and
`web/src/world/DeskView.tsx`. Desk displays the published column, reviewed mark,
order and since time; its existing text reads still supply card content.
No new store or data file is introduced.
