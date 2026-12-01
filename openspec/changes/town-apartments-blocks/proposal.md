## Why

Apartments keeps every agent that is not running, and a host soon holds
thousands of them. Today the building opens a list in a window, apart from
Town. Residents should be seen where they live: asleep in a building that
opens in Town, sorted by harness and by the day they moved in, with one search
that reaches everyone.

## What Changes

- **Exterior unchanged.** The sandstone park building, its green sign, its
  place beside the town center, the bus arrivals and the entry points stay as
  they are.
- **Opens in place.** Pressing the building, its sign or the town center ring
  in Town fades the front wall instead of opening a window. Board's hub keeps
  its window.
- **A lobby and one block per harness.** The lobby's concierge searches
  everyone. Each harness that has residents (Claude Code, Codex, Pi, Oh My Pi,
  and any harness with an observed ending) gets a block with its name and
  resident count. The block's flats show its newest residents asleep, today on
  the bottom floor and yesterday above.
- **Name tags are the actions.** Each sleeping resident's name tag opens
  today's resident detail: facts, summary, report, linked work, usage, Resume
  in room, Read history and Evict.
- **Older floors grow upward.** A block's older floors control grows that
  block up by day, each floor naming its day, how many moved in and how many
  more it holds. A directory jumps to older days in pages.
- **Resume walks out.** A resumed resident wakes and walks out toward its room
  once the start is confirmed.
- **Close-up art.** The inside is drawn as close-up art (style guide "Town art
  at every zoom", #1534) with the shared close-up agent's sleep and walk poses
  (change `town-closeup-agents`).

## Capabilities

### Modified Capabilities

- `world-surfaces/apartments`: Town opens Apartments in place as a lobby and
  harness blocks, with older floors by day and a resume walk-out.

## Impact

- **Service:** `world.apartments.list` gains counts by harness and by day and a
  query by harness, day and page. Both read today's `apartment_residents`
  store. No new store.
- **Browser:** a Town lot that opens in place: lobby, blocks, flats, older
  floors, directory and phone block chooser. The resident detail moves from the
  dialog into a pinned card; its content is unchanged.
- **Unchanged:** census, admission, limits (5,000 residents, newest 200
  listed), search terms, resume rules and eviction.
- **Another change:** the Apartments rows of the active change
  `town-place-windows` (place window) give way to opening in place.
