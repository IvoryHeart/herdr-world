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
place* (change `agent-university`) describes, and adds nothing to those
mechanics. Its first level is the **Reading room**; its second, **All
shelves**, grows the building upward and never down onto the street or the
lots below. The location path reads Town › Library › All shelves › the floor.
The Library no longer uses the place window frame and leaves the place-window
list of `town-place-windows` (see Synchronization).

### D2. The search bar

A bar above the building holds the search field, **All shelves** (or **Reading
room** upstairs), **Past readers** and **Made by agents**. When the camera is
close it stays pinned below the location path. Typing searches after two
characters and a short pause, with today's literal search and limits; a new
query retires the one in flight (existing requirement). Matching books glow on
every visible shelf, matching rows are marked on shelf cards, and a results
card lists lines (`path:line` and excerpt) and matching made things. The
field's clear button empties it.

### D3. Agents first

Active agents sit at reading tables, one table per project, in the order of
the project's most recent activity; within a table, the agent most recently
active first. They are close-up characters in the **read** pose (Town
requirement *Town close-up agents*), drawn at the size this scene needs. At
most 12 agents sit (see Many agents); a **+ N more** seat opens the full
list. Each agent's name
tag shows name, harness and project, and three counts:

| Count | What it counts |
| --- | --- |
| Instructions | instruction files the agent's harness would load next, at start or when needed |
| Rules | rule files it would load, at start or when needed |
| Memory | memory entries it would load: project memory and the subagent memory its project's sources hold |

A file hidden by another file, empty or refused is listed with that badge and
not counted. A count opens that list for the agent (one press). The name opens
**What it reads**: totals at start, when needed and skipped, and every file
grouped by source. Pressing an agent highlights its books on the shelves (gold
at start, pale when needed, others dimmed). The counts come from the existing
catalog (source kind, the source's agents and each entry's load for the
agent's harness), derived on the service; no view counts files itself.

**Many agents.** The seats stand in one row along the back wall, so the
reading room seats at most 12 and fewer when the tables' gaps leave less room:
no seat stands outside the house however many agents read there. Only seated
agents have a name tag; the tags keep to the room below the house and scroll
there. **+ N more** (its seat and its tag) opens the full list and readies the
search field: the search finds any agent reading there by name, harness or
project (literal, as search is), listed above the matching books; choosing one
ends the search and opens What it reads.

**Going up.** Pressing an agent (its seat, its name, or its line in a list or
in search results) goes up to All shelves: its books are marked on every
floor and What it reads stands beside them. A count stays in the Reading
room. A bookcase's label goes up to its floor as the bookcase does; an
unframed floor's label frames that floor.

Unsupported harnesses never appear with zero counts; they are listed under
**Not read here** (existing rule).

### D4. Past readers

**Past readers** lists the Apartments residents of the chosen host whose
harness has a memory adapter and that no longer run, newest first, with
Apartments' search. A past reader never adds sources: the catalog still
comes only from observed agents. Choosing one shows the shelves of its
harness that the catalog already holds: the user-scope ones and, when live
agents keep its project in the catalog, that project's, with its harness's
load badges. Otherwise the card says its project's shelves show again when an
agent with memory runs there. The list is derived on the service from the
Apartments residents and the catalog.

### D5. Shelves on the back wall

One bookcase for **Yours** (user-scope sources on this host) and one per
project with active agents, each with a label: name, file count and "read by
N agents". Pressing a bookcase goes up to its floor. Books on these cases are
the files of that scope; filler books are drawn muted.

### D6. All shelves (level 2)

Floors from the bottom: **Yours**, each project (projects with active agents
first, then by latest change, at most 6 floors; the rest under **More
projects** on the top floor), then **Agents**, the named subagent memory
(today's "Agents" shelves). Each source is a bookcase with a **shelf card**
above it:

- kind (Instructions, Rules, Memory) and short path;
- who reads it ("Shared by 3 agents in 2 projects", "Only Builder", "No agent
  reads it now") and harnesses;
- one row per file: name, load badge (at start, when needed, hidden, empty,
  refused), stale mark, index mark; each row opens the book;
- **+ Create AGENTS.md** for a missing file source and **+ Add a note** for a
  memory folder (existing creation rules).

On the Agents floor each subagent memory folder (project, local or user) is a
bookcase whose card groups its files by subagent name; its readers are the
live Claude agents of its project, as the catalog associates them. The floor
draws no agent of its own.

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

On a phone the reading room fills the width, tags show the name and the
three counts as short chips, and cards are bottom sheets. Tab order is search,
bar buttons, agents, shelves. Under reduced motion nothing glows in a loop;
the levels follow *Places that open in place*.

### D12. One World object

Per-agent counts by kind and Past readers are derived on the service from the
memory catalog and the Apartments residents, and every view reads them from
the same reply. The camera, the open level and the chosen reader are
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

- Showing 12 agents and 8 floors draws more close-up art; frame budget is
  checked in the Town frame test.
- Opening Town from Board or Settings changes the view; the alternative (keep
  a window outside Town) would give the Library two presentations.

## Open Questions

- Should entry points outside Town (Board, Settings, Desk, Chat) keep a
  compact window instead of switching to Town?
- Should Past readers list the agents of a disconnected host by name, with
  their shelves shown as unavailable?
