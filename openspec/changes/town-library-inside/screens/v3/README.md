# Library v3: the spec-stage Library, made readable

v3 goes back to the Library design merged in PR #1540 (the screens in
`../`) and keeps its look and layout: the cut-away house with its teal
roof, full bookcases, the notice board and agents reading at tables. It
changes only what made the Library hard to read and use. Design only, with
synthetic data.

## The labels below the Library in v2

They were the agents' **name tags**: one line per seated agent with its name
and three numbers (how many instruction, rule and memory files it loads),
then "+14 more · search" links and a key to the book shapes. They repeated
what the agent's own card already says, and sat outside the building where
nothing explains them. **v3 removes them all.** Names move onto small
nameplates on the reading table in front of each agent. The numbers move
into the agent's card. The key is gone: the shelf plaques and cards say
each file's state in words. Nothing is drawn below the building except
Town's own street.

## Spec stage and v3, side by side

### Reading room (opens here)

| Spec stage (PR #1540) | v3 |
| --- | --- |
| ![Spec stage: Reading room](../1-reading-room.webp) | ![v3: Reading room](1-reading-room.png) |

- **Same composition:** roof, notice board on the left, one bookcase for
  Yours and one per project (at most 3, then **More**), agents at a table in
  front of their project's bookcase.
- **Plaques on a plain beam above the bookcases**, solid with real text, 14 px:
  the shelf's name and one line, "13 files · 2 to fix" in amber when something
  needs fixing, or "No instructions". No text sits on the books.
- **Books:** the bright books are the shelf's real files; the rest are muted
  filler, as in the spec stage. A grey book lying flat is a skipped file.
- **Agents:** at most 2 per project table, each with a nameplate on the table
  front; "+15 more" stands on the floor below. Pressing it opens the agents
  list with search ready.
- **Notice board: Made by agents**, with its plaque "5 · newest 2 h ago".
- **The bar keeps only search and To fix.** All shelves, Past readers,
  New arrivals and the refresh button are gone from it: a bookcase goes up to
  its floor; the board is Made by agents; past readers are in the agents list.

### A project's floor (press a bookcase or an agent)

| Spec stage (PR #1540) | v3 |
| --- | --- |
| ![Spec stage: project floor](../5-project-floor.webp) | ![v3: web-app floor with web-builder chosen](2-project-floor.png) |

- **One floor at a time,** framed whole. No tall stack, no floor names
  floating outside the building; the path's **web-app ▾** switches floors.
- **One bookcase per source** (CLAUDE.md, AGENTS.md, CLAUDE.local.md, rules,
  memory, subagent memory), holding only its real files, with a solid plaque
  above it. A source with no file yet is a dashed outline.
- **The shelf cards move off the art** into one card beside the house, in the
  spec stage's brown style: **What it reads** for the chosen agent (as in the
  spec's "Builder's memory" card), with totals and every file it loads,
  grouped, each with its state in words and its age. Create and Add a note sit
  in their rows. With no agent chosen, the card lists the floor's files and
  who reads them.
- The chosen agent's books are marked with gold; its nameplate is lit.

### Phone

| Spec stage (PR #1540) | v3 |
| --- | --- |
| ![Spec stage: phone](../7-phone.webp) | ![v3: phone](3-phone.png) |

The house fits the width, so all four shelves show and no plaque is cut off.
There are no nameplates or tags on a phone; pressing an agent opens its card
as a bottom sheet. The bar holds search, To fix and Made by agents.

### To fix (new)

![v3: To fix](4-to-fix.png)

The one new card: each problem in one sentence, the agents it affects and one
action. It covers projects with no instructions, empty or hidden files,
refused files and files not changed in 30 days ("by date only"). It is
derived on the service from the memory catalog World already reads. No new
fact is read from any source.

## What pressing does

| Press | Goes to |
| --- | --- |
| The building or sign | The reading room, search focused |
| A bookcase or its plaque | That project's floor |
| An agent or its nameplate | Its project's floor, with What it reads for that agent |
| "+N more" | The agents list with search ready, past readers at its end |
| The notice board | Made by agents; an item opens its reader card |
| To fix, then a row | The file's floor with its row marked; Create and Open act at once |
| A file row | The book card (Edit, Save, Delete, Load latest, as today) |
| Back, Escape or the path | One level out |

## Spec delta (replaces the town delta's D3, D5, D6, D11 and the Many agents rule)

> The Library SHALL keep the reading room composition of this change's
> screens: notice board, one bookcase for Yours and one per project (at most
> 3, then More), agents at tables in front of their project's bookcase.
> Every label SHALL be real text on a solid plaque or card, never on shelf or
> floor art and never outside the building, readable at the zoom the place
> opens at on desktop and phone. A table SHALL seat at most 2 agents, each
> with a nameplate (none on a phone), and a "+N more" plate SHALL open the
> agents list. The second level SHALL show one project's floor at a time,
> one bookcase per source holding only its files, with its file details in a
> card beside the house, not on the floor. To fix SHALL list the problems
> derived on the service, each with its affected agents and one action.
> Scenarios removed: *All shelves grows upward*, *Press a floor's label*,
> *Name tags with three counts*.

**Kept from PR #1609:** opening in place and every entry point, the host
picker in the path, search behaviour and limits, the agents list and its
search, past readers (now in that list), the book card and its edit rules,
the per-agent counts on the service (shown in the agent's card), reduced
motion, and Back and Escape. Bookcases and file names come from the catalog
for every harness with a memory adapter; the screens show Claude and Codex
only as examples.
