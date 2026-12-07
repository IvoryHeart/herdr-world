## Context

The Library was one place window (`world-memory`, "Library in the browser";
frame from `town-place-windows`): a toolbar with a host picker and search, a
"Who reads" column, shelves grouped as Yours, Projects and Agents, a "Made by
agents" tab (`agent-artefacts`) and a reader on the right. Town draws the
library building and its sign (`web/src/world/town/TownLibrary.tsx`); pressing
either opens the Library through `openMemoryLibrary`
(`web/src/world/memory/memoryEvents.ts`).

The catalog (`shared/memory.ts`, `server/src/memory/`) lists sources with a
kind (instructions, rules, memory) and a scope (user, project, agent), the
live agents that read each source, and per-entry, per-harness load evidence
(at start, when needed, hidden by another file, empty). Agent-scope sources
are Claude's named subagent memory folders. Only observed agents with an
adapter contribute sources ("One bounded memory model").

Two earlier designs were built and set aside: a house with an upward floor
per project, then its v3 with plaques on a beam and a project floor. Both
needed too many presses and were hard to read. On 2026-12-04 the Lamplight
design ([`docs/design/library/design.md`](../../../docs/design/library/design.md),
prototype `docs/design/library/prototype.html`) was approved to replace v3 in
this change. This design records what World builds from it; the design
document there owns the art rules.

Screens are the prototype's, with synthetic data
([`docs/design/library/shots/`](../../../docs/design/library/shots/)). The
prototype's Town is a stand-in; the real exterior, lot and sign stay as they
are.

| Screen | What it shows |
| --- | --- |
| [Opening, day, 3 agents](../../../docs/design/library/shots/02-desktop-day-3-agents.png) | Hall header, circulation desk with search and project chips, Reading room, Stacks, Notice board |
| [A reader chosen, night](../../../docs/design/library/shots/03-desktop-night-15-builder-memory.png) | Builder's card on Memory 4, Builder's books lit, the rest dimmed |
| [An open book](../../../docs/design/library/shots/04-desktop-night-15-book-and-readers.png) | `privacy.md` open, Read by, its readers' lamps lit |
| [Compare](../../../docs/design/library/shots/05-desktop-day-15-compare.png) | Builder compared with Scout: A, B and both |
| [Search, 60 agents](../../../docs/design/library/shots/06-desktop-night-60-search-privacy.png) | Readers, Books and Lines results; matches marked on the shelves |
| [Overview, 60 agents](../../../docs/design/library/shots/07-desktop-day-60-overview.png) | Five project chips and More projects; shut cases |
| [Past reader, project gone](../../../docs/design/library/shots/08-desktop-night-3-past-reader-gone.png) | A Visitors' book name: only the user's shelves |
| [Phone: Readers](../../../docs/design/library/shots/09-phone-day-3-readers.png) | Readers, Shelves and Made tabs; ‹ Town |
| [Phone: book sheet](../../../docs/design/library/shots/12-phone-day-15-book-sheet.png) | The open book as a bottom sheet |
| [Narrow laptop](../../../docs/design/library/shots/15-laptop-narrow-day-15-book.png) | 1024 px: the desk floats over the Stacks |

## Goals / Non-goals

Goals: reach search with no press; see what an agent reads, open one list,
open a book and see who reads a book in one press each; stay calm with 3 and
with 60 agents; keep every existing memory rule.

Non-goals: new memory sources or harness adapters, discovery for agents that
no longer run, changes to limits, CLI or RPC shapes beyond added read-only
fields, new stores, a new exterior.

## Decisions

### D1. A hall in place

The Library opens in place over dimmed Town, as the Town requirement *Places
that open in place* (change `agent-university`) describes, from its building,
its sign, the town center ring and every entry point (D9). It is one level, a
**hall** at screen size: the place brings its own header, so Town shows no
location path for it. The header reads Town › Library, the host picker (D10),
and **Close** (`Esc`) at the top right, on a phone too, where **‹ Town**
also stands at the top left. The hall stays open until it is closed: zooming
and panning Town go on underneath and never close it, and a press around it
closes nothing (#1665, #1671). Close is the shared Close of every building
(`PlaceClose`, `stepTo(0)`). The lot, exterior and sign do not move.
The Library no longer uses the place window frame (see Synchronization).

### D2. The circulation desk (search)

Below the header, the desk holds the search field ("Search books, lines and
readers"; "Search what agents made" on a host with only made things), with
focus as soon as the Library opens. `/` returns to it and a printable key
typed anywhere in the hall goes into it. Typing searches after two
characters and a short pause with today's literal search and limits; a new
query retires the one in flight (existing requirement). Results list
**Readers**, **Books**, **Lines** (`path:line` with its scope and excerpt) and
**Made by agents**; ↑, ↓ and Enter pick one. Matching books on the Stacks
carry a static mark and a "match" badge. Beside the field, project chips (the
first five, then **More projects**) narrow the readers, cases and lines to
one project; **All** shows every one.

### D3. Reading room (readers)

One table per project, ordered by the project's most recent activity; each
reader, most recently active first, sits as a close-up character in the read
pose with one banker's lamp. Every reader is listed, in the shared in-place
scroll area; the table art draws at most 12 lamps and then an ellipsis. A
reader's name tag shows its name, harness and its counts, **Instructions ·
Rules · Memory**, for what its harness would load next. A harness without a
kind shows that count as a disabled "–" whose label names the harness ("Codex
has no rules files"); it is never zero. Unsupported harnesses are not seated.

Pressing a name lights that reader: the **reader's card** opens on the desk,
its books light on the Stacks and the rest dim, and the card's tabs list
**Instructions**, **Rules** and **Memory** with each file's load state and a
**Not counted** list (hidden by another file, empty, refused). Pressing a
count opens the card on that tab. Pressing the same name again puts the
light out. **Compare with…** picks a second reader: books carry A, B or AB
marks and the card lists Only A, Only B and Both. **Only X's books** hides
the other books. The reading list and its missing sources come from the
catalog's per-agent reading lists, derived on the service; no view counts
files itself.

### D4. Visitors' book (past readers)

The **Visitors' book** ends the reading room: the Apartments residents of
the chosen connected host whose harness has a memory adapter and that no
longer run, newest first, in grey. A past reader never adds sources: the
catalog still comes only from observed agents. Choosing one stamps its card
"Past reader" and lights the shelves of its harness the catalog already
holds: the user-scope ones and, when live agents keep its project in the
catalog, that project's. Otherwise the card says its project's shelves show
again when an agent with memory runs there. The list is derived on the
service from the Apartments residents and the catalog.

### D5. Stacks (shelves)

One bookcase for **Yours** (user-scope sources), one per project, and
**Agents** (named subagent memory), each under a plaque with its file and
reader counts. A case lists its shelves (one per source) and each shelf its
books as rows: a spine in its kind's colour with the kind's word, the file
name, its load badge and age. A source with no file yet offers **Create**
(managed `.md` instructions) or **Add a note** / **Add the first note**
(memory folders). With many projects, cases after Yours and the first project
start shut with their counts on the plaque; **Open all cases** opens them.
Shut cases are view state for the session.

### D6. The desk (side pane)

The desk on the right holds the top of what is open: the **open book**, a
made thing, the **reader's card**, the **Results**, or, when nothing is
open, the **Notice board** (Made by agents, D8). On a narrow laptop
(up to 1179 px) the desk floats over the Stacks and the board has its own
button. `Esc` closes the top layer first: edit, then book, then card, then
search text, then the light, then the Library.

### D7. Books

The open book keeps today's behaviour: kind, size, change age or stale, where
it lives, per-harness load and reason, **Read by** (its live readers, whose
lamps light on the tables, and its past readers), the contents read fresh
from the host, Edit with Save and Cancel, Delete with confirmation, Load
latest after a conflict, read-only `.mdc` rules and refused files. Saving
names the chosen connection and generation (existing requirements).

### D8. Made by agents

The "Made by agents" wing from `agent-artefacts` is a cork notice board on the
desk while nothing is open, under the **Made** tab on a phone, and behind its
button on a narrow laptop. Opening one shows it on the desk with **Open in
Files** or **Open link** (existing rules). A host whose agents have no memory
adapter but made something opens the Library on this board alone and says
that only what agents made is there (existing rule).

### D9. Entry points

Town's building, sign and the town center ring (**Buildings** → **Library**)
open the Library in place. Board's hub (**Memory**), an agent window's
settings (**Memory**), Settings (**Agents** → **Library (memory)**, also found
by Settings search and the command box) and the "Made" summaries on Desk,
Town and Chat switch to Town and open the Library at the requested host and
reader: an agent opens with its reader's card, a made thing on the board.
One Library, one presentation.

### D10. Host

The hall's header names the open host. With more than one host, the shared
section strip of hosts (towns-per-host) replaces the host picker. A
disconnected host shows its memory as unavailable and never substitutes
another (existing requirement).

### D11. Phone, keyboard, light and motion

On a phone (up to 719 px) the hall fills the screen under the header; tabs
**Readers**, **Shelves** and **Made** switch the pane (Readers reads
**Results** while searching), and the book, the reader's card and a made
thing are bottom sheets with a 44 px target on every control. Panes scroll
in the shared in-place scroll area with its scrollbar, the wheel, touch and
keys. Day light is a parchment-and-oak variant and night uses Town's glass
palette, following Town's daylight. Art follows the design's rules: Town's
painter colours, integer pixel scales, dithered light, never smooth
gradients. Motion is a 190 ms rise on open and for sheets and 120 ms press
feedback; nothing loops. Under reduced motion there is no animation at all.
The canvas art is `aria-hidden`; every name, count, path and action is real
text or a button.

### D12. One World object

Per-agent counts by kind, reading lists with their missing sources and Past
readers are derived on the service from the memory catalog and the
Apartments residents, and every view reads them from the same reply. The
chosen reader, compare choice, open cases, filters, tab and camera are
per-browser presentation. No new store; contents are still never persisted.

### D13. To fix

The v3 bar's **To fix** is not part of Lamplight. The catalog's read-only
`fixes` list stays in the API (`docs/memory-api.md`); the hall does not show
it.

## Storage

None. No table, data file or browser key is added.

## Synchronization

`town-place-windows` is archived, and its requirements "Town place buildings
open their windows" and "One Town place window" name the library. This
change's MODIFIED deltas remove the library from both (task 5.1).

## Risks / Trade-offs

- Close-up readers and full bookcases draw more art; the Town frame budget
  is checked in the Town frame test.
- Opening Town from Board or Settings changes the view; the alternative (keep
  a window outside Town) would give the Library two presentations.
- The day palette is a remap of the style guide's Town skin (design
  change 4); it ships with this change and is a candidate for the style guide.

## Open Questions

None. Entry points outside Town switch to Town (D9), and Past readers come
only from the chosen connected host (D4).
