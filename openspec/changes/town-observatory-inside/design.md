## Context

Today the observatory is a Town building with a DOM sign (5 h and week per
harness, an at-work badge, a lit tower window per agent at work). Pressing it
opens the Usage lens in the shared place window (`town-place-windows`), with
four tabs: Budget, Runs at once, Tokens and Breakdown. Everything reads one
RPC, `world.usage.analytics`, and nothing in it writes. Agent peeks open the
Tokens tab; a resident's usage line in Apartments opens Breakdown filtered to
that agent.

This change keeps those facts and their sources and moves the reading into
the building, in Town. A prototype with synthetic data shaped the design;
its screens are below. The prototype's exteriors are stand-ins: the real
exterior stays as it is today.

| Screen | What it shows |
| --- | --- |
| ![The dome: gauges for Claude and Codex, a covered gauge for Pi, agents at work by their gauges, tags under the building](screens/1-dome.webp) | 1. The dome, level 1 |
| ![The Codex budget card: 5 h and week bars with the even-use tick, reset times, verdicts and the run at work](screens/2-budget-card.webp) | 2. A budget card |
| ![The sky chart: stars across seven days, a fixer-round line, running agents pulsing, the runs-at-once skyline](screens/3-sky-chart.webp) | 3. The sky chart, level 2, by day |
| ![The sky chart at night grouped by agent into labelled constellations with tokens and cost](screens/4-sky-by-agent.webp) | 4. Stars grouped by agent |
| ![The dome on a phone, filling the width with compact gauge tags](screens/5-phone-dome.webp) | 5. Phone |

## Goals / Non-Goals

**Goals:** read the budget at a glance in Town; see who is using it now;
see the week's runs, heavy runs and fixer rounds without tabs; keep every
fact the Usage lens shows; derive each fact once on the service.

**Non-goals:** new usage sources, a range picker beyond today and seven
days, any write, any change to the exterior, sign or lot.

## Decisions

### D1. Open in place, two levels

Pressing the building, its sign, the town center's Buildings → Observatory
or the Town search result settles the camera on the observatory at dome
zoom. The front wall fades and the rest of Town dims; the building does not
grow. **Open the sky chart** (a plaque beside the dome, and the telescope)
grows the dome upward into a half-disc planetarium above the building, over
the lots behind it. Back, Escape and the location path (Town › Observatory ›
The dome › The sky chart) step out one level at a time. The observatory
leaves the place window frame of `town-place-windows`, and the Usage lens is
retired once every entry point in D4 opens the observatory.

### D2. The dome (level 1)

- **One gauge per harness that has agents at work or a limits reading.**
  The inner ring is the 5-hour window and the outer ring the week. Each ring
  fills to the percent used in the harness colour, orange when the verdict
  is early, red under 15% left; a white tick marks where even use would be
  now. The dial carries painted numerals (0, 100), the 5 h percent large, the
  week percent and the next reset. A name plate sits above it.
- **A covered gauge** for a harness at work with no reading: "no reading",
  and on its tag why (no limits reader for this harness, missing on this
  host, or stale), never 0%.
- **Tags under the building** (DOM, the keyboard targets): the harness, each
  window's "x% used · resets HH:MM", and the verdict from D5. Pressing a tag
  or gauge opens the **budget card**: both windows as bars with the even-use
  tick, reset times, verdicts, "Seen N min ago · source", and the agents at
  work with their run (item, tokens, context %).
- **Agents at work** stand by their harness's gauge in the close-up agent
  art. Pressing one opens its current run card.
- Multi-host: as today, each gauge shows the current host reading with the
  least left; the budget card lists each host's reading.

### D3. The sky chart (level 2)

- **Stars.** Each run of the last seven UTC days is a star. Across is when it
  ran (7 days, today at the right); height and size are its tokens on a log
  scale; colour is its role from the fixed vocabulary (building, fixing,
  reviewing, checking, other); a ring marks a heavy run (D5); a line joins
  fixer rounds on one item; running agents pulse. A harness whose tokens are
  not read still shows its runs as small hollow stars at the bottom band,
  labelled "tokens not available".
- **Stars by** Day (default), Agent, Project or Room regroups the stars into
  constellations, each with a label (name, tokens, cost). Pressing a label
  opens its card: at work, waiting on you, tokens, cost, PRs opened and
  merged, and its heaviest runs.
- **Horizon.** A skyline along the base shows runs at once per hour over the
  last 24 hours, stacked by building, reviewing and other, with a harness
  switch and −24 h, −12 h and now marks.
- **Cards.** **Table** gives the current grouping as rows (the text
  alternative to the stars, and the screen-reader path), plus the top
  items by tokens. **By role** gives runs, tokens, typical run and typical
  calls per role. **What World can read** gives the per-harness table in D6.
  Pressing a star opens its run card (item, role, agent, harness, project,
  when, tokens, calls, context %, cost labelled reported, estimated or
  unknown, flags).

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

The Usage lens derives three facts in the browser today
(`web/src/world/usage/usageModel.ts`). They move into the shared usage read
so the observatory, the Board's fuel row, the phone chip and the CLI agree:

- **Pace verdict** per fresh window: the even-use point now, and one of
  reached, early (with the projected run-out time), on track, unused (with
  the projected unused percent), too soon to tell or unknown.
- **Heavy-run flags**: calls a multiple of a typical run of that role, and
  context nearly full.
- **Runs at once** per harness per hour over the last 24 hours, by role
  group.

### D6. Per harness

| Harness | Tokens | Limits | Cost |
| --- | --- | --- | --- |
| claude | session log | status line tap | reported |
| codex | session log | session log | estimated |
| pi | session log | none (covered gauge) | estimated where priced |
| agy | gemini reader, if it reads agy logs (checked in task 1.2) | none | estimated where priced |
| kimi, grok, omp, muse | not read: World's own time only | none | unknown |

### D7. Phone, motion, access

On a phone the dome fills the width, gauge tags show the harness and the
5 h percent, and cards are sheets. Reduced motion: the dome and sky appear
without growing, stars do not twinkle or pulse (running stars get a still
ring), and the camera jumps. Every gauge, constellation label, labelled star
and control is a focusable DOM control with an accessible name; the Table
card lists every star's data.

### D8. Art

The exterior keeps today's art. The dome room, tower chamber, gauges and sky
are close-up art per the style guide's "Town art at every zoom" (#1534);
the sky's stars, grid and labels are drawn crisp at screen resolution.
Agents up close use the shared close-up agent (`town-closeup-agents`).

## Storage

No new persisted data. The chosen grouping and harness switch are
per-browser presentation and are not stored.

## Risks / Trade-offs

- A planetarium over the lots behind hides them while open; Town is dimmed
  and the camera is on the sky, so this is accepted.
- Stars are dense on a busy week; the Table card is the complete list, and
  labels show only running and flagged stars by day.

## Open Questions

None blocking.
