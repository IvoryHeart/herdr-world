## Context

Today the observatory is a Town building with a DOM sign (5 h and week per
harness, an at-work badge, a lit tower window per agent at work). Pressing it
opens the Usage lens in the shared place window (`town-place-windows`), with
four tabs: Budget, Runs at once, Tokens and Breakdown. Everything reads one
RPC, `world.usage.analytics`, and nothing in it writes. Agent peeks open the
Tokens tab; a resident's usage line in Apartments opens Breakdown filtered to
that agent. The town center's **Buildings** ring opens what the building
opens.

This change keeps those facts and their sources and moves the reading into
the building, in Town. A prototype with synthetic data shaped the first
design; its screens are below. The dome and the sky chart were not
understood when tried, so v2 (D9, `screens/v2/README.md`) replaces them
with Limits and This week; D2, D3 and D7's stars are kept as history. The prototype's exteriors are stand-ins: the real
exterior keeps today's art.

| Screen | What it shows |
| --- | --- |
| ![The dome: gauges for Claude and Codex, a covered gauge for Pi, agents at work by their gauges, tags under the building](screens/1-dome.webp) | 1. The dome, level 1 |
| ![The Codex budget card: 5 h and week bars with the even-use tick, reset times, verdicts and the run at work](screens/2-budget-card.webp) | 2. A budget card |
| ![The sky chart: stars across seven days, a fixer-round line, running agents pulsing, the runs-at-once skyline](screens/3-sky-chart.webp) | 3. The sky chart, level 2, by day |
| ![The sky chart at night grouped by agent into labelled constellations with tokens and cost](screens/4-sky-by-agent.webp) | 4. Stars grouped by agent |
| ![The dome on a phone, filling the width with compact gauge tags](screens/5-phone-dome.webp) | 5. Phone |

## Goals / Non-Goals

**Goals:** read the budget at a glance in Town; see who is using it now;
see the week's runs, flagged runs and fixer rounds without tabs; keep every
fact the Usage lens shows; derive each fact once on the service.

**Non-goals:** new usage sources, a range picker beyond today and seven
days, any write, any change to the exterior art or the sign. Where the lot
stands is Town's layout's (the University, change `agent-university`, moves
it right).

## Decisions

### D1. Open in place, two levels

The observatory opens in place: its levels, dimming, way out and keyboard
controls are the Town requirement *Places that open in place* (change
`agent-university`). This design says only what its levels hold.

- **Entry points.** The building, its sign and the town center's
  Buildings → Observatory open it on Limits; an agent's usage line and a
  resident's usage line open it on This week by Agent (D4, D9).
- **First level: Limits** (D9), behind the faded front wall.
- **Second level: This week** (D9). The plaque right of the tower, or the
  tower, grows it upward into one brass-framed board above the building.
- **Location path:** Town › Observatory › Limits / This week.
- The observatory leaves the place window frame of `town-place-windows`, and
  the Usage lens is retired once every entry point in D4 opens the
  observatory.

### D2. The dome (level 1)

- **One gauge per harness that has agents at work or a limits reading.**
  The inner ring is the 5-hour window and the outer ring the week. Each ring
  fills to the percent used in the harness colour, orange when the pace is
  early, red under 15% left; a white tick marks where even use would be
  now. The dial's numerals (0, 100) are painted; the 5 h percent (large),
  the week percent and the next reset are text over the dial. A painted
  plate above it carries the harness's name as text.
- **A covered gauge** for a harness at work with no reading: "no reading",
  and on its tag why (World has no limits reader for this harness, or none
  was seen on this host), never 0%. A reading that is too old stays on its
  gauge dimmed "out of date", as on the sign, with the pace unknown.
- **Tags under the building** (DOM, the keyboard targets): the harness, each
  window's "x% used · resets HH:MM", and the pace from D5 in the Usage
  lens's words. Pressing a tag
  or gauge opens the **budget card**: both windows as bars with the even-use
  tick, reset times, verdicts, "Seen N min ago · source", and the agents at
  work with their run (item, tokens, context %).
- **Agents at work** stand by their harness's gauge as close-up characters
  (Town requirement *Town close-up agents*). Pressing one opens its current
  run card.
- Multi-host: as today, each gauge shows the current host reading with the
  least left; the budget card lists each host's reading.

### D3. The sky chart (level 2)

- **Stars.** Each run of the last seven UTC days is a star. Across is when it
  ran (7 days, today at the right); height and size are its tokens on a log
  scale; colour is its role, as read from its first prompt (worker, fixer,
  reviewer, checker, scout, or unknown); a ring marks a run with a calls or
  context flag (D5); a line joins fixer rounds on one item; running agents
  pulse. A harness whose tokens are not read still shows its runs as small
  hollow stars at the bottom band, labelled "tokens and cost not available
  for this harness".
- **Stars by** Day (default), Agent, Project or Room regroups the stars into
  constellations, each with a label (name, tokens, cost). Pressing a label
  opens its card: at work, waiting on you, tokens, cost, PRs opened and
  merged, and its heaviest runs.
- **Horizon.** A skyline along the base shows, per hour of the last 24
  hours, the most runs going at the same moment, stacked into building
  (worker, fixer), reviewing and checking (reviewer, checker) and other or
  no crew role, with a harness switch and −24 h, −12 h and now marks.
- **Cards.** **Table** gives the current grouping as rows (the text
  alternative to the stars, and the screen-reader path), plus the top
  items by tokens. **By role** gives runs, tokens, typical run and typical
  calls per role. **What World can read** gives the per-harness table in D6.
  Pressing a star opens its run card (item, role, agent, harness, project,
  when, tokens, calls, context %, cost labelled reported, estimated or
  unknown, and its flags in words).

### D4. Mapping from the Usage lens

| Usage lens today | In the observatory |
| --- | --- |
| Budget | Dome gauges, tags and budget cards |
| Runs at once | The horizon skyline |
| Tokens: running now, heaviest, by role, by item | Pulsing and labelled stars, run cards, By role card, Table's top items |
| Breakdown by agent, project, room, day | Stars by, constellation cards, Table |
| What World can read | The same card |
| Agent peek usage line → Tokens | Opens the sky chart with that agent's stars by Agent and its run card |
| Resident line → Breakdown for that agent | Opens the sky chart by Agent with that agent's card |

### D5. Facts derived once

The Usage lens derives these facts in the browser today
(`web/src/world/usage/usageModel.ts` and the Budget tab in `UsageLens.tsx`).
They move into the shared usage read so every view and the CLI that shows
them agree:

- **Pace** per limit window: where even use would be now, and one verdict:
  reached, early (with the projected run-out time), on track, unused (with
  the projected unused percent, under 80% used by the reset), too soon (the
  window's first tenth) or unknown (a reading too old, or no reset time).
- **Run item and fixer round**: a run's item (its validated pull request,
  else its branch, else none) and, for a fixer, its round on that item.
- **Run flags**: a fixer's second or later round on one item; calls at
  least three times the typical run of the same role and harness (and at
  least 20); context at least 80% full.
- **Runs at once** per harness per hour over the last 24 hours: the most
  runs going at the same moment in that hour, split into building,
  reviewing and checking, and other or no crew role.
- **How far back the logs were read**, per harness: logs read, the
  window's logs left unread, the time before which they were left unread
  (every log after it was read) and whether the walk listed every log. The
  reader's bounds stay as they are (`docs/usage.md`); the chart, its key
  and the CLI say plainly where the read stops instead of showing a
  quiet week.

### D6. Per harness

From the usage reader seam (`shared/usageHarnesses.ts`). Every harness also
gets World's own measurement: time at work, waiting on you, and its runs.

| Harness | Tokens | Limits | Cost |
| --- | --- | --- | --- |
| claude | session log | status line tap, and refusals in its session log | estimated |
| codex | session log | session log | estimated |
| pi | session log | none (Other harnesses row) | reported where its log records it, else estimated |
| gemini | session log | none (Other harnesses row) | estimated |
| any other (agy, kimi, grok, omp, muse and others Herdr detects) | not read: World's own time only | none (Other harnesses row) | unknown |

Estimated cost needs the model in the local price table; otherwise it is
unknown, never zero.

### D7. Phone, motion, access

On a phone the dome fills the width, gauge tags show the harness and the
5 h percent, and cards are sheets. Reduced motion, beyond what *Places that
open in place* asks: stars do not twinkle or pulse, and running stars get a
still ring. Gauges, constellation labels and labelled stars are among the
focusable controls; the Table card lists every star's data, so no fact is
reachable only by pointing at a star.

### D8. Art

The exterior keeps today's art. The dome room, tower chamber, telescope and
gauges are close-up art per the style guide's "Town art at every zoom"
(#1534): drawn at four art pixels per Town pixel, never enlarged Town art.
The sky's stars and grid are drawn crisp at screen resolution. Names,
counts, percents, times and actions are text over the art. Agents inside
are close-up characters (`town-closeup-agents`), which this design may draw
larger to suit the dome.

### D9. v2: Limits and This week

The design and its screens are `screens/v2/README.md`; it answers "Will you
hit a limit?" on the first level and "What used it?" on the second.

- **Limits.** One board per harness with a limits reading on the hall wall,
  a row per window: "72% used", a straight bar with a white even-use line,
  "Resets 01:30 (in 2 h 30 m)" and the verdict. Colour is pace only; the
  harness colour is the name plate's dot. A stale board is dimmed.
- **Who appears.** A harness with agents at work, a limits reading or runs
  this week; the unused ones are counted. 3 board places on desktop and 2
  on a phone, most urgent first; Other harnesses takes the last place when
  a harness in use has no limits reading. Its rows: limit harnesses without
  a board (verdict and two small bars), then tokens but no limits, then
  time only. No gauge, bar or 0% without a limits reading.
- **Agents** stand on the floor in front of their board, up to 4 (3 on a
  phone) and a "+N more" plate; a board opens its budget card.
- **This week.** A Tokens / Time at work split bar with the top 4 harnesses
  and a hatched Other (N), the same everywhere on the level; seven stacked
  day bars, linear from 0; What used the most by Work, Agent, Project or
  Room, every row; the logs-read footer. Day bars and rows open
  runs-list cards; Table of every run is the keyboard and screen-reader
  path.
- **Facts.** Per-day tokens and time at work per harness, each harness's
  week share and the unused harnesses are derived on the service
  (`shared/usageRunGroups.ts`) and printed by the CLI.
- **Text** is World's sans at 15 px or larger (13.5 px on a phone); pixel
  lettering only on plates and the plaque title.
- **Code.** `TownObservatoryInside.tsx` places the level's controls and
  labels; `TownObservatoryBoards.tsx` draws the boards; the layout and
  words are `townObservatoryInsideModel.ts`. The rare states are
  `?usageFixture=busy|stale|reached|empty|many` (synthetic, testing only).

### D10. Panels scroll inside the place

With many harnesses the boards and lists hold more than their boxes. They
scroll instead of cutting rows off or squeezing them, and the scrolling is
built once in the shared in-place frame so every place with a lot of data
(Library, Warehouse and others) uses the same thing:
`web/src/world/town/TownInPlaceScroll.tsx`.

- **Its own bar.** The browser's bar is hidden and the panel draws its own
  track and thumb, so it shows on phones and overlay-scrollbar desktops and
  scales with a board drawn in design pixels. It is themed by
  `--scroll-thumb`, `--scroll-track` and `--scroll-bar` (the observatory's
  is brass on navy, 12 design pixels wide). It shows only while the content
  is taller than the panel; the thumb drags, the track pages.
- **Stays in the place.** Town's camera takes the wheel and drags only on
  its canvas, so a panel that scrolls takes them itself (`pointer-events`
  on, `overscroll-behavior: contain`, `touch-action: pan-y`): at either end
  the scroll stops and Town neither zooms nor steps out. A panel whose
  content fits takes no presses, so Town's zoom works through it. While it
  scrolls the panel is a named region in the tab order, so arrows, Page
  Up/Down, Home and End scroll it; tabbing to a row inside scrolls it into
  view.
- **Where it is used.** Every card and phone sheet body (the frame keeps its
  head; the places' own `overflow: auto` is gone). The observatory wraps a
  full board's windows, Other harnesses' rows (every row, no "+N more") and
  What used the most (every row, no "N more items"; on a phone the whole
  This week board scrolls).
- **How another place adopts it.** Wrap the board or list in
  `<TownInPlaceScroll label="…">` inside its label or control, give the
  wrapper a height (`height: 100%` or `flex: 1 1 auto` in a flex column;
  it has `min-height: 0`), and set the theme variables on the place.
  Cards need nothing.

## Storage

No new persisted data. The chosen grouping and the Tokens / Time at work
switch are per-browser presentation and are not stored.

## Risks / Trade-offs

- This week's board over the lots behind hides them while open; Town is
  dimmed and the camera is on the board, so this is accepted.
- Only the top 4 harnesses keep their colour; the rest share Other (N),
  whose legend entry lists them.
- The active changes `town-place-windows` and `town-phone-civic-buildings`
  list the observatory among the places that open the place window; building
  this change updates them (task 3.1).

## Open Questions

None blocking.
