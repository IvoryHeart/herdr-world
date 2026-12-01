## Why

Town's harbour shows each open project's release pipeline as a pier. Pressing
a pier's name board, its next-release hull or a ship's **All releases** leaves
Town for the Work lens's Releases tab in the place window; a ship opens only
its release's card. The harbour should open in place, inside Town, so the
pier you press becomes the place where you read that repository's release
state, with close-up art drawn for the zoom it is seen at (style guide,
"Town art at every zoom").

## What Changes

- **The harbour stays as it is today** from Town's normal zooms: its place at
  the town's right edge, lanes, piers, ships, lighthouses, colours and sign.
- **The harbour opens in place** as the Town requirement *Places that open in
  place* sets out (change `agent-university`), in two levels: the harbour,
  then a walked pier. Having no building, the harbour fades no wall, and its
  second level widens the walked lane within the harbour's sea instead of
  growing upward. The sea and its lanes stay undimmed.
- **Level 1, the harbour.** Each pier's name board becomes a full board with
  the Shipyard model's sign line and the action **Walk the pier**. A harbour
  master hut offers the existing explicit **Read GitHub again**, and
  **Another repository…** after the last lane offers the existing
  owner/repository field.
- **Level 2, walking the pier.** The chosen repository's lane widens within its
  own strip of sea while the other lanes narrow, and the pier is drawn in
  close-up art. Its stations are the actions:
  - the **lighthouse** is main's checks, with a **signal mast** carrying one
    lamp per workflow run on main's head;
  - the **slipway hull** gains one plank per proven merged pull request
    waiting to ship, and never shows a complete count when evidence is
    incomplete;
  - **ships** are published releases, newest first, with the tag as a label
    on the hull, prereleases in orange, and a green pennant where a fresh
    local World runs that version;
  - a **Worlds board** lists the Worlds running on this computer;
  - **crates** on the quay count the Warehouse's open pull requests in this
    repository and open what the Warehouse opens.
- **A release ships.** When a later read lists a new release while the pier is
  open, the hull slides down the slipway, becomes the newest ship and the
  others move along; reduced motion swaps them with a still highlight.
- Everything stays navigation only: release, pull request, compare, workflow
  and fresh local World links, plus the explicit refresh. Nothing creates
  releases, tags or previews.
- Board's Work lens keeps its Releases tab. Town stops opening it.

Step 1 (this change) is design only. No data, store or code changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-shipyard`: `Town and Board presentation` sends the harbour's boards,
  hulls and ships to the pier in Town instead of the Releases tab; a new
  requirement describes the pier in Town.
- `world-surfaces/town`: the harbour opens in place inside Town, by the
  requirement *Places that open in place*.

## Impact

Design and screens only: `openspec/changes/town-shipyard-pier/`. Step 2
touches Town's harbour presentation (`web/src/world/town/TownShipyard.tsx`,
`web/src/world/town/townHarbour.ts`, `web/src/world/town/townHarbourArt.ts`),
the Town camera and places (`web/src/world/town/townPlaces.ts`), the Shipyard
model (`web/src/world/shipyard/shipyardModel.ts`) and the Warehouse model it
counts crates from (`web/src/world/town/townWarehouseModel.ts`). The Shipyard
service, its HTTP API, CLI and limits do not change. Step 2 waits for the
shared *Places that open in place* mechanics from `agent-university`.
