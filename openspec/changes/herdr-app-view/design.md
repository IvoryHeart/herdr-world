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

A terminal's address is unique on one core only. World's host lists its core ids and
Herdr lists each machine's; the view joins them by id, never by name. A terminal the
app cannot show, such as a Herdr TUI pane, or one on a core the two do not both
name, opens in World's page instead.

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

Answering questions, hiring, teaching, resuming, merging and settings open World.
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
- Sizes, gaps and where a long row wraps belong to each view.
