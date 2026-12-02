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
  in Town opens it in place (Town requirement *Places that open in place*,
  from `agent-university`) instead of opening a window: the lobby and blocks
  are the first level, one block's older floors the second. Board's hub keeps
  its window, and so does the ring in a town too small for the building.
- **A lobby and one block per harness.** The lobby's concierge searches
  everyone. Each harness that has residents (Claude Code, Codex, Pi, Oh My Pi,
  and any harness whose agents moved in by an observed ending or the bus)
  gets a block with its name and resident count. The block's flats show its newest residents asleep, today on
  the bottom floor and yesterday above.
- **Name tags are the actions.** Each sleeping resident's name tag opens
  today's resident detail: facts, summary, report, linked work, usage, Resume
  in room, Read history and Evict.
- **Older floors grow upward.** A block's older floors control grows that
  block up by day, one directory page at a time, each floor naming its day, how many moved in and how many
  more it holds. A directory jumps to older days in pages.
- **Away agents stay one press away.** After a runtime restart the lobby
  shows "N agents are away" with **Resume agents**, on desktop and phone, and
  away agents' conversations stay residents of their blocks, as
  `world-agent-identity` delivers them (tasks 7.5 and 9.2).
- **Resume walks out.** A resumed resident wakes and walks out toward its room
  once the start is confirmed.
- **Close-up art.** The inside is drawn as close-up art (style guide "Town art
  at every zoom", #1534), and residents are close-up characters in their
  sleep and walk poses (change `town-closeup-agents`).

## Capabilities

### Modified Capabilities

- `world-surfaces/apartments`: Town opens Apartments in place as a lobby and
  harness blocks, with older floors by day and a resume walk-out.

## Impact

- **Service:** `world.snapshot` publishes resident counts by harness (today,
  yesterday and total); `world.apartments.list` gains a query by harness, day
  and page. Both read the residents in World's agent store. No new store.
- **Browser:** a Town lot that opens in place: lobby, blocks, flats, older
  floors, directory and phone block chooser. The resident detail moves from the
  dialog into a pinned card; its content is unchanged.
- **Unchanged:** census, admission (including away agents' conversations),
  away-agent resume and binding, limits (5,000 residents, newest 200
  listed), search terms, resume rules and eviction.
- **Other changes:** the Apartments rows of the place-window requirements
  (`town-place-windows`, and the phone sheet of `town-phone-civic-buildings`)
  give way to opening in place, in those deltas or in the Town spec once they
  are archived.
