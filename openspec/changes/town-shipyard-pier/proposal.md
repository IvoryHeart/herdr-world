## Why

Town's harbour shows each open project's release pipeline as a pier, but
pressing any part of it leaves Town for the Work lens's Releases tab in the
place window. Civic buildings are moving to opening in place, inside Town,
with close-up art drawn for the zoom they are seen at (style guide, "Town art
at every zoom"). The harbour should do the same: the pier you press becomes
the place where you read that repository's release state.

## What Changes

- **The harbour stays as it is today** from Town's normal zooms: its place at
  the town's right edge, lanes, piers, ships, lighthouses, colours and sign.
- **Opening the harbour in place.** Pressing the Shipyard sign or the sea
  settles Town's camera on the harbour and dims the rest of Town. Each pier's
  name board becomes a full board (name, main's checks, waiting changes,
  latest release) and the action **Walk the pier**. A harbour master hut
  offers the existing explicit **Read GitHub again**.
- **Walk the pier.** The chosen repository's lane widens within its own strip
  of sea while the other lanes narrow, and the pier is drawn in close-up art.
  Its stations are the actions:
  - the **lighthouse** is main's checks, with a **signal mast** carrying one
    lamp per workflow run on main's head;
  - the **slipway hull** gains one plank per merged pull request waiting to
    ship, and never shows a complete count when evidence is incomplete;
  - **ships** are published releases, newest first, with the tag painted on
    the hull, prereleases in orange, and a green pennant where a fresh local
    World runs that version;
  - a **Worlds board** lists the Worlds running on this computer;
  - **crates** on the quay count the repository's open pull requests and open
    the Warehouse filtered to that repository.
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
- `world-surfaces/town`: the harbour opens in place inside Town.

## Impact

Design and screens only: `openspec/changes/town-shipyard-pier/`. Step 2
touches Town's harbour presentation (`web/src/world/town/TownShipyard.tsx`,
`web/src/world/town/townHarbour.ts`, `web/src/world/town/townHarbourArt.ts`),
the Town camera and places (`web/src/world/town/townPlaces.ts`), and the
Shipyard model (`web/src/world/shipyard/shipyardModel.ts`). The Shipyard
service, its HTTP API, CLI and limits do not change.
