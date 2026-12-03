## Context

Today the Library is one place window (`world-memory`, "Library in the
browser"; frame from `town-place-windows`): a toolbar with a host picker and
search, a "Who reads" column (Everything, each project, its agents), a Memory
tab with shelves grouped as Yours, Projects and Agents
(`SCOPE_SHELVES` in `web/src/world/memory/memoryModel.ts`), a "Made by agents"
tab (`agent-artefacts`), and a reader on the right. Town draws the library
building and its sign (`web/src/world/town/TownLibrary.tsx`); pressing either
opens the window through `openMemoryLibrary`
(`web/src/world/memory/memoryEvents.ts`).

The catalog (`shared/memory.ts`, `server/src/memory/`) lists sources with a
kind (instructions, rules, memory) and a scope (user, project, agent), the
live agents that read each source, and per-entry, per-harness load evidence
(at start, when needed, hidden by another file, empty). Agent-scope sources
are Claude's named subagent memory folders (`.claude/agent-memory`,
`.claude/agent-memory-local` and the user's `agent-memory`), associated with
the project's live Claude agents; no other adapter has one. Only observed
agents with an adapter contribute sources ("One bounded memory model").

Feedback on 2026-11-30, after the civic-building prototypes: too many presses
to reach search; an agent's instructions, rules and memory should be at hand,
for several active agents; the shelves must be legible with clear actions. The
exterior stays as it is today; the inside uses the close-up art.

Screens are captured from the prototype with synthetic data. The prototype's
exterior is a stand-in; the real exterior stays as today. Where a screen and
this design differ, the design wins: the prototype labels the Made by agents
board "New arrivals", and its notes floor draws one carrel per running agent
with a past agent's carrel dimmed, which D6 replaces.

| Screen | What it shows |
| --- | --- |
| [Reading room](screens/1-reading-room.webp) | Search bar, back-wall shelves, the Made by agents board, agents at tables by project with Instructions · Rules · Memory counts |
| [Search](screens/2-search.webp) | Typing "main": matching books glow, results card |
| [An agent's memory](screens/3-agent-memory.webp) | One press on Builder's Memory count |
| [All shelves](screens/4-all-shelves.webp) | The building grown upward: Yours, each project, Agents |
| [A project floor](screens/5-project-floor.webp) | Shelf cards with files and load badges, + Create, + Add a note |
| [Agents floor](screens/6-agents-notes.webp) | The floor's art and shelf cards (its carrel layout is superseded by D6) |
| [Phone](screens/7-phone.webp) | The reading room on a 390 × 844 screen |

**v3 (2026-12-03).** The build of the first design was hard to read, so v3
([screens/v3](screens/v3/README.md)) keeps the spec stage's composition and
art and changes what made it hard to read and use. It replaces D3, D5, D6
and D11 (and the Many agents rule) below; the rest stands. Two further
choices were approved with it: the floor of every level is the spec stage's
parquet (the screens above, "Spec stage (PR #1540)"), and every list or
shelf that can grow long scrolls in the shared scroll area of places that
open in place (`TownInPlaceScroll`, shared with the Observatory), never in a
second one.

| v3 screen | What it shows |
| --- | --- |
| [Reading room](screens/v3/1-reading-room.png) | Plaques on a beam, Yours and up to 3 project bookcases, the Made by agents board, 2 agents per table with nameplates |
| [A project floor](screens/v3/2-project-floor.png) | One bookcase per source, the chosen agent in gold, What it reads beside the house |
| [Phone](screens/v3/3-phone.png) | Two projects, no board or nameplates, cards as bottom sheets |
| [To fix](screens/v3/4-to-fix.png) | The service's things to fix, each with its agents and one action |

## Goals / Non-goals

Goals: reach search with no press, an agent's reading list in one, a file in
two; show several active agents; make every shelf readable; keep every
existing memory rule.

Non-goals: new memory sources or harness adapters, discovery for agents that
no longer run, changes to limits, CLI or RPC shapes beyond added read-only
fields, new stores, a new exterior.

## Decisions

### D1. In place, two levels

The Library opens in place as the Town requirement *Places that open in
place* (change `agent-university`) describes. Its first level is the
**Reading room**; its second is **one project's floor** (or Yours), framed
whole in the same house. The location path reads Town › Library › web-app ▾
and the host; the floor's name switches floors. The lot and the exterior do
not move.
The Library no longer uses the place window frame and leaves the place-window
list of `town-place-windows` (see Synchronization).

### D2. The search bar

A bar above the building holds the search field ("Search files, agents and
what they made"; on a phone "Search files, agents, made things") and **To
fix N**; a phone also has **Made by agents N**, since it draws no board. All
shelves, Past readers, New arrivals and the refresh button are gone: a
bookcase goes up to its floor, the board is Made by agents, past readers end
the agents list, and the Library reads its host whenever it opens. When the
camera is close the bar stays pinned below the location path. Typing searches after two
characters and a short pause, with today's literal search and limits; a new
query retires the one in flight (existing requirement). Matching books glow on
every visible shelf, matching rows are marked on shelf cards, and a results
card lists lines (`path:line` and excerpt) and matching made things. The
field's clear button empties it.

### D3. Agents first (v3)

Active agents sit at reading tables in front of their project's bookcase, in
the order of the project's most recent activity; within a table, the agent
most recently active first. They are close-up characters in the **read**
pose (Town requirement *Town close-up agents*). A reading-room table seats at
most **2** agents, each with a **nameplate** on the table front (no
nameplates on a phone); a **+ N more** plate opens the agents list with the
search field focused. The search finds any agent reading there by name,
harness or project (literal, as search is); choosing one ends the search.

Pressing an agent (its seat, its nameplate, or its line in a list or in
search results) opens **its project's floor** with **What it reads** beside
the house: totals (at start, when needed, skipped, missing) and every file it
loads grouped as From Yours, Instructions, Rules, Memory and Subagents, each
row with its state in words and its age, Create or Add a note in their rows.
On the floor the chosen agent has a gold outline and a lit nameplate; its
books are gold and the rest dimmed. The reading list and its missing sources
come from the catalog's per-agent reading lists, derived on the service; no
view counts files itself. A floor's table seats at most 6 agents (4 on a
phone), then + N more.

Unsupported harnesses never appear with zero counts; they are listed under
**Not read here** (existing rule).

### D4. Past readers

**Past readers** end the agents list (+ N more). They are the Apartments
residents of the chosen connected host whose
harness has a memory adapter and that no longer run, newest first, with
Apartments' search. A past reader never adds sources: the catalog still
comes only from observed agents. Choosing one shows the shelves of its
harness that the catalog already holds: the user-scope ones and, when live
agents keep its project in the catalog, that project's, with its harness's
load badges. Otherwise the card says its project's shelves show again when an
agent with memory runs there. The list is derived on the service from the
Apartments residents and the catalog.

### D5. Bookcases in the reading room (v3)

One bookcase for **Yours** (user-scope sources on this host) and one per
project with active agents, at most 3 (2 on a phone), then **More**. Each has
a solid plaque on a plain beam above it: its name and one line ("13 files · 2
to fix" in amber when something needs fixing, or "No instructions"), at
14 px. The bright books are the case's real files, the rest muted filler; a
grey book lying flat is a skipped file. No text is drawn on the art or
outside the building. Pressing a bookcase or its plaque goes up to its floor.

### D6. A project's floor (level 2, v3)

One floor at a time, framed whole in the same house: one bookcase per source
(CLAUDE.md, AGENTS.md, rules, memory, subagent memory and the rest the
catalog lists for any harness), holding only its real files, under a plaque.
A source with no file yet is a dashed outline. Pressing a bookcase opens its
card (files, load states and who reads them); with no agent chosen, the
floor's card lists its files. File details live in the card beside the house
(a bottom sheet on a phone), never on the floor.

### D6a. To fix

**To fix** lists the problems the service derives from the catalog: a
project with no instructions, a file hidden by another or empty, and a file
unchanged for 30 days. Each line says the problem in one sentence, the agents
it affects and one action (Create or Open). Pressing a line opens the file's
floor with its file marked, and keeps the list beside it.

### D7. Books

The book card keeps today's behaviour: kind, size, change age or stale, where
it lives, per-harness load and reason, who reads it, the contents read fresh
from the host, Edit with Save and Cancel, Delete with confirmation, Load
latest after a conflict, read-only `.mdc` rules and refused files. Saving
names the chosen connection and generation (existing requirements).

### D8. Made by agents

The "Made by agents" wing from `agent-artefacts` is a board in the reading
room and a list card, newest first, filtered by the chosen agent or project
when one is chosen. Opening one shows it in the reader card with **Open in
Files** or **Open link** (existing rules). A host whose agents have no memory
adapter but made something opens the Library on this board alone (existing
rule).

### D9. Entry points

Town's building, sign and the town center ring (**Buildings** → **Library**)
open the Library in place. Board's hub (**Memory**), an agent window's
settings (**Memory**), Settings (**Agents** → **Library (memory)**, also found
by Settings search and the command box) and the "Made" summaries on Desk,
Town and Chat switch to Town and open the Library at the requested host and
reader: an agent opens with its What it reads card, a made thing with its
reader card on the Made by agents board. One Library, one presentation.

### D10. Host

The host picker sits in the location path. A disconnected host shows its
memory as unavailable and never substitutes another (existing requirement).

### D11. Phone, keyboard, reduced motion

On a phone the house fits the width with Yours and 2 projects, no board and
no nameplates; cards are bottom sheets, and the bar adds Made by agents. Tab
order is search, bar buttons, agents, bookcases. Under reduced motion nothing glows in a loop;
the levels follow *Places that open in place*.

### D12. One World object

Per-agent counts by kind, reading lists with their missing sources, things
to fix and Past readers are derived on the service from the memory catalog
and the Apartments residents, and every view reads them from the same reply. The camera, the open level and the chosen reader are
per-browser presentation. No new store; contents are still never persisted.

## Storage

None. No table, data file or browser key is added.

## Synchronization

`town-place-windows` (merged, not yet archived) names the library among the
places whose building opens the place window, and in its "Same frame for every
place" scenario. Those requirements are not in the current Town spec yet, so
this change cannot modify them; once `town-place-windows` is archived, the
build of this change (task 5.1) removes the library from both in the same PR
that moves the Library out of the place window.

## Risks / Trade-offs

- Close-up agents and full bookcases draw more art; frame budget is checked
  in the Town frame test.
- Opening Town from Board or Settings changes the view; the alternative (keep
  a window outside Town) would give the Library two presentations.

## Open Questions

None. Entry points outside Town switch to Town (D9), and Past readers come
only from the chosen connected host (D4).
