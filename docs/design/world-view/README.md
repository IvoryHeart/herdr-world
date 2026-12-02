# World view prototype

`prototype.html` is the playable reference example for the World view design,
[`openspec/changes/world-view`](../../../openspec/changes/world-view/design.md).
It is one self-contained page that draws World as a 3D archipelago:
- islands per host and bridges per connection;
- trucks for pull requests and piers for releases;
- the seven places that open in place: Library, Apartments, Warehouse,
  Shipyard, Observatory, University and Post office;
- close-up agents.

Every host, agent, repository, message and number in it is **synthetic**.

## Open it

Open `prototype.html` in a desktop or phone browser with WebGL2. It loads
three.js 0.160.0 from jsDelivr, so it needs a network connection. Nothing
else is fetched, and it talks to no World service.

Its time-of-day choice and greeting toggle persist in browser storage under
`town2.*` keys. That is prototype state only.

## Controls

| Action | Desktop | Phone |
| --- | --- | --- |
| Pan, zoom, turn | drag; wheel; right-drag or Q / E | drag; pinch; twist |
| Frame an island | press its label, or 1–4 | press its label |
| Next that needs you | N (Shift+N back) | Next in the dock |
| Find or act | ⌘K or / | search button |
| Open a place | press the building | press the building |
| Step out of a place | Esc, Back, the path, or zoom out | Back, the path |
| Time of day | T, or the time button | time button |
| Spend lens | L | lens button |

The Spec drawer (top right) lists what each element shows and the data it
needs.

## Deep links (for screenshots and review)

Add these after `#`, joined with `&`:

- `time=day|dusk|night`
- `greet=0` skips the greeting.
- `tray=0` closes Needs you on desktop.
- `calm=1` makes transitions instant, which is useful for headless captures.
- `view=studio|buildbox|atlas|yard|roadmap|teams|close|api|evals` frames an
  island or close-up.
- `inside=library|apartments|warehouse|shipyard|observatory|university|post`
  opens a place; add `level=2` for its upper level.

Example: `prototype.html#time=night&greet=0&calm=1&inside=observatory&level=2`

## Where the prototype and the design differ

The design and its requirements win. In the prototype:

- **Name.** The view is called Archipelago; the design names it World.
- **Placement.** Some civic places sit on other islands: the Library on
  Atlas, the University on Buildbox, the Shipyard on its own island. The
  design puts every civic place on the home island with the local host's
  offices, and the Shipyard is its harbour.
- **Simulated activity.** Steps, asks, finishes, pull requests, the bus and
  ferries are driven by an in-page simulation. The design moves things only
  when a published fact changes.
- **Later-phase sketches** (design D12) need facts World does not publish
  yet: the Roadmap island with epics and a market for business metrics,
  other teams' towns with ferries, and the joint dock.
- **No quality setting.** Bloom is on for wide screens and off for phones.
  The design adds Visual quality: Auto, High or Low.
