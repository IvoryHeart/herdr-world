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
three.js 0.160.0 from jsDelivr and its fonts from Google Fonts, so it needs a
network connection. It talks to no World service.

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

## Known gaps: do not copy these

The prototype is a reference for builders, not a product. It does not meet
the design's budgets or rules. A hands-on review (PR #1624) measured these
gaps:

- **Draw calls.** About 2,200 per frame at the desktop root and 1,770 on a
  phone, against the design's budgets (D2). Static geometry is merged only
  per building, agents are not instanced, and nothing exposes
  `renderer.info`.
- **No WebGL fallback.** Without WebGL it shows one sentence with the raw
  error text over an unusable page. There is no context-loss handler and no
  probe for software GPUs (D15).
- **Focus after the command box.** Closing it with Escape leaves focus in its
  hidden input, so every single-key shortcut stops working until the page is
  clicked. The design returns focus to the stage (D11).
- **Reduced motion is partial.** The simulation, ambient motion and several
  CSS animations keep running, and there is no user control for calm motion
  (D10).
- **No Visual quality setting, no Auto downgrade, no pause when hidden.** It
  keeps rendering in a hidden tab (D2).
- **Labels are rewritten per frame**, one DOM element per item with no cap
  (D2).
- **Layout.** The Needs you tray covers the right of the stage on desktop
  instead of the stage shrinking to the free area. On phones the sheet starts
  half open over the view. Spend lens labels overlap.
- **Vocabulary.** It uses its own words and rules where the design uses
  World's: agents wait at each room's front door instead of the island's
  reception, idle agents use a café, trucks have their own road states
  instead of Warehouse bays, there are fuel tanks, and each place has its
  own search box (design D3, D7).
- **Size.** About 690 KB in one file, against about 141 KB for the
  University prototype.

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
- **Chrome.** The summary card, dock, Spec drawer and mute button are the
  prototype's own and are not part of the design. The path is rooted at
  "Town" instead of "World".
- **No quality setting.** Bloom is on for wide screens and off for phones.
  The design adds Visual quality: Auto, High or Low.
