## Context

Town's harbour (world-shipyard, `Town and Board presentation`) draws one
shipping lane per open project's repository with a release: a pier with its
name board, a slipway hull counting waiting changes, up to three moored ships
for releases, a green pennant for a running World and a lighthouse for main's
checks. A name board, a hull or a ship card's **All releases** opens that
project in the Work lens's Releases tab, in the place window; a ship opens
its release's card in Town. The tab has four sections: main's checks with
workflow runs, waiting changes, shipped releases and running Worlds.

This change opens the harbour in place, inside Town, by the Town requirement
*Places that open in place* (change `agent-university`), with close-up art at
the zoom it is seen (style guide section "Town art at every zoom").

The screens below come from a prototype with synthetic data. Its Town
buildings are stand-ins; the real harbour, lanes and sign stay as they are.
Where a screen and a decision differ, the decision holds: the prototype's
location path has an extra `The harbour` or `Pier` segment (D1), its board
lines put main's state first (D2), its **Watch a release ship** button is a
prototype control for D5, its walked pier widens and pushes the next lane
down instead of growing upward (D1), and its `acme/lantern-cli` lane has no
release, which gets no lane (D7).

| Screen | Shows |
| --- | --- |
| ![The harbour opened: four piers with full boards and Walk the pier, the harbour master hut, Another repository…](screens/1-harbour.webp) | D1, D2: the harbour opened in place |
| ![acme/world's pier walked: slipway hull with planks, crates on the quay, ships with tags, signal mast, lighthouse and station labels](screens/2-pier.webp) | D3, D4: a pier walked |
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
own design, including a repository filter.

## Decisions

### D1. The harbour opens in place

Pressing the Shipyard sign or the harbour's sea opens the harbour at its first
level; pressing a lane's name board, next-release hull or a ship opens that
lane's pier, the second level. Levels, dimming, the way out and keyboard
controls are those of *Places that open in place*. What is the harbour's own:

- **No wall to fade.** The harbour has no building: its first level is the
  open harbour itself, and nothing grows.
- **The second level grows the pier upward.** The walked pier is the
  harbour's building: it keeps its lowest berth row where it lies and grows
  upward over the sea, covering the sign and the lanes above it while it is
  open; stepping out folds it back and every lane shows again as it was. It
  grows by at most the rows the first lane has above it (the sign's rows,
  `TOWN_LANE_TOP` in `townHarbourLot.ts`), so every pier's growth stays on the
  sea, which runs the map's whole height, and never covers Town's lots or
  streets.
- **Dimming spares the sea.** The rest of Town dims; the sea and its lanes stay
  undimmed.
- **Location path:** `Town › Shipyard` at the harbour, `Town › Shipyard ›
  acme/world` on a walked pier.

Town no longer opens the Releases tab; Board keeps it.

### D2. Level 1: the harbour

Each pier's compact name board becomes a full board at the pier head: the
repository with a dot for main's state, the Shipyard model's sign line for
that lane (`shipyardSignText`, for example `v0.3.7 · 4 waiting · main
passing`, starting `Out of date ·` when stale) and the action **Walk the
pier**. A stale lane keeps its fade. Ship tags show under the first three
ships. The harbour master hut on the promenade shows the last read time and
opens a card with the existing explicit refresh, **Read GitHub again**.
**Another repository…** sits after the last lane and opens the existing
owner/repository field and its validation message; the typed repository gets
its lane once its read lists a release, as today.

### D3. Level 2: walking the pier

The walked pier grows upward (D1) to show two rows of berths and the
stations above the deck; the lanes it covers return when it folds back.

Stations, each a button with a label; the words are the Shipyard model's
(`shipyardModel.ts`), shared with the Releases tab:

| Station | Means | Shows |
| --- | --- | --- |
| Lighthouse | main's checks | lamp green passing, red flashing failing, a turning beam while running, grey unknown, as today; label `main passing · head 3f9c2ab · 3 workflow runs` |
| Signal mast | one lamp per workflow run on main's head | lamp colour per run, from the runs the read holds (the existing workflow limit), with `+N` beyond what fits |
| Slipway hull | merged pull requests waiting to ship | one plank per proven waiting pull request, full at five; label `4 waiting since v0.3.7 · 23 commits on main`, `200+ waiting`, `no release yet`, or `unknown` with the model's reason when evidence is incomplete, never a complete count |
| Ships | published releases | up to six, newest first (three at level 1); tag as a text label on the hull; prerelease hull orange; green pennant while a fresh local World runs that version |
| Worlds board | Worlds on this computer | the model's count (`2 running`, `1 running, 1 stopped reporting`) and each World's port; stopped-reporting Worlds listed without Open |
| Crates on the quay | the Warehouse's open pull requests in this repository | the count of the Warehouse's parcels for this repository, from the Warehouse's own model (`townWarehouseModel.ts`); pressing opens what the Warehouse building opens |

### D4. Cards

Cards are pinned to the station that opened them and stay navigation only.
The crates open no card of their own (D3).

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
lane switches to close-up art drawn at four art pixels per Town pixel, never
enlarged harbour art: planked deck and posts, the slipway's rails, a detailed
lighthouse and mast, ships with rigging and sails, and crates with their
state light. A walked pier settles where one art pixel covers a whole number
of Town's canvas pixels when that zoom is within the view's allowed range;
while moving, and when no such zoom fits, the art is smoothed as it shrinks.
Names, tags, counts and actions are text labels and buttons over the art;
painted hulls and signs may carry short pixel lettering as decoration only.
The harbour draws no agents.

### D7. States

All current states keep their rules and gain a place on the pier:

- **Stale read:** the lane fades, its lamp is unknown, the board and cards say
  out of date, and last-read ships and planks stay as old.
- **GitHub off or signed out:** the harbour has no lanes; the hut shows the
  model's sign line (`Closed · GitHub source is off` or `Closed · connect
  GitHub in Integrations`) and opens Integrations in the place window
  (`places/IntegrationsWindow.tsx`, shared with the World view).
- **World stopped answering:** every running World reads stopped reporting
  without Open, and main's health is unknown.
- **No release yet:** still no lane or pier; the project stays in Board's
  Releases tab.
- **More projects than lanes:** the last lane keeps listing the rest; each
  name opens that project's pier.

### D8. Phone, keyboard and motion

On a phone the harbour is reached as today. Opened, it is framed at its
width from its sign (the rest is panned to), and each lane's full board lies
over its lane and wraps, so it reads whole. A walked pier fills the screen's
width; station labels shorten to their first line, cards open as a sheet
from the bottom with the pier above, and every board, station and ship takes
presses over its own cell of at least 44 px a side (`townPierHits`), its art
inside, down to a 360 px wide phone, whose pier fills its width less Town's
insets and the camera's settle margin. On a wider screen a board stands past its pier's head and grows to its
words. Tab
order on a pier: board, lighthouse, signal mast, slipway, crates, ships
newest first, Worlds board. Every station has an accessible name with its
state. Reduced motion stops the flag, bob and beam and uses D5's still swap.

### D9. One World object

The pier presents the existing Shipyard projection and the Warehouse's
existing open pull request projection; it adds no fact, read, store or
browser key. The level open, which pier is walked and open cards are
per-browser presentation, as *Places that open in place* requires.

## Risks / Trade-offs

- **Two places show releases.** Board's tab and Town's pier read the same
  projection; their wording must come from one model
  (`shipyardModel.ts`) so they cannot disagree.
- **Close-up art adds weight.** The pier art is painted once per lane and
  cached; it counts against the web asset budget and the Town frame budget.
- **A walked pier hides the lanes above it.** Their state stays on the
  harbour's first level and in Board's Releases tab; one step out shows them.
- **Wide piers on small phones.** A walked pier with six ships needs
  horizontal room; on narrow phones the second berth row may need panning.

## Open Questions

- Should the harbour master's card also link to Board's Releases tab for a
  list view?
- Should the Warehouse gain a repository filter, so the crates open it
  narrowed to their repository? That belongs to the Warehouse's own design.
