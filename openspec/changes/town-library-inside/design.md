## Context

Today the Library is one place window (`world-memory`, "Library in the
browser"): a toolbar with a host picker and search, a "Who reads" column
(Everything, each project, its agents), a Memory tab with shelves grouped as
Yours, Projects and Agents, a "Made by agents" tab (`agent-artefacts`), and a
reader on the right. Town draws the library building and its sign; pressing
either opens the window.

Feedback on 2026-11-30, after the civic-building prototypes: too many presses
to reach search; an agent's instructions, rules and memory should be at hand,
for several active agents; the shelves must be legible with clear actions. The
exterior stays as it is today; the inside uses the new close-up art.

Screens are captured from the prototype with synthetic data. The prototype's
exterior is a stand-in; the real exterior stays as today.

| Screen | What it shows |
| --- | --- |
| [Reading room](screens/1-reading-room.webp) | Search bar, back-wall shelves, New arrivals, agents at tables by project with Instructions · Rules · Memory counts |
| [Search](screens/2-search.webp) | Typing "main": matching books glow, results card |
| [An agent's memory](screens/3-agent-memory.webp) | One press on Builder's Memory count |
| [All shelves](screens/4-all-shelves.webp) | The building grown upward: Yours, each project, Agents' own notes |
| [A project floor](screens/5-project-floor.webp) | Shelf cards with files and load badges, + Create, + Add a note |
| [Agents' own notes](screens/6-agents-notes.webp) | Active agents' carrels first, a past agent's notes dimmed |
| [Phone](screens/7-phone.webp) | The reading room on a 390 × 844 screen |

## Goals / Non-goals

Goals: reach search with no press, an agent's reading list in one, a file in
two; show several active agents; make every shelf readable; keep every
existing memory rule.

Non-goals: new memory sources or harness adapters, changes to limits, CLI or
RPC shapes beyond added read-only fields, new stores, a new exterior.

## Decisions

### D1. In place, two levels

The Library opens inside its building like the University (`agent-university`).
Level 1 is the **Reading room** (front wall fades, no growth). Level 2, **All
shelves**, grows the building upward; it never grows down onto the street or
the lots below. Back, Escape and the location path step out one level at a
time; zooming out past the building returns to Town. The Library no longer
uses the place window frame (`town-place-windows`).

### D2. The search bar

A bar above the building holds the search field, **All shelves** (or **Reading
room** upstairs), **Past readers** and **New arrivals**. When the camera is
close it stays pinned below the location path. Typing searches after two
characters and a short pause, with today's literal search and limits; a new
query retires the one in flight (existing requirement). Matching books glow on
every visible shelf, matching rows are marked on shelf cards, and a results
card lists lines (`path:line` and excerpt) and matching made things. Escape
clears the field.

### D3. Agents first

Active agents sit at reading tables, one table per project, in the order of
the project's most recent activity; within a table, the agent most recently
active first. At most 12 agents sit; a **+ N more** seat opens the full list.
Each agent's name tag shows name, harness and project, and three counts:

| Count | What it counts |
| --- | --- |
| Instructions | instruction files the agent would load next (startup and when needed) |
| Rules | rule files it would load |
| Memory | memory entries it would load (index and notes) |

A count opens that list for the agent (one press). The name opens **What it
reads**: totals at start, when needed and skipped, and every file grouped by
source. Pressing an agent highlights its books on the shelves (gold at start,
pale when needed, others dimmed). The counts come from the existing catalog
(sources with kind, agent associations and per-harness load), derived on the
service; no view counts files itself.

Unsupported harnesses never appear with zero counts; they are listed under
**Not read here** (existing rule).

### D4. Past readers

Agents that no longer run but whose harness has a memory adapter are **Past
readers**: the Apartments residents of those harnesses on the chosen host,
newest first, with a search. Choosing one opens What it reads for its last
project and its own notes. Their own notes appear on the Agents' own notes
floor, dimmed. Discovery of a past agent's own notes uses the same adapters
and limits, and only while its host is connected.

### D5. Shelves on the back wall

One bookcase for **Yours** (user-scope sources on this host) and one per
project with active agents, each with a label: name, file count and "read by
N agents". Pressing a bookcase goes up to its floor. Books on these cases are
the files of that scope; filler books are drawn muted.

### D6. All shelves (level 2)

Floors from the bottom: **Yours**, each project (projects with active agents
first, then by latest change, at most 6 floors; the rest under **More
projects** on the top floor), then **Agents' own notes**. Each source is a
bookcase with a **shelf card** above it:

- kind (Instructions, Rules, Memory, Notes) and short path;
- who reads it ("Shared by 3 agents in 2 projects", "Only Builder", "No agent
  reads it now") and harnesses;
- one row per file: name, load badge (at start, when needed, hidden, empty,
  refused), stale mark, index mark; each row opens the book;
- **+ Create AGENTS.md** for a missing file source and **+ Add a note** for a
  memory folder (existing creation rules).

Agents' own notes are carrels: the active agent sits at its desk; a past
agent's carrel has an empty chair under a dust sheet and dimmed books.

### D7. Books

The book card keeps today's behaviour: kind, size, change age or stale, where
it lives, per-harness load and reason, who reads it, the contents read fresh
from the host, Edit with Save and Cancel, Delete with confirmation, Load
latest after a conflict, read-only `.mdc` rules and refused files. Saving
names the chosen connection and generation (existing requirements).

### D8. New arrivals

The "Made by agents" wing from `agent-artefacts` is a board in the reading
room and a list card, newest first, filtered by the chosen agent or project
when one is chosen. Opening one shows it in the reader card with **Open in
Files** or **Open link** (existing rules).

### D9. Entry points

Town's building, sign and the town center ring open the Library in place.
Board's hub, an agent's settings, the Inspector's Memory link, Settings and
the command box switch to Town and open the Library at the requested host and
reader (an agent opens with its What it reads card). One Library, one
presentation.

### D10. Host

The host picker sits in the location path. A disconnected host shows its
memory as unavailable and never substitutes another (existing requirement).

### D11. Phone, keyboard, reduced motion

On a phone the reading room fills the width, tags show the name and the
three counts as short chips, and cards are bottom sheets. Every action has a
focusable control with an accessible name; tab order is search, bar buttons,
agents, shelves. With reduced motion the floors appear without growing and
nothing glows in a loop.

### D12. One World object

Per-agent counts by kind and Past readers are derived on the service from the
memory catalog and the Apartments residents, and every view reads them from
the same reply. The camera, the open level and the chosen reader are
per-browser presentation. No new store; contents are still never persisted.

## Storage

None. No table, data file or browser key is added.

## Risks / Trade-offs

- Showing 12 agents and 8 floors draws more close-up art; frame budget is
  checked in the Town frame test.
- Opening Town from Board or Settings changes the view; the alternative (keep
  a window outside Town) would give the Library two presentations.

## Open Questions

- Should agents outside Town (Board, Settings) keep a compact window instead of
  switching to Town?
- Should Past readers list the agents of a disconnected host by name, with
  their notes shown as unavailable?
