## Why

An agent that finished something could only describe where it is. The owner
then had to find it in World. Agents need one command that shows the owner
exactly the part of World they mean (#1383).

## What Changes

- New agent command `herdr-world open <kind> <id>`. It shows one element of
  World in the World browser page the owner used last, or with `--all` in
  every open page. It prints a link that does the same; `--print` prints only
  the link.
- Kinds: an agent (`--chat`, `--terminal` or `--files`), a room, a question, a
  Library entry and a view. They are registered in one place
  (`shared/worldOpen.ts`), beside the search kinds.
- World resolves the id against its published object:
  - World names, `pane:`, `tab:` and `workspace:` IDs;
  - ask IDs;
  - each host's memory and artefact IDs.
- Refusals:
  - nothing found: exit 4;
  - an ambiguous id: exit 3, listing the matches;
  - an offline host: exit 3;
  - a malformed command: exit 2.
- `open` never changes anything. It is allowed for any CLI caller, but World
  shows the element only for a verified caller. An unverified caller gets the
  link only, and the link carries no token.
- Each view shows the element as choosing it in search does, through the same
  open path:
  - Town, Board, Desk and Code open the agent's or room's window, on the
    view asked for;
  - Spaces shows the terminal;
  - Needs you shows the question at its card;
  - the Library opens its reader on the entry.
  Where a view can't show a kind, it says so.
- The herdr-world skill gains "Point the owner at something" (skill
  version 13).

## Impact

- Server:
  - `server/src/features/open/` (resolve, CLI, delivery);
  - presence keeps each page's last sighting
    (`server/src/features/presence/register.ts`);
  - `server/src/cli/world.ts` adds a bare `--print` output;
  - `server/src/cli/world-skill.ts`.
- Shared: `shared/worldOpen.ts`.
- Web:
  - `web/src/world/worldOpen.ts` and `web/src/world/WorldFoundationApp.tsx`
    (one `openFound` path for search and open);
  - `web/src/taskNotifications.ts` (link hash and worker messages);
  - `web/src/world/memory/MemoryLibrary.tsx` (opens a memory entry).
- No new persisted data: the last sighting is held in memory per browser
  socket.
