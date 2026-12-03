# Memory notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- The Library opens inside Town, in place (town notes: places that open in place). Its building, sign and the town center ring (**Buildings**) open it; Board's hub (**Memory**), an agent window's settings, Settings, the command box and the "Made" summaries switch to Town first and open it at their host and reader.
- Inside: the bar (search and **To fix**), the Reading room (bookcases for Yours and the projects, agents at tables, the **Made by agents** board) and one project's floor at a time; the **Made by agents** board lists artefacts (world-artefacts), and search covers them alongside memory.
- An agent opens its floor with What it reads; cases support live search, fresh reads and explicit revision-checked edits.
- CLI memory list/search/read/create/update/delete shares the API; memory demo --json is synthetic.
- TUI/core share adapters and host routing; Unix hosts need Python 3, Windows refuses.

**Code:**

- `server/src/memory/`
- `server/src/features/memory/` owns construction, RPC handlers and shared RPC/CLI verb declarations; the CLI resolves its service by typed feature key. Memory has no background lifecycle hooks.
- `web/src/world/memory/`
- `web/src/world/memory/memoryModel.ts` (an agent's label is its pane's published World `name`, else its pane ID), `web/src/world/memory/memoryTargets.ts`
- `web/src/world/town/TownLibrary.tsx` (the sign)
- In place: `web/src/world/town/TownLibraryInPlace.tsx` (the place: bar, floor and host picker in the path, controls per level, cards, the open request from other views), `web/src/world/town/townLibraryInside.ts` (reading-room cases, floors, a floor's source cases, seats and their boxes from the service's lists), `web/src/world/town/townLibraryInsidePaint.ts` (the cached picture of the reading room or the open floor, on the spec stage's parquet), `web/src/world/town/townLibraryInside.css`
- `web/src/world/memory/useLibrary.ts` (host, reader, catalog, live search: two characters and a pause), `web/src/world/memory/LibraryCards.tsx` (results, case, book, agents list with past readers, Made by agents cards), `web/src/world/memory/LibraryReading.tsx` (What it reads and To fix), `web/src/world/memory/libraryRequest.ts` (switch to Town and hand it the request), `web/src/world/memory/MemoryLibraryHost.tsx` (`openMemoryLibrary` from every view)
- `shared/memoryReaders.ts` (per-agent reading lists by kind with missing sources, things to fix and past readers, derived on the service)
- `web/src/world/memory/MemoryLibrary.browser.test.ts`
- `web/src/world/memory/memoryModel.test.ts`
- `server/src/memory/adapters.test.ts`
- `shared/memory.ts`
- `server/src/memory/service.ts`
- `server/src/memory/worker.py`
- `server/src/features/memory/cli.ts`, `server/src/features/memory/cli-args.ts`, `server/src/features/memory/cli-handler.ts` (CLI parsing, help, demo and admitted endpoint dispatch)
- `web/src/world/memory/LibraryArtefacts.tsx`, `artefactShelfClient.ts`, `artefactShelfModel.ts`, `artefactFixture.ts` (the "Made by agents" wing; see world-artefacts notes)
- `web/src/features/memory/mount.tsx`

**Tests:**

- `server/src/memory/service.test.ts`
- `server/src/memory/routing.test.ts`
- `server/src/features/memory/cli.test.ts`
- `web/src/world/memory/MemoryLibraryLifecycle.browser.test.ts`
- `web/src/world/town/townLibraryInside.test.ts`, `web/src/world/memory/libraryRequest.test.ts`, `web/src/world/memory/libraryArtefactReader.dom.test.tsx`; another view opening it in Town: `web/src/world/FeatureHosts.browser.tsx`
- Testing fixture: `web/src/world/town/libraryInPlace.fixture.tsx`

**Pitfalls:**

- Adapter support controls visibility, not a nonzero file count.
- Missing files can offer creation; browse-only .mdc rules cannot offer editing.
- The chosen connection/generation and reader fence every late result; never substitute a host.
- Unknown saves need a fresh read; only exact draft equality can adopt a new revision.
- Limits are contracts in spec.md; discovery is never proof a harness loaded those files.

## Usage reference

## Agent and project memory data

Contract: [World memory](spec.md).

The [memory service, API and CLI](../../../docs/memory-api.md) browse, search, read, add,
edit and delete harness memory on its owning local or SSH connection. Claude
instructions, rules and project/subagent memory, Codex instructions and v1/v2
Markdown memory, and Pi instructions share one model for TUI and core. Documented
instruction/memory candidates also cover OpenCode, GitHub Copilot CLI, Cursor,
Qwen Code, Droid, Kimi, oh-my-pi, Kilo, Hermes, Qoder CLI, Antigravity CLI, Grok, Devin and Mastra Code
([sources and limits](../../../docs/memory-api.md#discovery-and-load-evidence)). Sources
show current project/agent sharing; entries show bytes, modification time, a
30-day age hint and per-harness default load candidates or shadowing. Unknown
harnesses and missing/refused sources are explicit. Discovery cannot prove what
an already running agent loaded; per-process overrides, imports, trust, custom
fallback names and project settings can change that. Reload in the harness after
editing; generated Codex memory can be regenerated by the harness.

Every service call requires an immutable connection ID and observed generation
(`herdr-world ls --json` now includes `connection_generation`). Writes require
`--user-action`; update/delete need a current read revision, and deletes also
require `--yes`. Conflicts preserve the current file; an unknown write outcome
requires a fresh read. Nothing retries a write automatically. Contents stay on
the owning host and in private responses, without a World content cache, index,
Board copy or telemetry. The Library (below) is the browser's view of this data.

The Unix host needs Python 3; Windows, symlinks, hardlinks, special/binary/non-UTF-8
files and non-Markdown entries refuse. Cursor/oh-my-pi `.mdc` rules are readable
and searchable with those same protections; editing remains limited to `.md`. Discovery stops at 32 projects, 128 agents,
256 sources and 512 entries, four directory levels, and 256 KiB per file. Search
is literal and case-insensitive, with a 2 MiB scan budget and 100 results. Partial
results say `truncated`, skipped reads are counted, and each host request has a
15-second deadline. `herdr-world memory demo --json` creates and cleans up an
isolated synthetic fixture for sharing, old memory, CRUD, refusals and limits.

### The Library

- Library entries and the Town sign appear only for hosts, projects and agents
  with an observed harness whose memory adapter exists. Unsupported harnesses
  never appear as “0 memories”; an empty or unsupported-only project has no
  Library entry. Supported harnesses still offer their missing files to create.
  The [testing fixture](../../../docs/memory-api.md#discovery-and-load-evidence) includes
  OpenCode and an unsupported-only project, plus a no-capable-host switch.
- A host with no such agent (every agent stopped) still offers the Library while
  agents made something there: it opens on **Made by agents** alone, says memory
  shows again when an agent with memory starts, and never reads the host's
  memory. `memoryHostsOf` publishes every live host, marking these
  `memory: false`; `libraryHosts()` (memoryClient.ts) is the one list every
  entry point uses. Try it with `?memoryFixture=gone`.
- Open it from Town's **library**, right of the town center on the first street,
  or from the town center's ring (**Buildings** → **Library**): Town dims, the
  camera settles on the building and its front opens into the Reading room
  with the search bar focused. Board's hub (**Memory**, on the selected agent
  or workspace), an agent window's settings (**Memory**), Settings (**Agents**
  → **Library (memory)**, or search "memory"), the command box and the "Made"
  summaries switch to Town and open it there at their host and reader.
  A phone stands the library there too: pan right from Town's first view.
  The library's sign counts files, stale files and shared files across up to four
  hosts, read at most every five minutes; it never shows contents.
- The Reading room has a bookcase for **Yours** and one per active project
  (at most 3, then **More**; 2 on a phone), each under a plaque on a beam with
  its name and one line (files, and what to fix in amber). Bright books are
  real files, muted books filler, a grey flat book a skipped file. The
  **Made by agents** board (its plaque: count and newest age) opens Made by
  agents; a phone draws no board and has **Made by agents** in the bar.
- Agents sit at the table in front of their project's bookcase, newest
  activity first, in the read pose, at most 2 per table with a nameplate (no
  nameplates on a phone); the rest are one **+ N more** plate, which opens the
  agents list with the search field focused. Past readers end that list.
  Typing finds agents by name, harness or project (`searchAgents` in
  `memoryModel.ts`, `agentMatches` in `useLibrary.ts`), listed as **Agents**
  above the matching books. Agents whose harness has no memory adapter are one
  "N not read here" note, never a seat.
- A bookcase or its plaque goes up to that project's floor (or Yours): the path
  reads Town › Library › the floor ▾ and its host, and the floor's name
  switches floors. A floor has one bookcase per source holding only its files
  (a source with no file yet is a dashed outline) and one table of 6 agents (4
  on a phone), then **+ N more**. Pressing a case opens its card; with no agent
  chosen the floor's card lists its files.
- Pressing an agent (its seat, its nameplate, or its line in a list or search
  results) opens its floor with **What it reads** beside the house: totals (at
  start, when needed, skipped, missing) and every file it loads grouped as
  From Yours, Instructions, Rules, Memory and Subagents, each with its state in
  words. The agent is outlined in gold with a lit nameplate, its books gold and
  the rest dimmed. The lists and missing sources are the service's; discovery
  cannot prove what a running agent already loaded.
- **To fix** lists what the service derives from the catalog: a project with
  no instructions, a hidden or empty file, and a file unchanged in 30 days,
  each with the agents it affects. Pressing a line opens its floor with the
  file marked and keeps the list beside it.
- Long lists and cases scroll in the shared in-place scroll area
  (`TownInPlaceScroll`, town notes), never in a second one.
- **Past readers** (at the end of the agents list) are Apartments residents
  whose harness reads memory, newest first, from the chosen connected host
  only, with its project and when it moved out (a project no longer here reads
  "(gone)"); they show only shelves the catalog already holds.
- Shelves group files by source, `MEMORY.md` first. Each file shows its size, its
  age (stale after 30 days) and who else reads it. Refused sources and files say
  why; a missing instruction file offers **Create** and a missing memory folder
  (a fresh project) offers **Add the first note**, which creates the folder;
  truncated lists and searches say they show the first ones only. Conditional
  rule descriptions explain when the harness may read them; load candidates
  are never receipts from a running session. MDC rule books are read-only.
- Opening a book reads it fresh from its host. **Edit** then **Save** writes it
  with the revision you read. If the file changed meanwhile, the save is refused,
  your text stays and **Load latest** shows theirs. When World can't tell whether a
  write landed, it reads the file again: if the host has your text it says
  Saved; otherwise your text stays on the revision you started from, so saving
  again is refused if anyone else changed the file. **Delete** asks
  first, focused on its button, with **Keep it**; deleting a topic says if
  `MEMORY.md` still lists it. **+** on a shelf adds a note, reminding you to add
  Claude topics to `MEMORY.md`. Reload the harness to pick up changes.
- **Search** runs as you type, after two characters and a short pause, over the
  chosen reader's files and what agents made: found books glow on their
  shelves (still, without a loop, under reduced motion) and the results card
  lists them; tap a match to open it. **Back to shelves** clears it. Choosing
  another reader or host drops a search still under way and clears its results.
- The Library stays on the host it opened on or you picked in the location
  path's host picker. If that host disconnects, it says the host's memory is
  unavailable and offers the other hosts; it never shows another host's agent
  in its place. Back, Escape and the path step out one level at a time: the
  card, then the floor, then the Library; on a phone every card is a bottom sheet and a book has its own
  **Back** to the case. Opening the Library reads the host again. File
  contents are never cached; only the sign's counts are.
- To try it without real memory, open World with `?memoryFixture`: a synthetic
  host with two projects, four agents, shared, stale, shadowed, empty, missing and
  refused files. The page drops the parameter at once; edits stay in the page.
  `?memoryFixture=crowd` adds thirty more Claude readers (reader-01 …
  reader-30) to try many agents.
  Saving text that contains `[uncertain]` acts out a write whose outcome is
  unknown while someone else edits the file.
