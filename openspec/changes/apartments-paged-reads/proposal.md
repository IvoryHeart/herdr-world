## Why

Every open Town tab read the whole Apartments list (about 5 MB for 5,500
residents) when it connected and again on every Apartments change, so an
agent finishing made each tab re-download every resident. The reply blocked
Chat and the heartbeat on the same connection and the service closed the
tab as too slow (#1740).

## What Changes

- Views read Apartments counts only from `world.snapshot`. The window, a
  resident's card, the concierge's search and the sign's arrivals each ask
  `world.apartments.list` for the page they show (`{ page }`): at most 200
  residents and 256 KiB, newest first, with the total, the matches, the
  residents sharing usage and, when asked, the away agents. Nothing reads
  the whole list, and nothing reads on connect.
- `world_apartments_changed` carries the service's revision. A view asks
  again only when that revision passes the one its page came from, or the
  connection is new.
- A storage write returns only the residents it changed (by slot). The
  service applies them to the list it holds, so unchanged residents keep
  their objects and no write reads, copies or compares the whole list.
  Evict answers with the new revision only.
- The Apartments window pages through every resident with Newer and Older.
- `?apartments-preview=many` shows 5,500 synthetic residents for one load.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/apartments`: residents are read one bounded page at a
  time; the window pages through every resident.

## Impact

- Service: `server/src/features/apartments/`, `server/src/world/apartments.ts`,
  `server/src/storage/apartments.ts`, `server/src/storage/agent-store.ts`,
  `server/src/storage/world-storage.ts`.
- Shared: `shared/apartmentPages.ts`.
- Browser: `web/src/world/apartments/`, Town's Apartments views.
