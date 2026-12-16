## Why

Board placed each machine's workspaces in a fixed two-column grid sized by
its busiest workspace, with wide gaps between machines. A small board (about
three projects and eight agents) opened at about 0.66 zoom on a 1440×900
screen, so cards were small and projects far apart (#1818).

## What Changes

- First placement and whole-board Tidy pack each machine's workspaces, with
  their tabs, into columns aligned on shared centre lines with even gaps.
- The number of columns per machine is chosen so the whole board nears the
  Board pane's aspect ratio (phone: machines stack across, desktop: side by
  side), so the default "fit all" zoom stays readable.
- Gaps between machines shrink (220 → 160 px); a runtime joining a placed
  machine goes below its mates (right on a phone).
- Each workspace keeps room for its larger card in the zoomed-out overview,
  so packed neighbours never overlap there.
- A board past Board's card-culling threshold (300 workspace and tab cards)
  keeps the roomy two-column grid, so its overview mounts as few cards as
  before.
- Cards already placed and pinned cards keep their positions; existing saved
  layouts change only when the user tidies the whole board.

## Capabilities

### Modified Capabilities

- `world-surfaces/board`: Board placement and movement.

## Impact

- `web/src/world/board/boardPlacement.ts`, `web/src/world/BoardView.tsx`
- Tests: `web/src/world/board/boardPlacement.test.ts`,
  `web/src/world/BoardView.browser.tsx` ("a small board fits one screen").
- No storage change: placement is still saved in the Board document.
