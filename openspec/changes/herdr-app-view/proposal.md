## Why

The Herdr desktop app draws windows from layouts and mods. People who work there
leave it to see their town: who waits, what is ready to merge, which limits run
low. World can be a window of that app, as it is a page of the browser.

## What Changes

- **A new view, the Herdr app view**: Town's street and nine places (Office, Post
  office, Warehouse, Library, University, Observatory, Apartments, City hall and
  the street itself) in the Herdr app, with desks that open as live terminals. It
  is one of World's views and only displays World.
- **World installs it**: `herdr-world integration install herdr-app`, with
  `uninstall`, `status` and `sync` beside the harness integrations, and `export`,
  which prints an installer for a computer without World.
- **World on another computer**: the view runs World's command over Herdr's own
  connection to that machine. World keeps its one origin and opens no port.
- **Facts the command line lacked**: `herdr-world pulls`, `profiles` and
  `apartments`; colours, looks and harness names in `ls`; pace words in `usage`;
  links other computers can use in `open`. All are read-only and are World's own
  published facts.

## Impact

- `herdr/`, `scripts/herdr-app/`, `server/src/cli/integration-herdr-app.ts`,
  `server/src/features/{pulls,profiles,apartments,open,usage}/`,
  `server/src/world/world-cli-ls.ts`.
- No stored data, no new network listener, no browser change.
