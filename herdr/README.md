# Herdr World in the Herdr app

[`herdr-world/`](herdr-world/) is a layout for the
[Herdr desktop app](https://herdr.dev/gallery/): World's Office, with desks that
open as live terminals, its Library and its Warehouse.
[`RECIPE.md`](herdr-world/RECIPE.md) says what it shows, what it runs and how it
is built.

It is a separate thing from the Herdr TUI plugin (`herdr-plugin.toml`), and the
World installer does not add it.

## Add it

1. [Install World](../README.md#quick-start) on the computer that runs the Herdr
   app. The layout shows the command if World is missing.
2. Copy the layout and its mods into the app's folder:

   ```sh
   cp -R herdr/herdr-world/layouts herdr/herdr-world/mods ~/.config/herdr-app/
   ```

3. In the app, press `ctrl-shift-l` until World shows. The key goes through your
   layouts in turn, so it also takes you back; yours stay as they were.

Opening a desk resizes that terminal wherever else it is shown. To remove the
layout, delete `layouts/world.*` and the three `mods/world-*` folders.

## Change it

- `bun run test scripts/herdr-mod.test.ts` tests it without the app or World.
- `herdr-app check <mod folder>` is the app's own check. It writes type files into
  the folder it checks, so check a copy: set `HERDR_APP_HOME` to a scratch folder
  and copy `layouts/` and `mods/` into it.
- `world.js` and `look.js` are copies in each mod that uses them. Change all.
- Keep `RECIPE.md` in step with the files. `preview.png` shows the built-in
  example only: never a real host, path, project or agent name.
- The layout shows what World decided. If it needs a fact World's command line
  does not give, add it to World, not here.
