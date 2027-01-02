# Herdr World

A window drawn as a small pixel-art town, with your coding agents in it. Every
machine is an office building, every room a carpet and every agent a person at a
desk; click a desk and its live terminal opens beside the floor. Around the offices
stand a post office for what waits for you, a warehouse of pull requests, a shipyard
of releases, a library of what your agents read, a university, an observatory for
limits, apartments for finished agents and a city hall for what it all used. All of
it comes from
[Herdr World](https://herdr.world/), a separate program that must be installed:
**Herdr World 0.4.1 or later**.

![Herdr World](preview.png)

## What you see

- **Sign**, across the top, 52 px, `#3a2f2b`: World's ram mark in gold `#ffd166`; a
  tab per building (the one showing is gold); on the right "3 for you", "4 working"
  and "3 finished", each with Town's speech bubble; which computer's World this is,
  when there is a choice; **Open in browser**. Under 1500 px the counts lose their
  words, and then the tabs scroll.
- **Town:** the sky by the hour and the weather, then grass and streets with World's
  buildings where World's own Town has them. World sends the arrangement (`town` in
  `ls`): rows of places, what stands at a row's right end, and what lies along the
  right edge. Today that is Post office, City hall, University, Library and
  Observatory with the Warehouse at the right end; the machines' offices in the
  middle of the second row; Apartments below; and the Shipyard's sea, 216 px, down
  the right side, with how many projects have a release, and the newest
  ship of up to four of them. When
  a row is a little too long the whole town is drawn smaller, down to three
  quarters; longer than that, it goes on in a second street, in the same order. Each building has a
  wooden sign with its name, what is in it, and "!3" in orange when something there
  needs you. Offices wear their machine's color.
- **Office:** World's buildings, below each other: one per machine, or per runtime
  when World groups them so.
  - The roof has the building's name and "7 agents in 3 rooms". Rooms of a runtime
    World cannot reach now (the Herdr TUI stopped while the core runs) stay as
    World last saw them, paler, with "not reachable"; the roof adds "; 2 not
    reachable, as World last saw them" and the town's building ", 2 not reachable".
  - Reception: a wall with windows, a counter, and a red carpet `#b44a3f` where
    blocked agents (`!`) and then finished ones (`✓`) stand in World's order.
    Those that do not fit are a number, "+14". The carpet always ends inside the
    floor: on a narrow one it moves left over the counter, so someone still shows.
  - Rooms on a plank floor, in the room's own color, rooms with agents first. Each
    desk is the person, a laptop, the name, and what the agent is doing. Plain
    terminals are small chips under the desks; a chip whose terminal asked
    something has the blue `?`.
- **Desks**, right of the floor, hidden until one opens: up to six live terminals,
  one column for one or two, two columns from three. Over each is a 40 px wooden
  plate with name, room, state and **Close**.
- **The other buildings** share a frame: a band of the building's wall with its
  name plate, then its content.
  - **Post office:** who waits for you, and who finished. There is a letter
    for every blocked agent and every question World counts, also one asked
    from a plain terminal (drawn as its laptop) or from no terminal here
    ("A question for you", which opens at that question in World), each with
    how long it has waited.
  - **Warehouse:** a storey per GitHub repository. Its open pull requests are crates
    in World's six bays, then what is merged and waits for a release.
  - **Shipyard:** a pier per GitHub repository with a release, on blue water
    `#2f6f9f`; one line names those without. Its board
    says how main's checks are and how much waits to sail; its last releases are
    ships, a sloop for a pre-release. Last, the World services running beside this.
  - **Library:** the reading room, with a table per project; the stacks, with a
    shelf per project; and the open book, in the app's own light or dark colours.
  - **University:** the saved agents ready to hire, and each machine's harnesses
    with their sign-in, skills and MCP servers.
  - **Observatory:** each account's limits as bars, a light mark where even use
    would be now, and World's words for the pace.
  - **Apartments:** finished agents, newest first, with a search.
  - **City hall:** tokens, time, waiting, pull requests and cost, for today or
    seven days, by room, project or agent.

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
- **Click an agent anywhere** (a desk, a visitor, a chip, a letter in the Post
  office, a reader in the Library, a row in the City hall): its live terminal opens
  beside the Office floor and takes the keyboard. A seventh desk replaces the one
  opened first. A desk whose terminal ends (its program or its runtime stopped,
  as the Herdr TUI's agents' viewers do with it) is put away with a word saying so.
- **An agent in the Herdr TUI** opens the same way. The TUI shows a terminal to one
  such window at a time, so the desk takes it from World's page, and World's page can
  take it back; the desk then closes. The agent keeps working either way.
- **A terminal that cannot open** gives a notice that says why. It never opens a
  browser instead.
- **Click a room's plate:** its agents' desks open (its terminals', if it has no
  agents) in place of the open ones, up to six.
- **Close** puts a desk away; the terminal keeps running. A desk whose terminal has
  ended puts itself away.
- **Settings**, at the top right of every building, opens World's own settings page for
  it in the browser. World chooses the page; nothing is set or kept here.
- **Questions** are answered in the agent's terminal, or in World: this window has
  the number, not their text.
- **Hiring, teaching, resuming and merging** are done in World. A finished agent in
  the Apartments has no terminal; clicking it says so.
- **The browser opens** only for Settings, **Open in browser** on the sign, and
  links to GitHub.
- **A machine that cannot be reached** stays, faded, and its desks do nothing.
- **World is not installed:** the install command with a copy button, the guide,
  and **See an example**, made-up work under a bar that says so. **World is not
  running:** **Start World**. **World is too old:** every
  building says it needs a newer World, which version, and `herdr-world update`; if
  only one building's command is missing, only that building says so.
- If World stops answering, what it last said stays, in every building and on the
  open desks' plates, for as long as it is stopped, under "World stopped answering
  just now" (later "… 10m ago") with **Start World**. The town reads most often, so
  a building with a slower read of its own is marked as soon as the town's read
  finds World stopped. World that never answered names nobody on a plate: "World is
  not answering".

## World on another computer

World is looked for on this computer first, then on the machines Herdr is connected
to. On those the same commands run over Herdr's own connection, two at a time and
half as often. World needs no open port, and no login or token is kept here. The
choice is the sign block's prop `world`: a machine's name, or `""` for this
computer. A chosen World that is out of reach says so; it is never swapped for
another, but every building offers the way back to this computer's World (and
to the other machines'), also when its machine was removed from Herdr. The prop `program` names another World program to run, such as a preview.

## Built from

`layouts/world.json`, no title bar, the sign drags the window:

```
root (column)
├─ sign        {role: "sign"}, 52 px
└─ buildings (stack)
   ├─ town        {role: "town"}
   ├─ office (row)
   │  ├─ floor    {role: "office"}
   │  └─ desks    (row, hidden while empty)
   └─ post, warehouse, shipyard, library,
      university, observatory, apartments, center
```

Every block is the one mod `world`, and its `role` prop says which. (A block without one
is all of them in one, for a window of your own:
[`herdr-world-panel`](../herdr-world-panel/RECIPE.md) is the same mod under its own name.) An open desk is
a column in `desks`: a `{role: "plate", terminal}` block over a terminal block.
Opening one rewrites the layout with `layout.set`, so open desks are still open
after a restart. An agent in the Herdr TUI has no terminal in this app, so its desk
holds a helper: a terminal that runs the TUI's own `herdr terminal attach`, labelled
`world.desk` with the agent and `world.float` so World does not list it as a desk.
**Close** ends the helper, never the agent. No shipped mod is used.

- `main.js` picks the role; there is a file per building, listed in `places.js`.
  `name.js` has the folder's name. `world.js` finds and asks
  World, `feeds.js` keeps its last answers for all blocks (only the building on show
  reads), `facts.js` holds the one `ls` answer, `look.js` gives each agent the person
  World's Town draws, `demo.js` is the example (the sign's prop `{"example": true}`).
- Art: `art/` is drawn by World's build from Town's own painters, as SVG. People are
  four or five layers, tinted with `text_color`.
- `herdr` functions: `exec`, `hc`, `home`, `machines`, `checking`, `window`,
  `layout`, `terminals`, `settings`, `theme`, `notify`, `run`. Commands: `layout.set`, `layout.select`,
  `pane.focus`, `window.*`.
- Programs, on the computer that has World unless it says otherwise:

  | Program | When |
  | --- | --- |
  | `herdr-world --version` | until World is found, on `PATH` or in `~/.local/bin` |
  | `herdr-world ls --json` | every 10 s |
  | `hc server status`, `hc machine ls` (here) | every 60 s, to match machines |
  | `herdr-world pulls --json` | every 60 s in the Town, the Warehouse and the Shipyard |
  | `herdr-world shipyard list` / `show <repo>`, `--json` | every 2 / 5 min in the Town, the Warehouse and the Shipyard; `show` only for repositories with a release, or when GitHub cannot say, four at a time |
  | `herdr-world memory list … --json` | every 60 s in the Library |
  | `herdr-world memory read … --json` | when a book is opened |
  | `herdr-world profiles`, `harnesses`, `--json` | every 1 / 2 min in the University |
  | `herdr-world usage … --json` | in the Observatory and the City hall |
  | `herdr-world apartments … --json` | every 60 s in the Apartments, and on a search |
  | `herdr-world weather --json` | every 10 min in the Town |
  | `herdr-world open … --print --json` | on a click that opens World, or an agent in the Herdr TUI; it returns the links and the program that shows the terminal |
  | `hc run` / `hc get` / `hc kill` | when a desk of an agent in the Herdr TUI opens and closes; it runs `herdr terminal attach` on the computer World names |
  | `curl` (here) | on that click, to find the link this computer can reach |
  | `herdr-world service restart` | only on **Start World** |

The mod reads no files, asks for no password and saves nothing but the layout. World
itself asks GitHub for the Warehouse and the Shipyard.

## Watch out

- **Install World first.** An older World is known by its `ls --json`,
  which has no `town`; `NEEDS_WORLD` in `world.js` is only the number shown. A
  World before 0.4.2 lists no `asks` and no room or building `needs_you`: its
  agents' marks are the letters, and rooms and buildings show no `!N`.
  World's service listens on your network by default, behind a login token; its
  [guide](https://github.com/IvoryHeart/herdr-world#quick-start) says how to change
  that.
- **A drawing has about 50 ms.** The app stops a slower one, keeps the old picture
  under a notice ("interrupted"), and clicks on that picture do nothing. `terminals()`
  and `layout()` build their whole answer on every call: read them once for a
  drawing, never once for each agent. The view tries a stopped drawing
  again, three times at most.
- **A terminal has one size everywhere.** Opening a desk resizes that terminal in
  every other window that shows it. Never open one unasked.
- The first link opened in a browser asks you to log in. `herdr-world url` prints the
  login link; the view never shows or stores it.
- Names, colors, states, order and who needs you are World's. Do not work them out
  from the app's own `agents()`: World covers machines the app does not show.
- Buildings and the counts at the top are `town` in `ls`: an agent at work that also
  asks something counts in both. A room's `!N` is its `needs_you` in `ls`, a
  building's its `needs_you`, and "N not reachable" its `unreachable_rooms`; the view
  counts none of them itself.
- A terminal id such as `t7` is only unique on one core. Match World's host to a
  Herdr machine by core id (`aliases` in `ls`, `id` in `hc machine ls`), never by
  name; without a match say that the machine is not connected.
- When another World is chosen, drop every answer of the last one, late ones too.
- A mod may only use files in its own folder.
- A read running while the layout changes can be cut off and never end. Time out the
  "already reading" mark (45 s here).
- `on_size_change` tells a size with the app's zoom in it: divide by `settings().zoom`.
- `image()` draws an SVG once at its natural size: export it at the size shown. A
  percentage width on a scrolling element counts twice: size a box around it.
- `init()` runs for real during `herdr-app check`: show the example there, and run
  nothing.

## Done when

- `herdr-app check` passes, and `herdr-app status` has no errors with the layout on.
- The number for you equals `needs_you` in `herdr-world ls --json`.
- Three desks opened by clicks stand in two columns, take typing, and **Close**
  leaves their terminals running. Ending a terminal removes its desk.
- An agent in the Herdr TUI opens as a desk from the Post office, and is still
  running after **Close**.
- Every text reads clearly with the app in light and in dark.
- With `herdr-world` off the `PATH` and out of `~/.local/bin`, and on no connected
  machine, each building shows the install command. With World's service stopped,
  **Start World** appears and nothing starts until it is clicked.
- With World only on a connected machine, the sign says "on <machine>" and a desk
  there opens as a live terminal here.
- The buildings read well at 900 by 640 and 1600 by 1000.
