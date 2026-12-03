## Why

The warehouse shows your open pull requests as crates in its yard, but
everything past a glance needs another window. Its sign opens Board's Work
lens, where every repository is mixed into the same lanes and nothing can be
filtered, searched or sorted. A crate's card opens one pull request at a time
in a popover. Finding "the failing ones in acme/world" or "what waits on my
review" means scanning by eye. The warehouse should let you read and narrow
your pull requests without extra steps.

## What Changes

- **The outside's art stays as it is today.** Same lot on the shore, same
  building art, same sign, same yard crates and "+N" pile and the same closed
  state that sends you to Integrations. The crates and the sign's counts read
  World's bays instead of the browser's own crate states.
- **The warehouse opens in place.** Pressing the building, its sign, a yard
  crate or the pile opens it inside Town instead of the place window, as the
  Town requirement *Places that open in place* (change `agent-university`)
  describes. Its first level is the **loading floor**. Its inside uses
  close-up art (style guide, "Town art at every zoom").
- **A storey per project, bays as swimlanes.** The six swimlanes by what to
  do head the floor once: **Ready**, **Your review**, **Failing**,
  **Waiting**, **Changes** and **Draft**. Under them each repository has its
  own storey, its crates in each lane, so a storey reads across. Each crate's label reads "#412 title", the author and the age,
  and every sign and lane head is readable at the zoom the warehouse opens
  at, so the floor can be read without opening anything. No agents stand in
  the warehouse.
- **Every open pull request in the repositories you work in.** World's
  GitHub source reads each repository of your open work whole, so the
  warehouse shows everyone's open pull requests there, not only yours.
- **A filter board.** Above the building: repository, your role, state,
  checks, author, search and sort, with "Showing n of m" and Clear. The lanes
  show only matches.
- **Detail already open.** A panel docked beside the building (a bottom sheet
  on a phone) already shows the top pull request when you arrive. Pressing any
  crate swaps it in place. It is today's pull request card, with
  **Merge…**, **Mark ready…**, **Close…** and **Ask the author to fix**, each
  confirmed inside the card.
- **Merged this week, its second level.** **Merged this week: N ↑** opens
  your merged pull requests by day.
- **Bays are World's.** The bay, its reason and an unknown mark are computed
  by World next to the existing lane, and recomputed when a pull request's
  detail goes out of date, so every view reads one answer. The filter is the
  viewer's own presentation choice and is not stored.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/town`: the warehouse projection shows World's bays and
  opens in place; a new requirement for the warehouse inside.
- `world-surfaces/work-sources`: a shared bay, reason and unknown mark, and
  filter fields for pull requests, including the author's GitHub login.

## Impact

Design and screens only: `openspec/changes/town-warehouse-inside/`. Step 2
touches the warehouse place (`web/src/world/town/TownWarehouse.tsx`,
`townWarehouseModel.ts`, a new inside renderer under `web/src/world/town/`),
the shared pull request card (`web/src/world/PullRequestCard.tsx`, docked
form), the work item model (`shared/worldSources.ts`: bay, reason, unknown mark
and author, with today's `townWarehouseState` rule moved to World), the
Sources service (recompute on detail expiry) and the GitHub reader
(`server/src/sources/github.ts`: author login). No new
table, file or browser storage key.
