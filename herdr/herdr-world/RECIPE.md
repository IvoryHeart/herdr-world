# Herdr World

A window drawn as a small pixel-art town, with your coding agents in it. Every
machine is an office building, every room a carpet and every agent a person at a
desk; click a building and it opens on its plot, click a desk and its live terminal
docks at the right. Around the offices
stand a post office for what waits for you, a warehouse of pull requests, a shipyard
of releases, a library of what your agents read, a university, an observatory for
limits, apartments for finished agents and a city hall for what it all used. All of
it comes from
[Herdr World](https://herdr.world/), a separate program that must be installed:
**Herdr World 0.4.1 or later**.

![Herdr World](preview.png)

## What you see

- **Strip**, across the top, 52 px, `#3a2f2b`: World's ram mark in gold `#ffd166`;
  **Town · Board · Desk · Spaces** (the one showing is gold); on the right "3 for
  you", "4 working" and "3 finished", each with Town's speech bubble; which
  computer's World this is, when there is a choice; **Open in browser**. Under
  1500 px the counts lose their words, and then the names scroll. **Spaces** is your
  own Herdr layout, unchanged; the palette's "Layout: World" comes straight
  back, and `ctrl-shift-l` steps through every layout, World's among them.
- **Board** and **Desk** are World's views of the same names; here each is a short
  note with a button that opens it in World's page.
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
  - **A building opens in place:** it grows on its plot, its neighbours slide
    sideways and the streets below slide down; closing it puts every one back
    exactly. One is open at a time: opening another closes the first. A tall one
    scrolls under its name, which stays at the top. Nothing zooms. The Town starts
    with your agents' Office open.
  - **The card**, at the bottom centre, is what is selected and its nine actions,
    always in the same places, from World's shared table. What this window does
    not do stays in its place, dimmed, and says "Do this in World's page";
    **Open in World** opens it there.
  - **Needs you**, a thin drawer at the right: who waits, oldest first.
- **Office**, open in the Town or alone in a tab: World's buildings, below each other: one per machine, or per runtime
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
    desk is the person, a laptop, the name, and what the agent is doing. About 60
    full desks are drawn at most: a fuller room shows the desks that need you first,
    then the rest as "+14". Plain
    terminals are small chips under the desks; a chip whose terminal asked
    something has the blue `?`.
- **Dock**, right of the view, hidden until a desk opens: up to six live terminals,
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

- **Keys** in the Town: `N` / `Shift+N` the next / previous agent that needs you;
  `T` docks its terminal, and `T` again goes to its tab in your own Herdr layout
  when the terminal is herdr-core's; `Enter` opens; `M` moves; `/` finds; `Esc`
  goes one step back (a move's list or question, then Find, then the selection,
  then the open building). Letters
  typed into a docked terminal, the find box or a building's own search stay there; when a docked terminal
  closes, the keyboard comes back to the view. Clicking the grass only clears the
  selection; `Esc` or a click on an open building's name closes it.
- **Moving a desk** is World's move command, as on World's page. Drag a desk onto
  another room: past a few pixels it lifts and fades, the rooms it can go to get a
  light edge, the one under the pointer a gold one, and a line at the top says
  "Drop on a room to move … · Esc cancels". Or select it and press `M` (or **Move
  to…** on the card): a list of the rooms of its own computer and runtime, in
  World's order, under their buildings; click one. Either runs `herdr-world agent
  move` with the desk and room as World names them (connection, generation and id)
  and the room the desk was in, then reads `ls` again, so Town, Board and Desk all
  show it where World put it. World refuses to move a room's last desk; the window
  then asks "Close <room>?" and only **Move and close the room** sends it again with
  `--allow-close-room`. A plain terminal has no desk to move. A World without the
  move command (its `ls` has no `contract_version`) moves nothing: the desk does
  not lift, and `M` says World needs `herdr-world update`.
- **Read only towards agents:** apart from moving desks, this window answers,
  chats, marks done, starts, bins and pairs nothing.
- **Nothing moves by itself.** Hover lightens what can be clicked, and a tooltip
  says what the click does.
- **Click an agent anywhere** (a desk, a visitor, a chip, a letter in the Post
  office, a reader in the Library, a row in the City hall): its live terminal docks
  at the right of the view and takes the keyboard. A seventh desk replaces the one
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
choice is the strip block's prop `world`: a machine's name, or `""` for this
computer. A chosen World that is out of reach says so; it is never swapped for
another, but every building offers the way back to this computer's World (and
to the other machines'), also when its machine was removed from Herdr. The prop `program` names another World program to run, such as a preview.

**Start World** starts the World this window reads, on the machine it reads it
from: the one it read last, not the nearest a fresh look would find. World's own
service is the installed World, so with `program` set it runs the strip block's
prop `start` instead, a command run with `sh -c` on that machine (the preview's own
start script, say). Without `start` it starts nothing and says to start that World
the way it was started. `herdr-world update` keeps `world`, `program` and `start`.

## Built from

`layouts/world.json`, no title bar, the strip drags the window:

```
root (column)
├─ sign        {piece: "strip"}, 52 px
└─ world (row)
   ├─ views (stack)
   │  ├─ town     {piece: "town", view: true}
   │  ├─ board    {piece: "board", view: true}
   │  └─ desk     {piece: "desk", view: true}
   └─ dock (row, hidden while empty)
```

Every block is the one mod `world`, and its `piece` prop says which
(`pieces/registry.js`; a layout from before names it `role`). Any block, tab or pane
can hold one piece alone, `{mod: "world", props: {piece: "library"}}`: the palette
opens each building in a tab and "World: Needs you" beside the focused pane. A room
and one agent at their desk stand alone by World's key, `{piece: "room", room}` and
`{piece: "agent", agent}`; the Office and a room draw every desk on show as a nested
agent piece, so news about one agent redraws that desk alone. An open
desk is a column in `dock`: a `{piece: "plate", terminal}` block over a terminal
block. Opening one rewrites the layout with `layout.set`, so open desks and the view
on show are still there after a restart. The window's selection, open building and
docked terminal are kept in the mod's memory (`play/memory.js`), never in Herdr's
shared state, so they outlast a layout switch; so do the typed searches and each
floor's scroll handle (`play/scrolls.js`). An agent in the Herdr TUI has no terminal in this app, so its desk
holds a helper: a terminal that runs the TUI's own `herdr terminal attach`, labelled
`world.desk` with the agent and `world.float` so World does not list it as a desk.
**Close** ends the helper, never the agent. No shipped mod is used.

- `main.js` picks the piece; there is a file per building. `town.js` is the Town and
  the open building, `pieces/` its inside, the card, the Needs you drawer, a room
  and an agent, `play/` the
  selection, the keys, the actions and the opening in place, `views/` Board and
  Desk. `play/rules/` is built from World's `shared/` rules (`townKeys`,
  `townCard`, `townNext`, `makeRoom`) by `bun run herdr-app:build`. `world.js` finds and asks
  World, `feeds.js` keeps its last answers for all blocks (only the building on show
  reads), `facts.js` holds the one `ls` answer, `look.js` gives each agent the person
  World's Town draws, `demo.js` is the example (the sign's prop `{"example": true}`).
- Art: `art/` is drawn by World's build from Town's own painters, as SVG. People are
  four or five layers, tinted with `text_color`.
- `herdr` functions: `exec`, `hc`, `home`, `machines`, `checking`, `window`,
  `layout`, `layouts`, `terminals`, `notify`, `run`, `nextCommand`, `props`,
  `settings`, `theme`. Commands: `layout.set`, `layout.select`, `layout.switch`,
  `agent.focus`, `pane.focus`, `window.*`; the palette adds `tab.new` and
  `pane.split`.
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
  | `herdr-world agent move <desk> <room> --expected-room <room> --json` | on a drop or a room picked after `M`; again with `--allow-close-room` only after **Move and close the room** |
  | `herdr-world service restart`, or `sh -c <start>` when `program` is set | only on **Start World** |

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
- A block that wakes because another block changed the selection runs in that
  block's call: an entity, timer or focus made there goes with it. Make nested
  pieces in the holder's own `init`, and do delayed work from its own timers.
- Palette commands reach every block of the window: send typed commands and let only
  the block they name act on them.
- A layout switch starts every piece again. Keep what must outlast it in module
  memory, and read the view on show from `layout()` after a restart. A scroll
  handle has no setter: keep the handle itself, and make a new one if the app
  released it.
- A piece with `shape()` redraws only when that string changed. Leave nested
  desks out of it by key, or every desk's news redraws the whole view.
- A read running while the layout changes can be cut off and never end. Time out the
  "already reading" mark (45 s here).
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
- The buildings read well at 900 by 640 and 1600 by 1000, and at 125% zoom in a
  900 px window nothing is cut off.
- The Library opens in place and `Esc` puts the street back exactly; three docked
  terminals survive Desk → Spaces → back; after **Close**, `N` works without a click.
- With 60 desks open no drawing says "interrupted".
