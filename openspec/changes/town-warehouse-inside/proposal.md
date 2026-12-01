## Why

The warehouse shows your open pull requests as crates in its yard, but
everything past a glance needs another window. Its sign opens Board's Work
lens, where every repository is mixed into the same lanes and nothing can be
filtered, searched or sorted. A crate's card opens one pull request at a time
in a popover. Finding "the failing ones in acme/world" or "what waits on my
review" means scanning by eye. Pull requests should have one place in Town,
and that place should let you read and narrow the list without extra steps.

## What Changes

- **The outside stays as it is today.** Same lot on the shore, same building
  art, same sign and counts, same yard crates and the same closed state that
  sends you to Integrations.
- **The warehouse opens in place.** Pressing the building, its sign or a yard
  crate opens it inside Town instead of the place window. The front wall
  fades and shows the **loading floor**. Its inside uses close-up art (style
  guide, "Town art at every zoom").
- **Bays by what to do.** Crates stand in six bays: **Ready**, **Your
  review**, **Failing**, **Waiting**, **Changes** and **Draft**. Under each bay
  a readable list shows "#412 title", the repository, the author and the age,
  so the floor can be read without opening anything. No agents stand in the
  warehouse.
- **One filter board.** Above the building: repository, your role, state,
  checks, author, search and sort, with "Showing n of m" and Clear. This is
  the one place in Town to narrow pull requests. Crates that do not match dim;
  the lists show only matches.
- **Detail already open.** A panel docked beside the building (a bottom sheet
  on a phone) already shows the top pull request when you arrive. Pressing any
  crate or list row swaps it in place. It is today's pull request card, with
  **Merge…**, **Mark ready…**, **Close…** and **Ask the author to fix**, each
  confirmed inside the card.
- **Upstairs, growing upward.** **Up to the aisles** adds an aisle per
  repository (its open pull requests, with the same filters) and a **Merged
  this week** floor by day.
- **Bays are World's.** The bay and its reason are computed by World next to
  the existing lane, so every view can use them. The filter is the viewer's
  own presentation choice and is not stored.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/town`: the warehouse projection opens in place; a new
  requirement for the warehouse inside.
- `world-surfaces/work-sources`: a shared bay and filter fields for pull
  requests, including the author's GitHub login.

## Impact

Design and screens only: `openspec/changes/town-warehouse-inside/`. Step 2
touches the warehouse place (`web/src/world/town/TownWarehouse.tsx`,
`townWarehouseModel.ts`, a new inside renderer under `web/src/world/town/`),
the shared pull request card (`web/src/world/PullRequestCard.tsx`, docked
form), the work item model (`shared/worldSources.ts`: bay, reason and author)
and the GitHub reader (`server/src/sources/github.ts`: author login). No new
table, file or browser storage key.
