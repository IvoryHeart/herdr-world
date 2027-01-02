## Why

The Herdr desktop app draws windows from layouts and mods. People who work there
leave it to see their town: who waits, what is ready to merge, which limits run
low. World can be a window of that app, as it is a page of the browser.

## What Changes

- **A new view, the Herdr app view**: Town itself and nine places (Office, Post
  office, Warehouse, Shipyard, Library, University, Observatory, Apartments and
  City hall) in the Herdr app, with desks that open as live terminals. It
  is one of World's views and only displays World.
- **World installs it**: `herdr-world integration install herdr-app`, with
  `uninstall`, `status` and `sync` beside the harness integrations, and `export`,
  which prints an installer for a computer without World.
- **World on another computer**: the view runs World's command over Herdr's own
  connection to that machine. World keeps its one origin and opens no port.
- **One arrangement of the town**: the order of its places moves from the browser's
  lot files to one shared list. Browser Town is laid out by it and looks the same;
  `ls` publishes it; the new view stands its buildings by it.
- **Facts the command line lacked**: `herdr-world pulls`, `profiles` and
  `apartments`; colours, looks and harness names in `ls`; pace words in `usage`;
  links other computers can use in `open`. All are read-only and are World's own
  published facts.
- **One World window and a Town to play in**: Town, Board, Desk and Spaces in one
  window, live terminals docked at its right, buildings that open in place, an
  action card, a Needs you drawer and keys. Every place is a piece that can stand
  alone in a Herdr block. The view stays read-only towards agents.

## Impact

- `herdr/`, `scripts/herdr-app/`, `server/src/cli/integration-herdr-app.ts`,
  `server/src/features/{pulls,profiles,apartments,open,usage}/`,
  `server/src/world/world-cli-ls.ts`, `shared/townPlan.ts`,
  `web/src/world/town/townCivicRow.ts`.
- No stored data, no new network listener, and no visible change in the browser.
