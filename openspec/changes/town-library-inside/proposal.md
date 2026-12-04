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

The approved design is **Lamplight**
([`docs/design/library/design.md`](../../../docs/design/library/design.md),
approved 2026-12-04, replacing the earlier floors and v3): a lamplit reading
hall where light shows who reads what.

- **The Library opens in place.** Pressing the library (building, sign, town
  center ring) opens it inside Town as a hall over dimmed Town, as the Town
  requirement *Places that open in place* (change `agent-university`)
  describes, with its own header, host picker and Close. It no longer uses
  the place window frame. The exterior, lot, sign and entry points in Town
  stay as they are.
- **Search at once.** The circulation desk's search field has focus as soon
  as the Library opens; typing anywhere goes into it. Results list readers,
  books, lines and made things; matching books are marked on the shelves.
- **Readers first.** The Reading room seats every reader at its project's
  table. Each name tag shows **Instructions · Rules · Memory** counts for what
  it would load next. Pressing a name lights its books and opens its card;
  a count opens that list; Compare with… sets two readers side by side.
  Stopped agents of supported harnesses sign the **Visitors' book**.
- **The Stacks.** One bookcase for **Yours**, one per project and **Agents**
  (named subagent memory), each shelf listing its books with kind, load badge
  and age, with **Create** and **Add a note** where a file is missing.
- **Made by agents.** The "Made by agents" wing (`agent-artefacts`) is the
  notice board on the desk.
- **Books** keep today's reading and editing: Edit, Save, Delete with
  confirmation, Load latest after a conflict, read-only rules, refused files.
  An open book lights its readers' lamps.
- **Phone.** Readers, Shelves and Made tabs, bottom sheets and ‹ Town.
- Art follows the design's rules and the style guide's "Town art at every
  zoom"; readers up close are the close-up characters of *Town close-up
  agents* (change `town-closeup-agents`).

Data, limits, sources, refusals, CLI and API stay as they are, beyond the
added read-only fields. No new store.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-memory`: the Library is presented in place in Town; agents' reading
  lists by kind and Past readers join the published memory model.
- `world-surfaces/town`: the Town Library opens in place as a reading hall.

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
