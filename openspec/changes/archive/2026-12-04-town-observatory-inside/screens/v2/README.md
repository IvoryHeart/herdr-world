# Observatory v2: design

A rethink of the observatory after the owner's third try of #1601: the dome
and the sky chart were not understood, and agents stood over the gauges.
Screens use synthetic data and assume the whole week is read (#1641).

## What you want to know when you walk in

1. Am I about to hit a limit?
2. When does it reset?
3. How fast am I burning it?
4. Which harness used the most this week? (Claude, Codex, and any other harness World reads)
5. Which work used the most this week?

The observatory answers these and nothing else. Two levels, each answering
one question at a glance:

| Level | Question | What it shows |
| --- | --- | --- |
| 1. **Limits** (opens here) | Questions 1–3: "Will you hit a limit?" | One board per harness, one bar per limit window |
| 2. **This week** (the plaque) | Questions 4–5: "What used it?" | Harness split, tokens per day, what used the most |

## 1. Limits

![Desktop: the Limits level](1-limits.png)

- **A board per harness** hangs on the hall wall: Claude's and Codex's here.
  It replaces the round gauge with its two rings.
- **Each board has one row per window** (5-hour limit, Week limit):
  - the name and a large "72% used";
  - a straight bar filled to the share used, with a white line where even
    use up to the reset would be now;
  - "Resets 01:30 (in 2 h 30 m)";
  - one verdict line: "Too fast: runs out about 23:58" (red), or "On pace:
    about 32% by the reset" (green). "Limit reached", "Too soon to tell" and
    "Out of date" keep today's verdicts.
- **Colour means pace only:** green is on pace, red runs out before the
  reset, and grey is unknown. Harness colour stays on the name plate's dot,
  so Claude's orange is never read as a warning.
- **One caption** under the building explains it: "Will you hit a limit? Bar:
  share of the limit used · white line: even use up to the reset · green on
  pace · red runs out before the reset".
- **Other harnesses.** A harness at work without a limits reading gets a
  narrow covered board: "World can't read Pi's limits", never 0%. A
  week-only reading shows only its Week row, with "5-hour limit not
  reported".
- **Agents** stand on the hall floor in front of their harness's board,
  never over a board.
  - Up to 4 per harness are shown (3 on a phone), then a "+5 more" plate, so
    the figures and plate always add up to the board's "9 at work".
  - They are the harness's agents at work, the ones spending that budget.
  - Pressing one opens its current run. "9 at work ›" opens the list.
- **Pressing a board** opens today's budget card: each host's reading, and
  the agents at work with their run.
- **Plaque** right of the tower: "This week's usage › 3.1 B tokens · 412 runs
  · busiest: #101". Pressing it, or anything on the tower, opens level 2.

## 2. This week

![Desktop: This week](2-week.png)

The tower grows into one brass-framed board. No stars, constellations or
log scales.

- **Which harness used it?** One bar split by harness, with its tokens and
  share (Claude 2.51 B · 80%, Codex 0.62 B · 20%). It has one segment per
  harness whose tokens World reads. A harness whose tokens are not read is
  named under the bar as "not read".
- **Tokens per day.** Seven stacked bars, split by harness, with each day's
  total on top and today outlined "today, so far". The scale is linear and
  starts at 0. Caption: "Each bar is one day's tokens, split by harness."
- **What used the most.** A ranked list with the top 7 rows, then "52 more
  items · 1.01 B" and "Show all ›".
  - Each row has its name, its tokens, its runs and a bar split by harness.
  - Grouped by Work (the default: a pull request, or a branch, or "Started
    by hand"), Agent, Project or Room.
- **Footer:** "✓ Every log this week read (Claude 1,048 · Codex 1,281)". If a
  read stops early, it says where in red: "Claude logs before Tue 14:01 not
  read".
- **Press a day bar or a row** to open its runs as a list card. Each run opens
  its run card, as today (item, role, tokens, calls, context, cost labelled
  reported, estimated or unknown, flags in words). "Table of every run" is
  the full list and the keyboard and screen-reader path.
- **Back to limits** and the location path (Town › Observatory › This week)
  step out.

## Phone

![Phone: Limits and This week](3-phone.png)

Same two levels, stacked. The boards sit one above the other in the hall,
and the agents stand on the floor below them. This week stacks the harness
bar, the day chart (weekday names only) and the top 5 rows. Cards are bottom
sheets.

## Legibility

- Numbers, names, verdicts and captions use World's sans text at 13.5 px or
  larger on a phone and 15 px or larger on desktop. The large percents are
  28–34 px.
- Pixel lettering stays only on painted plates and the plaque title. The
  pixel face made "5" read as "S" at small sizes.
- Text keeps its size on screen at the zoom the place opens at.

## Facts used

Everything comes from today's usage read:

- limit windows: used percent, reset, even-use percent, verdict, projected
  run-out time and projected percent;
- agents at work per harness;
- runs with harness, tokens, start, item, agent, project and room;
- how far back the logs were read.

There are no new sources of record. Two derivations move onto the service in
`shared/usageDerived.ts`, so that the CLI says the same:

- tokens per day per harness for the seven days (summed from the runs, by
  the day each run began; unknown is never shown as 0);
- each harness's tokens for the week and its share.

Not proposed: a line of how a limit filled over time. It would need World to
keep past limit readings, which is a new stored fact. The verdict and
run-out time answer "how fast" without it.

## For the 3D view (World view, screen 9)

The place model is two boards: limit boards (harness → windows → bar, reset
and verdict) and the week board (harness split, day bars, ranked rows). Both
are flat panels with text, so the World view draws the same panels on its
observatory's walls and tower. No metaphor needs a 3D version.

## Many harnesses

World supports about 18 harnesses. Today only Claude and Codex publish limits,
World reads tokens for Claude, Codex, Pi and Gemini, and for every other
harness World has only its own measures: time at work and runs. The screens
below show 9 harnesses used this week and 9 not used.

### Limits

![Desktop: Limits with 9 harnesses](4-limits-many.png)

- **Who appears.** A harness appears if it has agents at work, a limits
  reading, or runs this week. The others are only counted: "9 not used this
  week ›" opens a card that names them.
- **Full boards are for harnesses with a limits reading.** They are ordered
  most urgent first (limit reached, runs out early, out of date, on pace),
  then by most at work.
- **The hall has 3 board places on desktop and 2 on a phone.** If any harness
  in use has no limits reading, the last place is the **Other harnesses**
  board. So a desktop shows up to 2 full boards plus Other harnesses (3 full
  boards when there is no other), and a phone shows 1 plus Other harnesses.
- **Other harnesses** is one board of compact rows:
  - a harness with a limits reading that did not get a full board comes
    first, as a row with its verdict and two small bars (5 h and week) with
    the even-use line and the percent (Codex, on the phone);
  - then the harnesses with tokens but no limits (Pi, Gemini): "170 M tokens
    this week · no limits reader". They never get a covered gauge or 0%.
    Pressing the row opens its card: the agents at work, the week's tokens and
    runs, and "World has no limits reader for Pi";
  - then the harnesses with neither (Kimi, Antigravity): "12 h at work ·
    tokens not read";
  - rows are ranked by agents at work, then by the week's tokens or time;
  - the board shows the rows that fit (4 on desktop, 4 on a phone), then
    "+3 more used this week · 9 not used ›", which opens the full list.
- **Agents.** Each board, Other harnesses included, has up to 4 figures in
  front of it (3 on a phone), then a "+N" plate. The figures and the plate
  always add up to the board's count at work. The figures in front of Other
  harnesses follow its row order.

### This week

![Desktop: This week with 4 token harnesses](5-week-many.png)

- **A measure switch: Tokens (the default) or Time at work.** Tokens covers
  the harnesses whose tokens World reads, and a line under the bar names the
  ones not read. Time at work covers every harness, because it is World's
  own measure.
- **Top 4 plus Other.** The 4 harnesses with the most of the measure keep
  their colour, and the rest join a hatched grey **Other (N)**.
  - The same 4 and Other are used everywhere on the level: the split bar,
    the day stacks (rank order, largest at the bottom) and the row bars.
  - A legend under the split bar gives each one's value and share. Pressing
    Other lists its harnesses.
- Harness colours come from World's one harness-colour mapping, never from
  the view.

![Phone: one full board plus Other harnesses; This week by Time at work, top 4 plus Other (5)](6-phone-many.png)

### Facts

- **Time at work per harness per day**, and each harness's share. These are
  derived on the service from World's own run spans, so the CLI says the same.
- **Which supported harnesses were not used this week.** This uses the
  service's harness list.

No new source is read.
