## Context

Town's harbour (world-shipyard, `Town and Board presentation`) draws one
shipping lane per open project's repository with a release: a pier with its
name board, a slipway hull counting waiting changes, up to three moored ships
for releases, a green pennant for a running World and a lighthouse for main's
checks. Every press today opens that project in the Work lens's Releases tab,
in the place window. The tab has four sections: main's checks with workflow
runs, waiting changes, shipped releases and running Worlds.

Civic buildings now open in place inside Town, with level 1 for the everyday
action and close-up art at the zoom it is seen (style guide section "Town art
at every zoom", and change `town-closeup-agents` for agents seen up close).
The harbour has no building; this change opens it the same way.

The screens below come from a prototype with synthetic data. Its Town
buildings are stand-ins; the real harbour, lanes and sign stay as they are.

| Screen | Shows |
| --- | --- |
| ![The harbour opened: four piers with full boards and Walk the pier, the harbour master hut, + Another repository](screens/1-harbour.webp) | D1, D2: the harbour opened in place |
| ![acme/world's pier widened: slipway hull with planks, crates on the quay, ships with tags, signal mast, lighthouse and station labels](screens/2-pier.webp) | D3, D4: a pier walked |
| ![acme/garden's pier with main failing: the card lists CI and Lint failed, Preview passed](screens/3-main-failing.webp) | D4: main's checks card |
| ![The waiting card: 4 waiting since v0.3.7, 23 commits on main, four merged pull requests with links](screens/4-waiting.webp) | D4: waiting changes card |
| ![A release card at dusk: v0.3.7, stable, latest, running on port 8787 with Open](screens/5-release-dusk.webp) | D4: release card |
| ![After a new release: v0.3.8 is the newest ship and the slipway reads nothing waiting](screens/6-release-shipped.webp) | D5: a release ships |

## Goals / Non-Goals

**Goals:** open the harbour in Town; read one repository's whole release state
on its pier with one press per detail; keep every current rule about evidence,
staleness and navigation-only presentation.

**Non-Goals:** new Shipyard data, reads, limits or actions; changing the
harbour's look at Town's normal zooms; Board's Releases tab; the Warehouse's
own design.

## Decisions

### D1. The harbour opens in place

Pressing the Shipyard sign or the harbour's sea opens it inside Town, not in
the place window. Town's camera settles on the harbour and the rest of Town
dims; the sea and its lanes stay undimmed. The location path reads
`Town › Shipyard › The harbour`, and `› acme/world` once a pier is walked.
Back and Escape step out one level at a time; zooming well out leaves the
harbour. Town no longer opens the Releases tab; Board keeps it.

### D2. Level 1: the harbour

Each pier's compact name board becomes a full board at the pier head: the
repository with a dot for main's state, then main's state, the waiting count
and the latest tag (for example `main passing · 4 waiting · v0.3.7`), and the
action **Walk the pier**. A stale lane keeps its fade and adds `· old`. Ship
tags show under the first three ships. The harbour master hut on the
promenade shows the last read time and opens a card with the existing
explicit refresh, **Read GitHub again**. **+ Another repository** sits after
the last lane and opens the existing owner/repository field and its
validation message.

### D3. Level 2: walking the pier

The walked lane widens within its own strip of sea to show two rows of
berths and the stations above the deck; the other lanes narrow but keep their
pier and lamp. **How this fits "buildings open upward":** the rule exists so
an opening never spills onto neighbouring lots or the street. The harbour
has no building; its lanes are stacked strips of sea at the town's edge, so
the walked lane grows inside the sea band and pushes only other lanes, never
Town's lots.

Stations, each a button with a label:

| Station | Means | Shows |
| --- | --- | --- |
| Lighthouse | main's checks | lamp green passing, red flashing failing, a turning yellow beam while running, grey unknown; label `main passing · head 3f9c2ab · 3 workflow runs` |
| Signal mast | one lamp per workflow run on main's head | lamp colour per run; the existing workflow limit applies, with `+N` beyond what fits |
| Slipway hull | merged pull requests waiting to ship | one plank per proven waiting pull request, full at five; label `4 waiting since v0.3.7 · 23 commits on main`, `200+ waiting`, `no release yet`, or `?` with the reason when evidence is incomplete, never a complete count |
| Ships | published releases | up to six, newest first (three at level 1); tag painted on the hull up close; prerelease hull orange; green pennant while a fresh local World runs that version |
| Worlds board | Worlds on this computer | `2 Worlds running here · port 8787 · port 8788`; stopped-reporting Worlds listed without Open |
| Crates on the quay | the repository's open pull requests | count only; pressing opens the Warehouse filtered to this repository |

### D4. Cards

Cards are pinned to the station that opened them and stay navigation only.

- **Main's checks:** each workflow run with its state and a link; `No
  workflow runs on this commit.` when there are none; stale reads say
  `main: last seen checks are old`. Link: Workflow runs.
- **Waiting:** the proven pull requests, newest merge first, the commit
  count and the limit note when the list is shortened; links Merged pull
  requests and Compare.
- **Release:** tag, stable or prerelease, latest, date, and the Worlds running
  it with **Open** for fresh ones; links Release notes and Compare.
- **Worlds:** each World's version, port, kind and running or stopped
  reporting.
- **Harbour master:** last read and **Read GitHub again**.

### D5. A release ships

When a later read lists a release the previous read did not, and that pier is
open, the hull slides down the slipway and becomes the newest ship, the other
ships move one berth along, a seventh leaves, and the slipway lays a new keel
with the new waiting count. The existing announcement names the release. A
first read and a repository change animate nothing, as today. With reduced
motion the ships swap at once and the new ship keeps a still highlight. At
harbour level the existing sail-in stays.

### D6. Art

At Town's normal zooms the harbour keeps today's art. At pier zoom the walked
lane switches to close-up art drawn at four art pixels per Town pixel: planked
deck and posts, the slipway's rails, a detailed lighthouse and mast, ships
with rigging, sails and the tag painted on the hull, and crates with their
state light. The pier's zoom settles where one art pixel covers whole screen
pixels.

### D7. States

All current states keep their rules and gain a place on the pier:

- **Stale read:** the lane fades, its lamp is unknown, the board and cards say
  out of date, and last-read ships and planks stay as old.
- **GitHub off or signed out:** the harbour has no lanes; the hut says
  `Closed · connect GitHub in Integrations` and offers **Connect GitHub**.
- **World stopped answering:** every running World reads stopped reporting
  without Open, and main's health is unknown.
- **No release yet:** still no lane or pier; the project stays in Board's
  Releases tab.
- **More projects than lanes:** the last lane keeps listing the rest; each
  name opens that project's pier.

### D8. Phone, keyboard and motion

On a phone the harbour is reached as today. A walked pier fills the screen's
width; station labels shorten to their first line, cards open as a sheet
from the bottom with the pier above, and boards keep 44 px targets. Tab
order on a pier: board, lighthouse, signal mast, slipway, crates, ships
newest first, Worlds board. Every station has an accessible name with its
state. Reduced motion stops the flag, bob and beam and uses D5's still swap.

### D9. One World object

The pier presents the existing Shipyard projection and the Warehouse's
existing open pull request projection; it adds no fact, read, store or
browser key. Which pier is walked is navigation, not World state.

## Risks / Trade-offs

- **Two places show releases.** Board's tab and Town's pier read the same
  projection; their wording must come from one model
  (`shipyardModel.ts`) so they cannot disagree.
- **Close-up art adds weight.** The pier art is painted once per lane and
  cached; it counts against the web asset budget and the Town frame budget.
- **Wide lanes on small phones.** A walked pier with six ships needs
  horizontal room; on narrow phones the second berth row may need panning.

## Open Questions

- Should the harbour master's card also link to Board's Releases tab for a
  list view?
