## Implementation and focused evidence

- [x] Draw the town and its nine places from World's command line, with a built-in example.
- [x] Open desks as live terminals, on this computer and on a connected machine, matched by core id.
- [x] Open agents of the Herdr TUI as desks too, from every building, through the program `open --json` names; open the browser only for Settings and links.
- [x] Keep every text readable in light and dark; a test measures it.
- [x] Reuse Town's painters for the pictures; fail a test when they drift.
- [x] Add `pulls`, `profiles` and `apartments`; add colours, looks, harness names and terminal ids to `ls`, pace words to `usage` and network links to `open`.
- [x] Add `integration install|uninstall|status|sync|export` for `herdr-app`, refusing files World did not write.
- [x] Read World on a connected machine, checked with two isolated cores.
- [x] Name the first World version that will do, and say so with an older one.
- [x] Say plainly when World is missing, stopped, too old or out of reach.
- [x] Keep the town's arrangement in one shared list, lay browser Town out by it, publish it in `ls` and stand the view's buildings by it.
- [x] Give every building a link to its page of World's Settings, with `open settings <place>` owning which page that is.
- [x] Update the integration guide, the README, the recipe and the capability notes.
- [x] Fix forward from the 0.4.1 end-to-end test: install again after an uninstall of a view the app ran, a way back to this computer's World when the chosen machine is gone, and a letter with its age for every question World counts (`ls` lists `asks`), the last view kept while World is stopped, rooms of an unreachable runtime marked, and a carpet that fits a narrow window.
- [x] One World window: Town, Board and Desk in one stack, Spaces as Herdr's own layout, a dock of live terminals, every place a piece that can stand alone, the same states in every piece, read-only towards agents.
- [x] A Town to play in: buildings open in place, one at a time, an action card from the shared table, a Needs you drawer, keys for next, terminal, open, find and back.
- [x] Lift and move a desk through World's move command, by drag or `M`, asking before a room's last desk closes it; Start World acts on the World the window reads; the palette's way back is Herdr's own "Layout: World".

## Acceptance

- [ ] Full PR CI, independent review and owner acceptance on a real second computer; archive after acceptance.
