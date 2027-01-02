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

## D8. The panel is the view under another name

Herdr's gallery lists layouts and mods apart. A person with a window of their own
wants one block, not another window.

- A block of the view's mod without a role is the panel: every place in one, with a bar
  to go from one to the next. No second drawing of a place exists.
- The gallery's folder needs real files, so `herdr-app:build` writes them from the
  layout's mod. Only the name and the first place in a window differ; a test fails on
  any other difference.
- It has a name of its own, `world-panel`. The installer refuses a `mods/world` it did
  not write, so a mod of that name would block World's layout later.
- The person's layout is theirs. Terminals open in the tab they are in or in one window
  over the layout, and the chosen World is kept in the window's shared state.

Rejected: a mod per building (ten folders with the same art and the same reads), and a
symbolic link between the folders (the gallery and a download show a file, not a folder).
