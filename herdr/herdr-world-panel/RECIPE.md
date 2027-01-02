# Herdr World panel

A block for your own window that shows [Herdr World](https://herdr.world/) as a
small pixel-art town: your coding agents at their desks, who waits for you, open
pull requests, releases, limits and what it all used. A row of little buildings
goes from one place to the next, and a click on an agent brings up its terminal.
Put it beside your terminals, or open it wide in a tab. Your layout stays yours.

It draws what World says, so World must be installed and running:
**Herdr World 0.4.1 or later**.

![Herdr World panel](preview.png)

**To add it** to a window you already have:

1. Say what it does outside its own folder. It **runs programs**: `herdr-world`
   (World's command line, here or on a machine Herdr is connected to), `hc`, and
   `curl` on some clicks; the table under "Built from" has every one. It **reads and
   writes no files**, sends nothing anywhere and asks for no password. World itself
   asks GitHub for pull requests and releases, as you set it up to.
2. Copy `mods/world-panel/` to `mods/world-panel/`. If that name is taken, rename the
   folder and the two lines in its `name.js`, and the `mod` in its `mod.json`.
3. Give it a place. In a layout of the person's own the app puts it on the right
   itself, 400 px wide. Herdr's own layouts cannot be changed: open **Herdr World** from
   the command palette (`ctrl-shift-p`), which is a tab, or run
   `layout.clone {name}` first. To place it by hand, add this block:

   ```json
   { "id": "world", "type": "block", "size": { "px": 400 }, "min": 320,
     "content": { "mod": "world-panel", "props": { "place": "office" } } }
   ```

4. If `herdr-world --version` finds nothing, leave the mod in: the panel shows the
   install command, and an example.

For a whole window drawn as the town, take the layout instead:
[`herdr/herdr-world`](../herdr-world/RECIPE.md). The two can stand side by side.

## What you see

- **Bar**, `#3a2f2b`, over every place. Under 1180 px it is two lines, 38 and 42 px:
  - World's ram mark in gold `#ffd166`; three counts, each with its speech bubble: for
    you (orange `!`), working (`…`), finished (green `✓`); which computer's World this
    is, when there is a choice; **Browser**.
  - Ten small buildings, the one showing in a gold frame, each with its name as a
    tooltip: Town, Office, Post office, Warehouse, Shipyard, Library, University,
    Observatory, Apartments, City hall.

  From 1180 px it is one line of 46 px, with the buildings' names on wooden tabs.
- **Office** (where it starts): a building per machine, its roof in the machine's
  color; a reception with a red carpet `#b44a3f` where blocked and then finished agents
  stand, "+2" for those that do not fit; then a carpet per room, with a desk, a person, a
  name and what they do for every agent. At 400 px two desks stand side by side, at 540
  three.
- **Town:** the sky by the hour and the weather, and World's buildings on streets in
  World's own order, with "!3" where something needs you. From 700 px the Shipyard's sea
  lies along the right edge; under that it is the last street.
- **Post office:** a letter for everyone who is blocked or asked something, with how
  long they have waited; then who finished.
- **Warehouse:** open pull requests as crates, a storey per repository, and what is
  merged and waits for a release. **Shipyard:** each repository's checks on main and its
  last releases as ships.
- **Library:** what your agents read when they start. Under 700 px the readers stand
  over the shelves, and an open book takes the whole place, with **Back to the shelves**.
- **University:** saved agents and each machine's harnesses. **Observatory:** each
  account's limits as bars, with a light mark where even use would be.
  **Apartments:** finished agents, with a search. **City hall:** tokens, time and
  cost, by room, project or agent.

## How it behaves

| State | Bubble | At the desk |
| --- | --- | --- |
| blocked | orange `!` | |
| has a question | blue `?` | |
| finished | green `✓` | papers on the desk |
| working | `…` | a lit laptop |
| idle | none | laptop off, a mug, the person paler |

- **Click an agent anywhere.** If its terminal is in one of your tabs, that tab comes up
  with the keyboard. If not, it opens in one window over your layout: a 40 px wooden plate
  with name, room, state and **Close**, over the live terminal. Drag it by the plate; it
  opens there next time. Click in the terminal to type. The next agent takes its place.
  The open agent's name is gold.
- **Close** puts the window away; the agent keeps running.
- **Click a room's name:** the agent there who is blocked opens, else the first.
- **An agent in the Herdr TUI** opens in the same window. The TUI shows a terminal to one
  such window at a time, so this one takes it, and World's page can take it back.
- **Click a building** in the Town, or a count: you go there, inside the panel.
- **Settings** and **Browser** open World's own page in your browser, as do links to
  GitHub. Hiring, merging and settings are done there.
- **Nothing moves by itself.** Hover lightens what can be clicked.
- **World is not installed:** the install command with a copy button, the guide, and
  **See an example**, made-up work under a line that says so. **Not running:** **Start
  World**. **Too old:** the version it needs, and `herdr-world update`. **Stopped
  answering:** the last picture stays, under a line that says since when.
- Each copy of the panel has a place of its own, and starts at its `place` after a restart.

## Built from

One mod, `world-panel`. A block without a `role` is the panel; `place` names the
building it starts with (`town`, `office`, `post`, `warehouse`, `shipyard`, `library`,
`university`, `observatory`, `apartments`, `center`). The window of an open agent is a
column of two blocks: the mod with `{role: "plate", terminal}`, and the terminal.

- `main.js` picks what a block is; `panel.js` is the bar and the place under it;
  there is a file per building. `world.js` finds and asks World, `feeds.js` keeps its
  last answers for every copy, `facts.js` holds the one `ls` answer, `desks.js` opens
  terminals, `demo.js` is the example. `name.js` has the folder's name.
- `mod.json` has its place (right, 400 px) and the palette entry **Herdr World**: a tab
  that starts at the Town. There is no `keys.json`; it needs no key.
- The files are those of the layout `herdr/herdr-world`, except `name.js` and
  `mod.json`. The other roles (`sign`, `empty` and one per building) are the layout's.
- `herdr` functions: `exec`, `hc`, `home`, `machines`, `checking`, `window`, `layout`,
  `panes`, `terminals`, `openOverlay`, `closeOverlay`, `shared`, `setShared`,
  `settings`, `theme`, `notify`, `run`. Commands: `pane.focus`, `terminal.kill`. No shipped mod is used.
- Art: `art/` is World's own, as SVG. People are four or five layers, tinted with
  `text_color`.
- Programs, on the computer that has World unless it says otherwise:

  | Program | When |
  | --- | --- |
  | `herdr-world --version` | until World is found, on `PATH` or in `~/.local/bin` |
  | `herdr-world ls --json` | every 10 s |
  | `hc server status`, `hc machine ls` (here) | every 60 s, to match machines |
  | `herdr-world pulls --json` | every 60 s in the Town, the Warehouse and the Shipyard |
  | `herdr-world shipyard list` / `show <repo>`, `--json` | every 2 / 5 min in the same three |
  | `herdr-world memory list … --json` | every 60 s in the Library |
  | `herdr-world memory read … --json` | when a book is opened |
  | `herdr-world profiles`, `harnesses`, `--json` | every 1 / 2 min in the University |
  | `herdr-world usage … --json` | in the Observatory and the City hall |
  | `herdr-world apartments … --json` | every 60 s in the Apartments, and on a search |
  | `herdr-world weather --json` | every 10 min in the Town |
  | `herdr-world open … --print --json` | on a click that opens World, or an agent in the Herdr TUI |
  | `hc run` / `hc get` / `hc kill` | when the window of an agent in the Herdr TUI opens and closes; it runs `herdr terminal attach` |
  | `curl` (here) | on a click that opens a World on another computer, to find an address this one can reach |
  | `herdr-world service restart` | only on **Start World** |

## Watch out

- **Never change the person's layout.** The panel opens agents with `pane.focus` or
  `openOverlay`, and calls `layout.set` only in World's own layout, known by its sign.
  An `id` alone does not tell: theirs may have a `desks` too.
- **`pane.focus` does not reach a terminal in a window.** It fails with "no such pane", so
  that terminal gets the keyboard on a click.
- **End a helper with its window.** An agent of the Herdr TUI is shown by a terminal of its
  own; `close()` on the plate ends it with `terminal.kill`, however the window went: the
  app still sends that command when it quits. Not when the same terminal
  was opened again meanwhile.
- **`on_size_change` tells a size with the app's zoom in it.** Divide by
  `settings().zoom` on every drawing: a zoom may change with no new size told.
- **A terminal has one size everywhere.** Opening one resizes it wherever else it shows.
  Never open one unasked.
- **A drawing has about 50 ms.** `terminals()`, `panes()` and `layout()` build their whole
  answer on every call: read them once for a drawing, never once for each agent.
- Names, colors, states, order and who needs you are World's. Do not work them out from
  the app's own `agents()`: World covers machines the app does not show.
- A chosen World on another computer is kept in the window's shared state as
  `herdr-world.from`, for every panel; one out of reach says so and is never swapped.
- A panel in a tab that is not showing still asks World for its counts. A minimized
  window asks every five minutes.
- `init()` runs for real during `herdr-app check`: show the example there, and run
  nothing.

## Done when

- `herdr-app check` passes, and `herdr-app status` has no errors with the panel on.
- In a copy of Herdr's own layout the panel stands on the right, and the layout's other
  blocks are as they were after every click.
- The number for you equals `needs_you` in `herdr-world ls --json`.
- An agent in a tab comes up in that tab; one in no tab opens in a window, and **Close**
  leaves it running.
- Every place reads well at 400 px, and at 1300 px in a tab, with the app's zoom at 1
  and at 1.5.
- With `herdr-world` off the `PATH` and out of `~/.local/bin`, and on no connected
  machine, the panel shows the install command.
