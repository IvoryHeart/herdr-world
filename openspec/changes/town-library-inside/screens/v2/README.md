# Library v2: design

A redesign of the Library inside Town (PR #1609), after the build was
put on hold because text was hard to read and the long stack of shelves said
little. Design only: no code changes until it is approved. The screens use
synthetic data ("Example host", web-app, docs-site, opencode-app).

## The questions it answers

1. **What does each agent actually load?** Its instructions, rules and memory,
   and which load at start or only when needed.
2. **What is wrong, and how do I fix it?** A project with no instructions, an
   empty or hidden file, a missing file, files not changed in a long time.
3. **What did agents make, and where is it?**
4. **Where is the thing I remember?** Search files, agents and made things.

Reading and editing one file stays as today (the book card).

## Two levels

### 1. Library hall (opens here): questions 1–4 at a glance

![Desktop: Library hall](1-hall.png)

- **One bookcase per shelf group:** Yours, then up to 3 projects (most recent
  activity first), then a **More projects** case with its count when there are
  more. Nothing else is shelved, and the hall never scrolls.
- **A bookcase shows its files:** one book per file. Bright and tall: loads
  at start. Pale and short: loads when needed. Lying flat and grey: empty or
  hidden, so skipped. A grey top: not changed in 30 days. A dashed empty case
  with "+": the project has no files of that kind yet. A legend under the
  hall says so in words.
- **Plaques under each bookcase** are solid cards with real text: name, file
  and agent counts, and one amber line when something needs a look ("2 to look
  at", "16 agents: only yours"). No text sits on the shelf art.
- **Agents sit at a table under their project's bookcase:** at most 3 per
  table on desktop (2 on a phone) and at most 4 tables, so at most 12. The
  rest are a "+14" plate at the table's end. Yours has no table: every agent
  of a harness reads it.
- **Name tags** sit in a strip under the hall, one line per seated agent, in
  its project's column: name and three numbers (instructions · rules ·
  memory). A caption above the strip says what the numbers are. The numbers
  are amber when the agent is affected by something in Needs a look. Under
  the tags, "+14 more · search" opens the agents list with search ready.
- **The docked card** opens on **Needs a look**: one plain sentence per item
  and one action (Create…, Open, Show). Below it, **Made by agents**: the
  newest 3 and "All 5 made things ›".

### 2. A shelf (Yours or one project): question 1 in depth, and the fixes

![Desktop: web-app, web-builder chosen](2-shelf.png)

- **One storey, framed whole:** one bookcase per source of that project
  (CLAUDE.md, AGENTS.md, CLAUDE.local.md, .claude/rules, memory, subagent
  memory), each with a solid plaque: kind, name and a short state line.
  A missing source is a dashed case.
- **The project's agents sit at one table:** up to 6 (4 on a phone), then a
  "+11" plate. The chosen agent has a gold outline and a gold tag.
- **The docked card is What it reads** for the chosen agent: an agent picker
  ("All 17 ▾" opens the full list with search), totals (at start, when
  needed, skipped, missing), then every file it would load, grouped: From
  Yours, Instructions, Rules, Memory, Subagent memory. Each row has a state
  chip in words ("At start", "When needed", "Hidden by CLAUDE.md", "Empty:
  skipped", "No file yet" + Create) and its age ("40 d · old" past 30 days).
  The chosen agent's books are lit with a gold mark; the others are dimmed.
- With no agent chosen (opened from a bookcase), the card lists the shelf's
  files with who reads them, as the shelf card does today.
- Pressing a file opens the book card in the same docked card, with Back.
- The path reads **Town › Library › web-app ▾**: its menu switches shelves
  without stepping out. **Library hall**, Back or Escape steps down.

### Phone

![Phone: Library hall, and web-app with web-builder chosen](3-phone.png)

The art is a strip across the top; everything else is a bottom sheet. In the
hall the sheet lists Needs a look (2 shown, then "2 more"), then **Shelves**,
one row per bookcase plus Made by agents. A shelf shows its storey strip and
What it reads.

## What pressing does

| Press | Goes to |
| --- | --- |
| The building or sign (zoomed out) | The hall, search focused (as today) |
| A bookcase or its plaque | That shelf, no agent chosen |
| An agent, its seat or its tag | Its project's shelf, that agent chosen |
| "+N" plate or "+N more · search" | The agents list with search ready (as today) |
| A Needs a look row | Its shelf with the file's row marked; Create… and Open act at once |
| Made by agents board or plaque | The made-things list; an item opens its reader card (as today) |
| A file row | The book card (Edit, Save, Delete, Load latest as today) |
| Typing in search | After two characters: results in the docked card, grouped Agents, Files, Made things; matching books glow |

Keyboard order: search, bar buttons, the docked card (Needs a look or What it
reads), bookcases, agents. Under reduced motion nothing glows in a loop.

## Facts

Every fact comes from the memory catalog, the reading lists, Past readers
and the made-things list World publishes today. One new **service
derivation**, no new source:

- **Needs a look** (in `shared/memoryReaders.ts`, derived on the service and
  printed by the CLI's memory list): projects whose live agents load no
  project instruction file; empty files; files hidden for a harness and what
  hides them; refused files or sources; the count of files not changed in
  30 days; agents whose harness World has no memory reader for. Each item
  names its project, files and the agents affected.
- The per-agent **missing** total counts sources its harness would read that
  have no file yet. It comes from the same catalog.

"Old" is by date only, as today; the caption says so. Bookcases, file names and
load states come from the catalog for every harness with a memory adapter;
the screens show Claude, Codex and OpenCode only as examples, and nothing in
the design is specific to them.

## Spec delta (replaces the town delta's Library levels: D1, D3, D5, D6, D11)

> **Requirement: Town Library opens in place.** The Library SHALL open in
> place with the **Library hall** as its first level and **a shelf** (Yours
> or one project) as its second. It SHALL NOT grow floors upward.
>
> - The hall SHALL show one bookcase for Yours and one for each of at most 3
>   projects, by latest activity, then a More projects case with its count.
>   Each bookcase SHALL draw one book per file, its load state shown by its
>   form (tall, short, lying flat, grey top), and a dashed empty case where a
>   source has no file. A legend SHALL say what each form means.
> - Every label, count and caption SHALL be real text on an opaque card,
>   never over shelf or floor art, and readable at the zoom the place opens
>   at on desktop and phone.
> - Agents SHALL sit at their project's table under its bookcase: at most 3
>   per table on desktop and 2 on a phone, at most 4 tables, with a "+N"
>   plate so the seated agents and the plates add up to the project's agents.
>   Each seated agent SHALL have one tag with its name and its instructions,
>   rules and memory counts.
> - The hall's card SHALL open on **Needs a look**, derived on the service,
>   each item in one sentence with one action, then the newest made things.
> - A shelf SHALL show one storey with one bookcase per source of its project
>   (subagent memory included), the project's agents at one table (at most 6,
>   4 on a phone, then "+N"), and a card with **What it reads** for the
>   chosen agent, or the shelf's files and readers when none is chosen. The
>   chosen agent's books SHALL be marked and the rest dimmed.
> - On a phone the art SHALL be a strip at the top and the cards a bottom
>   sheet; the hall's sheet SHALL list Needs a look and every shelf.
>
> **Scenarios** that change: *Find what an agent reads* (press web-builder:
> the web-app shelf opens with web-builder chosen; its card reads "5 at
> start · 6 when needed · 2 skipped · 1 missing"); *A project with no
> instructions* (docs-site's case is dashed, its plaque says "16 agents: only
> yours", and Needs a look offers Create…); *Many agents* (web-app's 17
> agents: 3 at its table and "+14"). Removed: *All shelves grows upward*,
> *Press a floor's label*, *The Agents floor*.

## What changes from PR #1609

| PR #1609 today | v2 |
| --- | --- |
| Reading room: back wall of near-identical bookcases with filler books | Library hall: one case per shelf group, one book per real file, its state drawn in the books |
| All shelves: the building grows floor by floor (Yours, up to 6 projects, More projects, Agents) and scrolls a long way | Removed. A shelf is one storey for one project or Yours; the path's menu switches shelves |
| Shelf cards drawn see-through over the bookcases | Solid plaques under the cases; file detail lives in the docked card |
| Floor and room names floating outside the building | Removed; the path and plaques name things |
| "Create CLAUDE.local.md"-style buttons on every missing source | A dashed case, and Create in its file row; only a project with no instructions is raised in Needs a look |
| Agents in one row of up to 12 seats | At most 3 per table under each project (2 on a phone), at most 4 tables |
| Each tag: three count buttons (I/R/M on a phone) | One tag button with three numbers and a caption |
| What it reads: a separate card, books highlighted on every floor | The shelf's docked card, with an agent picker; the agent's books lit, the rest dimmed |
| The Agents floor (subagent memory) | A subagent memory bookcase on its project's storey; the user's own on Yours |
| No overview of problems | Needs a look, a new service derivation |
| Made by agents: a board and a list | Kept; the newest 3 also show in the hall's card |

**Kept:** in-place opening and every entry point, the exterior and sign, the
host picker in the path, search behaviour and limits, the agents list and its
search, Past readers, the book card and its edit rules, the service's
per-agent counts, reduced motion, and the Back and Escape steps.
