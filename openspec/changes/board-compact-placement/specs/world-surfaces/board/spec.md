## MODIFIED Requirements

### Requirement: Board placement and movement

Board SHALL keep cards where the user places them.

#### Scenario: Board placement and movement acceptance rules

- **WHEN** World presents or edits Board
- **THEN** Each tab SHALL keep its
  position relative to its workspace and each workspace relative to its host, so
  moving a workspace moves its tabs with it. While the user drags, cards SHALL
  respond elastically; within about one second after the interaction ends the
  board SHALL come to rest and SHALL NOT move again until the user acts or the
  topology changes. Card movement SHALL NOT be a setting. Layout SHALL NOT depend
  on zoom.

  New tabs, unfolded tabs and new notes SHALL be placed in free space near their
  workspace or the requested point without displacing other cards. Folding a
  workspace SHALL gather its tabs into it and show their count; unfolding SHALL
  place them into free space. Tidy SHALL rearrange the selected workspace's tabs,
  or the whole board when nothing is selected, and SHALL offer an undo that
  restores the previous positions. A first placement and a whole-board Tidy
  SHALL pack each machine's workspaces, with their tabs, into rows and columns
  chosen so the whole board nears the shape of the screen, with even gaps and no
  overlaps, including in the zoomed-out overview; a small board SHALL then fit
  one desktop screen at a readable default zoom, and a large board SHALL still
  spread out and pan. A board past Board's card-culling threshold SHALL keep the
  roomy two-column grid. Cards already
  placed and pinned cards SHALL NOT move until the user tidies. Pinned tab cards SHALL occupy a derived shelf
  above their workspace in native tab order, under a shared tinted band, and
  SHALL follow that workspace. A pinned tab dragged away SHALL return to its
  shelf; unpinning SHALL place it in free space near its workspace. A pinned
  workspace card SHALL keep its absolute board position. Core tab pins SHALL
  derive from `herdr.pinned` as specified by Pinned Town desks; Herdr TUI tab
  pins and workspace pins SHALL remain World-owned.

#### Scenario: Pin a card

- **WHEN** the user pins a selected card from its bar (on a phone, from its
  terminal's header) and then tidies its workspace
- **THEN** a tab card shows a pin badge on its workspace's shelf while the
  other cards are rearranged, and unpinning places it in free space nearby
- **AND** pinning a workspace card preserves its absolute board position

#### Scenario: Drag a workspace

- **WHEN** the user drags a workspace card and releases it
- **THEN** its unpinned tabs keep their arrangement around it, its pinned tabs
  follow on the shelf above it, and the board is still within about one second

#### Scenario: Unfold into free space

- **WHEN** the user unfolds a workspace whose neighbours are close by
- **THEN** its tabs appear in free space around it and no other card moves

#### Scenario: Undo tidy

- **WHEN** the user tidies the board and chooses Undo
- **THEN** every card returns to its position before the tidy

#### Scenario: A small board fits one screen

- **WHEN** a board of about three projects and eight agents opens for the first
  time on a 1440×900 desktop screen
- **THEN** every card and machine zone is on screen at the default zoom, at a
  zoom of at least 0.8, and no cards overlap
