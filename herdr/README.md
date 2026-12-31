# Herdr World in the Herdr app

The Herdr app view is one of World's views, next to Town, Board and Desk. It
draws World's town in the [Herdr desktop app](https://herdr.dev/gallery/), as one
window: a town you can play in, arranged as World arranges it, whose Office, Post
office, Warehouse, Shipyard, Library, University, Observatory, Apartments and City
hall open in place, with desks that dock as live terminals. The palette also opens
each building, or "Needs you", on its own beside your terminals.
[`RECIPE.md`](herdr-world/RECIPE.md) says what it shows, what it runs and how it
is built.

It is a separate thing from the Herdr TUI plugin (`herdr-plugin.toml`).

## Add it

1. [Install World](../README.md#quick-start), and open the Herdr app once.
2. Run:

   ```sh
   herdr-world integration install herdr-app
   ```

3. In the app, open the palette and choose **World: back to World**, or press
   `ctrl-shift-l` until World shows. The key goes through your layouts in turn,
   Herdr's own first (such as its Windows 98 one); yours stay as they were.
   **Spaces** on World's strip takes you to your own layout, and the palette brings
   World back.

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

3. Choose **World: back to World** in the palette. The sign says **on <machine>**; click it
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
- Keep `RECIPE.md` in step with the files.
- `bun scripts/herdr-app/preview.ts` draws `preview.png`, the picture in Herdr's
  gallery, from the layout itself. Run it after changing how a building looks. It
  needs Linux with the Herdr app, `hc`, `Xvfb` and ImageMagick, and runs an app of
  its own on a screen of its own: your window, terminals and World are left alone.
  The picture shows made-up work only: never a real host, path, project or agent
  name.
- The view shows what World decided. If it needs a fact World's command line does
  not give, add it to World, not here.
