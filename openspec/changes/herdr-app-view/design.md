## D1. The view reads World's command line

A mod is JavaScript that can run programs; it has no World session. The command
line already carries World's object to agents, checks the caller by its private
token and stays on loopback. So the view reads only `herdr-world … --json`.

A fact it needs and cannot read joins World's answer. The view never works out a
name, colour, look, order or verdict: that is how it stays equal to Town.

Rejected: a browser token in the mod (a secret in a layout folder), and a web view
(mods draw natively and have none).

## D2. Another computer, over Herdr's connection

The app is often on a laptop and World on a workstation. Herdr already connects the
two, and an app may run a program on a connected machine. The view runs the same
command there.

- World opens no port and issues no token; the laptop stores no secret.
- The command runs as the user, on World's own computer, with the token file there.
  It can do what that user can already do over that connection.
- The person's choice of World is kept in their layout. A World out of reach is
  reported and never replaced by another.
- Herdr runs few commands at once per machine, so the view runs at most two and
  reads a connected machine half as often.

Rejected: opening World to the network for this, and a second World on the laptop
(two Worlds would disagree).

## D3. Terminals are matched by core

A terminal's address is unique on one core only. `ls` names the core each
runtime was seen to be (`core_id`), since one machine can have several, and Herdr lists
each machine's; the view joins them by id, never by name. A terminal the
app cannot reach, on a core the two do not both name, is reported; no browser opens.

An agent on the Herdr TUI has no core terminal. Its desk is a helper: a core terminal
that runs Herdr's own `terminal attach`. `herdr-world open agent … --json` names that
program and which computer runs it, because World knows the connection's sockets and
session; the view builds no Herdr command itself.

- Herdr gives a terminal to one such viewer at a time. The desk takes over, as
  World's page does, and either can take it back. A desk that loses it closes.
- A pane id can be another agent's later, or in another World. A helper is known by
  World, connection and Herdr's own terminal id, and is started only when World still
  resolves the pane to that terminal in the same generation.
- A helper that is not shown, because it came late or another World was chosen, ends.
- The helper carries the label World already hides (`world.float`), so it is never a
  desk of its own. Closing the desk ends the helper only.
- A Windows host gets no program, and the view says so.

Rejected: opening World's page for these agents. Most agents run in the TUI, so most
clicks left the app.

## D4. World's program carries the view

The files are embedded in the program, so view and command line are the same
version. The installer writes only its own `layouts/world.*` and `mods/world/`,
marks them, and refuses to replace a file it did not write. It looks at every file
before it changes one. Updating World refreshes
the view only where it is installed. `export` prints the same files as a shell
script, so a laptop without World can take them over the same connection. One set of
tests holds both installers to the same rules. The script puts its marker in place
first and finishes it last, so one cut short is finished by the next.

## D5. Town's art, drawn once

Town paints pixels on a canvas. The build runs those painters on a small canvas that
writes SVG, and a test fails when the pictures and Town differ.

## D6. What stays in World

Hiring, teaching, resuming, merging and settings are done in World; a question is
answered in its agent's terminal or in World. Only Settings, the sign's one link and
GitHub links open a browser.
The view shows how many questions wait, not their text.

Every building has a Settings link. The view names the building; World's own list
(`shared/placeSettings.ts`) names the page, and a test checks that Settings has it.

## D7. The town's arrangement is World's

Which places stand together, and in what order, was arithmetic spread over the
browser's lot files: no other view could read it. It is now one list
(`shared/townPlan.ts`): rows of places, what stands at a row's right end, and what
lies along the town's right edge.

- The browser's civic row takes its order from the list; a test lays out real towns
  and checks the other rows and the edge against it.
- `ls` publishes the list, and the Herdr app view stands its buildings by it. That
  view has no order of its own, so changing the list changes both.
- Which runtimes stand in which building, under "Group runtimes", is World's too
  (`standingRuntimes` in `shared/hostGrouping.ts`), used by the browser's Town and
  published in `ls` with Town's counts of agents at work and finished.
- A building's look and chosen colour are published too (`townThemeIndex`), so its roof
  is the one browser Town draws.
- Sizes, gaps and where a long row wraps belong to each view.

## D8. One window of pieces

The view was ten tabs, one per place. It is now one layout: a strip, a stack of
Town, Board and Desk, and a dock of live terminals. Spaces is the person's own
Herdr layout, so the view never redraws terminals Herdr already draws.

- Every building, room, desk and agent is a piece, written once. A block names it
  (`{mod:"world", props:{piece:"library"}}`), so the palette can put Needs you or a
  building beside any terminal. A room and an agent at their desk are named by
  World's key (`{piece:"room", room}`, `{piece:"agent", agent}`); the Office and a
  room draw each desk on show as a nested agent piece, and a piece that says what
  it draws redraws only when that changed, so news about one agent redraws one desk.
- One reader and one selection serve a window. They live in the mod's memory, not in
  Herdr's shared state, which every window and runtime would see; they survive a
  layout switch, which restarts pieces. So do the open building, the typed search
  and each floor's scroll handle (`play/scrolls.js`), so a building is where it was
  left after Spaces and back.
- The open view comes back from Herdr's own `layout()` after a restart.
- A live terminal is always its own block, so the app, not the view, draws it.

Rejected: one layout per view (a switch would restart every terminal), and keeping
the selection in Herdr's shared state (it is not a fact other windows should share).

## D9. Playing in place

Town opens a building on its plot instead of in a tab, as a game opens a house
without leaving the street. The view animates the opening itself. The action card
takes its actions and their order from `shared/townCard.ts`, its keys from
`shared/townKeys.ts`, `N`'s step through who needs you (World's order) from
`shared/townNext.ts` and a room's opening shift from `shared/makeRoom.ts`: rules
World's Town has, written small in `shared/` so browser Town and the app agree;
what the app cannot do stays in place, dimmed. Moving a desk is World's move
command: a drag onto a room or `M` and a room list send `agent move` with the
desk's connection, generation and the room it was shown in, ask before a room's
last desk closes it, and show the result from World's next `ls`. Those
addresses are pinned when the move starts and sent unchanged; once World shows
the desk or a room differently the move is stale and nothing is sent. The app has no
drag payload, so the view tracks the press and the room under the pointer
itself. `ls`'s contract version says whether World has the command.
