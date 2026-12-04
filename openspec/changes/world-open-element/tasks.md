# Tasks

## 1. Point the owner at any part of World (#1383)

- [x] 1.1 One kind registry in `shared/worldOpen.ts`: agent, room, question, library and view.
- [x] 1.2 Resolve ids through World:
  - not found, ambiguous (matches listed) and offline refusals;
  - exit codes 4, 3 and 2.
- [x] 1.3 Deliver to the page that saw the owner last, or to every page with `--all`:
  - print the link;
  - `--print` prints the link only;
  - an unverified caller gets the link only.
- [x] 1.4 The browser opens a target through search's own open path:
  - from the service's control, a link or a notification worker;
  - views that can't show a kind say so.
- [x] 1.5 The Library opens a memory entry or artefact by its ID.
- [x] 1.6 Skill section, help and tests:
  - resolution, delivery, CLI, browser open path;
  - views equal World's views.
