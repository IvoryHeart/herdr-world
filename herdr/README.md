# Herdr World in the Herdr app

The Herdr app view is one of World's views, next to Town, Board and Desk. It
draws World's town in the [Herdr desktop app](https://herdr.dev/gallery/): the
town itself, arranged as World arranges it, the Office with desks that open as live
terminals, and the Post office, Warehouse, Shipyard, Library, University,
Observatory, Apartments and City hall.
[`RECIPE.md`](herdr-world/RECIPE.md) says what it shows, what it runs and how it
is built.

It is a separate thing from the Herdr TUI plugin (`herdr-plugin.toml`).

There are two ways to have it, both in Herdr's gallery:

- [`herdr-world/`](herdr-world/RECIPE.md) is a **layout**: a whole window drawn as the
  town. World installs it, as below.
- [`herdr-world-panel/`](herdr-world-panel/RECIPE.md) is a **mod**: one block with the
  same places, for a window you already have. Ask an agent to add it from that
  folder.

## Add the layout

1. [Install World](../README.md#quick-start), and open the Herdr app once.
2. Run:

   ```sh
   herdr-world integration install herdr-app
   ```

3. In the app, press `ctrl-shift-l` until World shows. The key goes through your
   layouts in turn, Herdr's own first (such as its Windows 98 one), so it also
   takes you back; yours stay as they were.

`herdr-world update` keeps it in step with World. `herdr-world integration
uninstall herdr-app` removes it, and later updates leave it out.

Opening a desk resizes that terminal wherever else it is shown.

## World on another computer

The app on your laptop can show the World of a computer it is connected to. World
needs nothing new for this: no port, no login and no token on the laptop. The view
runs World's command on the other computer, over Herdr's own connection.

1. Connect the two in Herdr, if they are not yet: `hc machine add <host>`.
2. On the laptop, take the view from the other computer's World:

   ```sh
   hc exec --on <machine> -- sh -lc 'herdr-world integration export herdr-app' | sh
   ```

3. Press `ctrl-shift-l` until World shows. The sign says **on <machine>**; click it
   to go to the next computer that has World.

Run step 2 again after World is updated there. **Open in browser** and
**Settings** open World's page only
if this computer can reach it: when World listens on its own computer alone, the
view says so.

## Change it

- `bun run test scripts/herdr-mod.test.ts` tests it without the app or World.
- `bun run herdr-app:build` redraws the pictures from Town's own art and lists the
  files World's program carries. Run it after changing either.
- `herdr-app check <mod folder>` is the app's own check. It writes type files into
  the folder it checks, so check a copy: set `HERDR_APP_HOME` to a scratch folder
  and run `herdr-world integration install herdr-app` with it.
- `herdr-world-panel/mods/` is written by the same command from the layout's mod: never
  edit it by hand. Only its name and its place in a window differ, and the test fails
  when anything else does.
- Keep both `RECIPE.md` files in step with the files.
- `bun scripts/herdr-app/preview.ts` draws the layout's `preview.png`, its picture in
  Herdr's gallery, from the layout itself; with `panel`, the mod's. Run it after changing how a building looks. It
  needs Linux with the Herdr app, `hc`, `Xvfb` and ImageMagick, and runs an app of
  its own on a screen of its own: your window, terminals and World are left alone.
  The picture shows made-up work only: never a real host, path, project or agent
  name.
- The view shows what World decided. If it needs a fact World's command line does
  not give, add it to World, not here.
