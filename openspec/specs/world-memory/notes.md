# Memory notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- The Library opens inside Town, in place (town notes: places that open in place). Its building, sign and the town center ring (**Buildings**) open it; Board's hub (**Memory**), an agent window's settings, Settings, the command box and the "Made" summaries switch to Town first and open it at their host and reader.
- Inside: the search bar, the Reading room (agents at tables by project, the shared bookcases, the **Made by agents** board) and **All shelves** above it; the **Made by agents** board lists artefacts (world-artefacts), and search covers them alongside memory.
- Name tags select an agent's reading list; shelves support live search, fresh reads and explicit revision-checked edits.
- CLI memory list/search/read/create/update/delete shares the API; memory demo --json is synthetic.
- TUI/core share adapters and host routing; Unix hosts need Python 3, Windows refuses.

**Code:**

- `server/src/memory/`
- `server/src/features/memory/` owns construction, RPC handlers and shared RPC/CLI verb declarations; the CLI resolves its service by typed feature key. Memory has no background lifecycle hooks.
- `web/src/world/memory/`
- `web/src/world/memory/memoryModel.ts` (an agent's label is its pane's published World `name`, else its pane ID), `web/src/world/memory/memoryTargets.ts`
- `web/src/world/town/TownLibrary.tsx` (the sign)
- In place: `web/src/world/town/TownLibraryInPlace.tsx` (the place: search bar, host picker in the path, name tags, controls, cards, the open request from other views), `web/src/world/town/townLibraryInside.ts` (seats, tables, floors, wall cases and their boxes from the service's lists), `web/src/world/town/townLibraryInsidePaint.ts` (the cached room and floors pictures), `web/src/world/town/townLibraryInside.css`
- `web/src/world/memory/useLibrary.ts` (host, reader, catalog, live search: two characters and a pause), `web/src/world/memory/LibraryCards.tsx` (results, shelf, book, what it reads, Past readers, Made by agents cards), `web/src/world/memory/libraryRequest.ts` (switch to Town and hand it the request), `web/src/world/memory/MemoryLibraryHost.tsx` (`openMemoryLibrary` from every view)
- `shared/memoryReaders.ts` (per-agent reading lists by kind and past readers, derived on the service)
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
- The Reading room seats up to twelve agents at tables by project, newest
  activity first, in the read pose; fewer when the tables would not fit inside
  the house, and the last seat then says **+ N more** (`librarySeating`). Only
  seated agents have a name tag; the tags keep to the room below the house and
  scroll there. **+ N more** (its seat or its tag) opens the full list and
  readies the search field: typing finds agents reading there by name, harness
  or project (`searchAgents` in `memoryModel.ts`, `agentMatches` in
  `useLibrary.ts`), listed as **Agents** above the matching books; choosing one
  ends the search and opens What it reads. Pressing an agent (its seat, its
  name, or its line in a list) goes up to **All shelves** with its books marked;
  a count stays in the Reading room. Each seated
  reader has a name tag below the building with three counts (Instructions,
  Rules, Memory; I, R, M on a phone), lengths of the service's lists: a count
  shows that kind's files for the agent, the name shows **What it reads** —
  files read at start, files read when needed and files skipped, shadowed
  ("Hidden by another file") or empty. Discovery cannot prove what a running
  agent already loaded. Agents whose harness has no memory adapter are one
  "N not read here" note, never a tag.
- The back wall holds the shared bookcases (yours and the active projects,
  then **More projects**) and the **Made by agents** board. A bookcase, or its
  label, goes up to its floor; an unframed floor's label frames it. **All shelves** grows floors upward above the house: Yours, up to
  six projects (active first, then by latest change), **More projects**, then
  Agents (named subagent memory); empty floors are left out. A floor shows its
  shelf cards beside it on a laptop; on a phone a shelf opens a bottom sheet.
  **Reading room** steps down; zooming out past three quarters of the open
  level's zoom steps out one level.
- **Past readers** lists Apartments residents whose harness reads memory, newest
  first, from the chosen connected host only, with its project and when it moved out
  (a project no longer here reads "(gone)"); it shows only shelves the catalog
  already holds.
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
  card, then All shelves, then the Library; on a phone every card is a bottom sheet and a book has its own
  **Back** to the shelf. Opening the Library reads the host again; the refresh
  button reads it again on demand. File contents are never cached; only the
  sign's counts are.
- To try it without real memory, open World with `?memoryFixture`: a synthetic
  host with two projects, four agents, shared, stale, shadowed, empty, missing and
  refused files. The page drops the parameter at once; edits stay in the page.
  `?memoryFixture=crowd` adds thirty more Claude readers (reader-01 …
  reader-30) to try many agents.
  Saving text that contains `[uncertain]` acts out a write whose outcome is
  unknown while someone else edits the file.
