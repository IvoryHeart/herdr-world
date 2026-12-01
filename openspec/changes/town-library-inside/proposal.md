## Why

The Library opens as a window over Town, and reaching what matters takes too
many presses: search sits behind a toolbar, an agent's instructions, rules and
memory sit behind a "Who reads" picker, and the shelves are a long list. Town
already shows agents at work; the Library should show the same agents and what
each of them reads, inside the building, with search at hand. Requested on
2026-11-30 after the civic-building prototypes: fewer presses, agents first
(several active agents per project), and shelves whose labels and actions are
easy to read.

## What Changes

- **The Library opens in place.** Pressing the library (building, sign, town
  center ring) opens it inside Town, as the Town requirement *Places that open
  in place* (change `agent-university`) describes. Its first level is the
  **Reading room**; its second, **All shelves**, grows the building upward. It
  no longer uses the place window frame. The exterior, lot, sign and entry
  points in Town stay as they are today.
- **Search at once.** The Library's search field is showing as soon as the
  Library opens. Typing searches memory and what agents made, lights matching
  books on the shelves, and lists matching lines; pressing a line opens the
  book.
- **Agents first.** Active agents sit at reading tables, one table per project.
  Each agent's name tag shows its name, harness and project and three counts,
  **Instructions · Rules · Memory**, for what it would load next. A count
  opens that list in one press; the name opens everything the agent reads.
  Stopped agents of supported harnesses are listed as **Past readers**.
- **Shared shelves on the back wall.** One bookcase for **Yours** (every
  project on this host) and one per project, each labelled with its file count
  and how many agents read it.
- **Made by agents.** The Library's "Made by agents" wing (`agent-artefacts`)
  hangs on a board in the reading room.
- **All shelves upstairs.** One floor each for **Yours**, each project, and
  **Agents** (named subagent memory, today's "Agents" shelves). Every source has a
  readable shelf card listing its files with a load badge; each row opens the
  book. Cards offer **+ Create …** for a missing file and **+ Add a note** for
  a memory folder.
- **Books** keep today's reading and editing: Edit, Save, Delete with
  confirmation, Load latest after a conflict, read-only rules, refused files.
- **The host picker** stays, in the location path.
- Inside art follows the style guide's "Town art at every zoom" (PR #1534);
  agents up close are the close-up characters of the Town requirement *Town
  close-up agents* (change `town-closeup-agents`).

This change is design only. Data, limits, sources, refusals, CLI and API stay
as they are. No new store.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-memory`: the Library is presented in place in Town; agents' reading
  lists by kind and Past readers join the published memory model.
- `world-surfaces/town`: the Town Library opens in place with a Reading room
  and upward floors.

## Impact

- Web: the Town Library (Town canvas layers, labels and cards) replaces the
  Library place window; the other entry points (Board's hub, an agent's
  settings, Settings and the command box, and the "Made" summaries) open Town
  at the Library.
- Service: the memory catalog publishes per-agent counts by kind, and the
  Past readers list is derived from the existing catalog and Apartments
  residents.
- No change to memory files, CLI verbs, RPC shapes or limits beyond the added
  read-only fields.
