# Town Moves notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- Town moves desks by mouse drag or touch hold-and-drag; M on a focused target opens destinations.
- The World view moves with the same chooser, menus, confirmation and requests: the peek's Move (the agent's desk to another room or place) and M on an agent in its list (the agent to another desk). Hands in the World view:
  - Drag an agent or a desk to a room, a desk, a truck's yard or the bin; the rooms that take it are lit, any other says why not. Resting over a closed building opens it. Zoomed out (a figure under 24 px) a drag moves the map unless that agent is selected.
  - `Shift`+drag boxes the agents in sight; `Shift`+click adds or removes one (a desk means its agent); `Cmd`+click (`Ctrl` elsewhere) takes every agent of that harness on the island. On a phone, **Select** lets one finger draw the box and two move the map.
  - Right-click (on a Mac also `Ctrl`+click or a two-finger click) gives the order named beside the pointer: a room moves the agents, a truck or a pull request writes a message to one agent. Right-drag still turns. On a phone: **Move or message**, then the place.
  - A message is only filled in; `Enter` sends it. Several agents can only be moved, after a confirmation, one at a time with a result for each; it stops at the first refusal or lost answer, and when the view closes.
  - `Esc` ends a carry, a box or a waiting order first, then lets go of the selection (the card's own layer, `web/src/world/spatial/play/SpatialPlay.tsx`). Typed in a terminal or a field it is theirs.
  - With several selected, the card tells of the one chosen last; a press on one of them selects it alone. On a phone the card makes way while Select is on, a place is awaited or several are selected.
- A desk can reorder within its room or move rooms; an agent can join another desk.
- Town's and Board's Herdr desk and agent moves are World commands (the `placement` field of `world.command`, world-one-object 9.1); Board cross-workspace moves and CLI town desk/group membership moves share service orchestration.
- TUI exports/replays split trees; core uses placement operations in herdr-core-runtime.

**Code:**

- `web/src/world/town/TownCanvas.tsx`
- `web/src/world/TownView.tsx`
- `web/src/world/officeRoomActions.test.ts`
- `web/src/world/spatial/move/` (shared by Town and the World view): `townMoveActions.tsx` (desk, agent and team moves, the chooser and the room-closing confirmation), `townMoveMenu.ts`, `townTeamActions.ts`, `townRuntimeMove.ts`, `townMoveEligibility.ts`, `TownChooser.tsx`, `TownToasts.tsx`, `townMoves.ts` (`requestPlacement` reads a published `placement` command as a move outcome)
- `web/src/world/town/townRoomPlaceActions.ts` (Town's room placement within a building, Tidy and Undo)
- Rules both views share: `web/src/world/spatial/move/carryRooms.ts` (which rooms take what is carried), `groupMove.ts`, `orders.ts`
- The World view's hands, `web/src/world/isles/`: `islesGesture.ts` (what a pointer means), `islesStageInput.ts` and `islesPointing.ts` (from the canvas and its labels), `useIslesCommand.tsx` (selection, bar, orders together), `useIslesOrders.tsx`, `useIslesCarry.ts`, `islesSelect.ts` (whom a press or a box reaches), `islesOrderTarget.ts`, `IslesSelectBar.tsx`; drawn by `islesRoomAnswers.ts` (lit rooms) and `islesSelectMarks.ts` (rings); tests beside them
- `web/src/world/isles/useIslesMoves.tsx` (the World view's move state), `web/src/world/isles/IslesPeekPanel.tsx` (peek Move), `web/src/world/isles/IslesOverlay.tsx` (M in the list)
- `web/src/world/worldCommands.ts` (`placeThroughWorld`)
- `web/src/world/board/boardPaneMove.ts`
- `server/src/service/world-moves.ts`
- `web/src/components/PaneMoveMenu.tsx`
- `server/src/world/town-move.ts`
- `server/src/herdr-core/town-move.ts`
- `server/src/cli/world-groups.ts`

**Tests:**

- `web/src/world/spatial/move/townMoves.test.ts`, `web/src/world/spatial/move/townMoveMenu.test.ts`, `web/src/world/spatial/move/townTeamActions.test.ts`
- `web/src/world/isles/IslesLayer.dom.test.ts` (the World view's Move and M, its box, drag and right-click)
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
