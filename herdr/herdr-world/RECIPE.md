# Herdr World

A window drawn as a small pixel-art town, with your coding agents in it. In the
**Office**, every machine is a building, every room a carpet and every agent a
person at a desk; click a desk and its live terminal opens beside the floor. The
**Library** shelves the instructions, rules and memory your agents read, and the
**Warehouse** stores what was merged and waits for the next release. All of it
comes from [Herdr World](https://herdr.world/), a separate program that must be
installed.

![Herdr World](preview.png)

## What you see

- **Sign**, across the top, 52 px, `#3a2f2b`: World's ram mark and "World" in
  gold `#ffd166`; the buttons **Office**, **Library**, **Warehouse** (the one
  showing is gold); on the right "3 need you", "3 working", "3 finished", each
  with Town's speech bubble, and **Open in browser**.
- **Office:** grass `#4a7d3b` with one building per machine, below each other.
  - The roof (34 px) has the machine's name and "7 agents in 3 rooms".
  - Reception: a wall with windows, a counter, and a red carpet `#b44a3f` where
    blocked agents (`!`) and then finished ones (`✓`) stand in World's order.
    Those that do not fit are a number, "+14".
  - Rooms on a plank floor, in the room's own color, rooms with agents first.
    The plate has the room's name, and "!2" in gold when two agents in it are
    blocked or have a question. Each desk is 140 by 158 px: the person, a
    laptop, the name, and what the agent is doing. Plain terminals are small
    chips under the desks.
- **Desks**, right of the floor, hidden until one opens: up to six live
  terminals, one column for one or two, two columns from three. Over each is a
  40 px wooden plate with name, room, state, **World** and **Close**.
- **Library:** a band of bookcases and night windows; a search box, one chip per
  machine and one per project; then three columns. The reading room has a table
  per project with its agents and how many files of each kind they read. The
  stacks have a shelf per project, one spine and one row per file. The right
  column is the open book, on paper `#f4ecd6`.
- **Warehouse:** a wall with hanging lamps, then one storey per GitHub
  repository: a lamp for the main branch, a crate per pull request merged since
  the last release, and the last releases as ships on blue water. Repositories
  with nothing stored are one line. Last, the World services running on this
  computer.

## How it behaves

| State | Bubble | At the desk |
| --- | --- | --- |
| blocked | orange `!` | |
| has a question | blue `?` | |
| finished | green `✓` | papers on the desk |
| working | `…` | a lit laptop |
| idle | none | laptop off, a mug, the person paler |
| unknown | none | laptop off, the person paler |

- **Nothing moves by itself.** Hover lightens what can be clicked, and a tooltip
  says what the click does.
- **Click a desk, a visitor or a chip:** its live terminal opens beside the floor
  and takes the keyboard. Its name turns gold on the floor. When the terminal is
  not one this app can show, World opens at that agent in the browser. A seventh
  desk replaces the one opened first.
- **Click a room's plate:** its agents' desks open (its terminals', if it has no
  agents) in place of the open ones, up to six.
- **Close** puts a desk away; the terminal keeps running. A desk whose terminal
  has ended puts itself away.
- **Click "need you":** World's Town opens in the browser, where questions are
  read and answered. This window has the number, not the questions.
- **Library:** a machine or project chip chooses what is shelved; the search box
  matches file names and paths; a row opens the file, read only. A table shows 8
  readers and a shelf 10 files until "Show all".
- **Warehouse:** a crate or a ship opens its GitHub page. "Show 3 more" opens the
  rest of a storey.
- **A machine that cannot be reached** stays, faded, and its desks do nothing.
- **World is not installed:** the install command with a copy button, the guide,
  and **See an example**, made-up work under a bar that says so. **World is not
  running:** **Start World**. **World is too old:** `herdr-world update`.
- If World stops answering, the Office stays for one more read under "World
  stopped answering 10m ago".

## Built from

`layouts/world.json`, no title bar, the sign drags the window:

```
root (column)
├─ sign        world-office {role: "sign"}, 52 px
└─ buildings (stack)
   ├─ office (row)
   │  ├─ floor     world-office {role: "floor"}
   │  └─ desks     (row, hidden while empty)
   ├─ library      world-library
   └─ warehouse    world-warehouse
```

An open desk is a column in `desks`: a `world-office {role: "plate", terminal}`
block over a terminal block. Opening one rewrites the layout with `layout.set`,
so open desks are still open after a restart. No shipped mod is used.

- `world-office`: `main.js` draws, `model.js` turns World's answer into buildings
  and edits the node tree, `look.js` gives each agent the person World's Town
  draws. `world-library` and `world-warehouse`: `main.js` and `model.js`. All
  three have `demo.js`, the example, which the prop `{"example": true}` shows.
- `world.js` (reading World, colors, notices) is the same file in all three;
  `look.js` is the same in two.
- Art: Town's pixel sprites as SVG, 2 px to the pixel. People are four or five
  layers, tinted with `text_color`.
- `herdr` functions: `exec`, `hc`, `home`, `checking`, `window`, `props`,
  `layout`, `terminals`, `notify`, `run`. Commands: `layout.set`,
  `layout.select`, `pane.focus`.
- Programs, all on this computer:

  | Program | When |
  | --- | --- |
  | `herdr-world --version` | until World is found, on `PATH` or in `~/.local/bin` |
  | `herdr-world ls --json` | every 10 s for the Office, 60 s for the Library |
  | `hc machine ls --json` | with the Office's `ls`, to match machines |
  | `herdr-world memory list … --json` | every 60 s |
  | `herdr-world memory read … --json` | when a book is opened |
  | `herdr-world shipyard list` and `show <repo>`, `--json` | every 60 s, or 6 s while World is still reading GitHub |
  | `herdr-world open … --print --json` | on a click that opens World; it returns the link |
  | `herdr-world service restart` | only on **Start World** |

The mods make no network requests of their own, read no files, ask for no password
and save nothing but the layout. World itself asks GitHub for the Warehouse.

## Watch out

- **Install World first:** `herdr-world` 0.4.0 or later on the computer that runs
  the Herdr app. Its service listens on your network by default, behind a login
  token; its [guide](https://github.com/IvoryHeart/herdr-world#quick-start) says
  how to change that.
- **A terminal has one size everywhere.** Opening a desk resizes that terminal in
  every other window that shows it. Never open one unasked.
- The first link opened in a browser asks you to log in. `herdr-world url` prints
  the login link; the layout never shows or stores it.
- Names, states, order and who needs you are World's. Do not work them out from
  the app's own `agents()`: World covers machines the app does not show.
- A terminal id such as `t7` is only unique on one core. Match World's host to a
  Herdr machine by core id (`aliases` in `ls`, `id` in `hc machine ls`), never by
  name. Rooms of the Herdr TUI are not terminals of this app: open World.
- A mod may only use files in its own folder, so shared files are copies.
- A read running while the layout changes can be cut off and never end. Time out
  the "already reading" mark (45 s here).
- `image()` draws an SVG once at its natural size: export it at the size shown.
  A percentage width on a scrolling element counts twice: size a box around it.
- `init()` runs for real during `herdr-app check`: show the example there, and
  run nothing.
- The Warehouse has no open pull requests; World's browser view has them.

## Done when

- `herdr-app check` passes for the three mods, and `herdr-app status` has no
  errors with the layout on.
- The number that needs you equals `needs_you` in `herdr-world ls --json`.
- Three desks opened by clicks stand in two columns, take typing, and **Close**
  leaves their terminals running. Ending a terminal removes its desk.
- With `herdr-world` off the `PATH` and out of `~/.local/bin`, each building shows
  the install command. With World's service stopped, **Start World** appears and
  nothing starts until it is clicked.
- The three buildings read well at 900 by 640 and 1600 by 1000.
