## Why

Inside the Warehouse the storeys came in alphabetical order, so the projects
with recent pull requests were scattered across the floor pages between
storeys of old, quiet projects, and you had to page through them to reach
your pull requests (#1803).

## What Changes

- World orders the projects with open pull requests by their latest open pull
  request, newest first, ties by name (`openPullRequestsByRepo` in
  `shared/worldSources.ts`); a project with no open pull request is not in it.
- The Warehouse's storeys follow that order. A filter still folds the storeys
  with no match away and the rest keep the order; Sort orders the crates
  inside the lanes, never the storeys.
- Inside a lane, Recently updated puts the newest pull request first.
- The storey stripe colours keep to repository names, so a project keeps its
  colour as it moves.

## Capabilities

### Modified Capabilities

- `world-surfaces/town`: Warehouse inside — storey order.

## Impact

`shared/worldSources.ts`, the Warehouse model and inside, their tests, the
cross-view `bays:` case and the Town notes. No stored data, runtime write or
new World fact; the order is derived from the published work items.
