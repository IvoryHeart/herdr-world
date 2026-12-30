# Memory notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file. Per-host file access is delivered; sections remain planned: [towns-per-host](../../changes/towns-per-host/specs/world-memory/spec.md) reads memory through the host's runtime, with no Python on any host.

**Surfaces:**

- The Library opens inside Town, in place (town notes: places that open in place). Its building, sign and the town center ring (**Buildings**) open it; Board's hub (**Memory**), an agent window's settings, Settings, the command box and the "Made" summaries switch to Town first and open it at their host and reader.
- Inside: a lamplit reading hall: the circulation desk (search and project chips), the Reading room (a table per project, every reader with its Instructions · Rules · Memory counts, the Visitors' book of past readers), the Stacks (bookcases for Yours, each project and Agents) and the desk (open book, reader's card, results, or the **Made by agents** notice board); the board lists artefacts (world-artefacts), and search covers them alongside memory.
- Pressing a reader lights the books it reads and opens its card; search is live, books are read fresh and edits are explicit and revision-checked.
- CLI memory list/search/read/create/update/delete shares the API; memory demo --json is synthetic.
- TUI/core share adapters and host routing. No interpreter is needed on a host. Linux/macOS support full editing; Windows core has native project-file reads and a read-only Library until safe file operations arrive.

**Code:**

- `server/src/agent/harness-folders.ts`, `server/src/memory/adapters.ts`, `server/src/memory/engine.ts` and `server/src/memory/files.ts` consider all detected user configurations, including native profiles. The Library groups shared project files by path.

- `server/src/memory/`; projects come from `server/src/world/projects.ts` (with `server/src/world/project-identity.ts`)
- `server/src/features/memory/` owns construction, RPC handlers and shared RPC/CLI verb declarations; the CLI resolves its service by typed feature key. Memory has no background lifecycle hooks.
- `web/src/world/memory/`
- `web/src/world/memory/memoryModel.ts` (an agent's label is its pane's published World `name`, else its pane ID), `web/src/world/memory/memoryTargets.ts`
- `web/src/world/town/TownLibrary.tsx` (the sign)
- In place: `web/src/world/town/TownLibraryHall.tsx` (the place on the shared in-place mechanism, search keys, light, compare, phone tabs and `Esc` order, the open request from other views), `web/src/world/town/LibraryHallDesk.tsx` (the header band with host picker and Close, the circulation desk's search and project chips), `web/src/world/town/LibraryHallPanes.tsx` (Reading room, Visitors' book, Stacks, reader's card), `web/src/world/town/LibraryHallSide.tsx` (notice board, results, open book), `web/src/world/town/LibraryHallParts.tsx` (name tags, counts, spines, icons), `web/src/world/places/library/model.ts` (seats, tables, counts, lighting, compare, cases and spines from the service's lists), `web/src/world/town/townLibraryHallPaint.ts` (the pixel art: tables, lamps, readers and cases, day and night), `web/src/world/town/townLibraryHall.css` with `townLibraryHallStacks.css` and `townLibraryHallBook.css` (imported in that order)
- `web/src/world/memory/useLibrary.ts` (host, reader, catalog, live search: two characters and a pause), `web/src/world/memory/MemoryBook.tsx` (the open book: Read by, Edit, Save, Delete, Load latest), `web/src/world/memory/libraryRequest.ts` (switch to Town and hand it the request), `web/src/world/memory/MemoryLibraryHost.tsx` (`openMemoryLibrary` from every view)
- `shared/memoryReaders.ts` (per-agent reading lists by kind with missing sources, things to fix and past readers, derived on the service)
- `web/src/world/memory/MemoryLibrary.quick.browser.test.ts`
- `web/src/world/memory/memoryModel.test.ts`
- `server/src/memory/adapters.test.ts`
- `shared/memory.ts`
- `server/src/memory/service.ts`
- `server/src/memory/engine.ts`, `files.ts`, `windows.ts` (Bun file checks, runtime file ports and native Windows reads); `adapters.ts` owns harness folder discovery
- `server/src/host-access/{host,stat,facts,reach}.ts` (generation-bound routes, capability gate, shared GNU/BSD parser and published reach)
- `server/src/host-access/host.test.ts` covers Library reads on a busy macOS core. World limits concurrent environment lookups and retries a read up to twice when core explicitly refuses to start it because all command slots are full. Persistent failures show the operation and safe reason in the Library and service log. Writes are never retried.
- `server/src/memory/remote.test.ts`, `remote-tui-{gnu,uutils}.test.ts`, `remote.cases.ts`, `windows.test.ts`, `library.cases.ts`; `server/src/host-access/{core,tui}-{library-read,library-update,library-create,host-operations}.live.test.ts`, `scripts/test-hosts.ts`, `scripts/test-hosts/suites.ts`, `.github/workflows/host-files.yml` (both minimal runtime hosts)
- `server/src/features/memory/cli.ts`, `server/src/features/memory/cli-args.ts`, `server/src/features/memory/cli-handler.ts` (CLI parsing, help, demo and admitted endpoint dispatch)
- `web/src/world/memory/LibraryArtefacts.tsx`, `artefactShelfClient.ts`, `artefactShelfModel.ts`, `artefactFixture.ts` (the "Made by agents" wing; see world-artefacts notes)
- `web/src/world/memory/memoryFixtureSwitch.ts` (the `?memoryFixture` switch and the services the Library and its shelf read through while it is on; the synthetic host, `memoryFixture.ts` and `artefactFixture.ts`, loads with its first read, keeping it out of World's startup load), `web/src/world/testing/memoryFixtureNames.ts` (the synthetic agents' names)
- `web/src/features/memory/mount.tsx`

**Tests:**

- `server/src/memory/service.test.ts`
- `server/src/memory/routing.test.ts`
- `server/src/features/memory/cli.test.ts`
- `web/src/world/memory/MemoryLibraryLifecycle.quick.browser.test.ts`
- `web/src/world/places/library/model.test.ts`, `web/src/world/memory/libraryRequest.test.ts`, `web/src/world/memory/libraryArtefactReader.dom.test.tsx`; another view opening it in Town: `web/src/world/FeatureHosts.browser.tsx`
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

World uses Bun on its own computer, hc file APIs and argv commands on other core hosts, and individual quoted commands on TUI-only hosts. Contained project links work; external links, hardlinks, special/binary/non-UTF-8 files and non-Markdown entries refuse. Windows core reads known project instruction files through the native API and shows an explicit read-only reason; unavailable folders and metadata are named. Try the read-only view with `?memoryFixture=windows`. Cursor/oh-my-pi `.mdc` rules are readable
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
  entry point uses; it keeps its identity while the hosts it offers are the
  same, so the World view's Library, which rebuilds its place when its host
  choice changes, settles with two or more hosts (it re-rendered without end
  before). Try it with `?memoryFixture=gone`.
- Open it from Town's **library**, right of the town center on the first street,
  or from the town center's ring (**Buildings** → **Library**): Town dims and
  the Library opens over it as a lamplit reading hall
  (`docs/design/library/`), with the search field focused. Board's hub
  (**Memory**, on the selected agent or workspace), an agent window's settings
  (**Memory**), Settings (**Agents** → **Library (memory)**, or search
  "memory"), the command box and the "Made" summaries switch to Town and open
  it there at their host and reader. A phone stands the library there too:
  pan right from Town's first view. The library's sign counts files, stale
  files and shared files across up to four hosts, read at most every five
  minutes; it never shows contents.
- The hall uses Town's shared location path: **Back**, Town › Library, the
  host picker and **Close** (`Esc` steps back). It stays open while Town zooms and pans
  underneath and closes only through Close (the shared in-place `stepTo(0)`).
- The **circulation desk** holds search and the project chips (the first
  five, then **More projects**; **All** shows every one). A chip narrows the
  readers, cases and lines to that project. A project is World's
  (`server/src/world/projects.ts`): the agent's own folder's repository, its
  worktrees included, else the plain folder; never the room's name.
- The **Reading room** has one table per project, the most recently active
  project first, each reader most recently active first. Every reader is
  listed; a table's art draws at most 12 lamps. A name tag shows the reader's
  harness and its **Instructions · Rules · Memory** counts from the service's
  reading list; a kind its harness has no shelf of is a disabled "–" whose
  label says so, never zero. Agents whose harness has no memory adapter are
  not seated.
- Pressing a name lights that reader: its books light on the Stacks, the rest
  dim, and the **reader's card** opens on the desk with Instructions, Rules
  and Memory tabs (each file with its load state) and **Not counted** (hidden,
  empty, refused). A count opens the card on that tab; pressing the same name
  again puts the light out. **Only X's books** hides the others;
  **Compare with…** picks a second reader and marks books A, B or AB, with
  Only A, Only B and Both on the card. The lists and missing sources are the
  service's; discovery cannot prove what a running agent already loaded.
- The **Visitors' book** ends the reading room: Apartments residents whose
  harness reads memory, newest first, from the chosen connected host only,
  with its project. Choosing one stamps its card Past reader and lights only
  shelves the catalog already holds; when its project is gone the card says
  its project's shelves show again when an agent with memory runs there.
- The **Stacks** hold a bookcase for **Yours**, one per project (projects
  with readers first) and **Agents** (named subagent memory), each with a
  plaque, a shelf per source and a row per book (kind, name, load badge,
  age). With more than four projects every case after the first project
  starts shut; **Open all cases** opens them.
- The desk on the right shows the top of what is open: an open book, a made
  thing, the reader's card, the search results or, with nothing open, the
  **Made by agents** notice board. At 1179 px and below it floats over the
  Stacks and the board has its own button; on a phone **Readers**,
  **Shelves** and **Made** tabs switch the pane and the book, card and made
  thing are bottom sheets.
- Long lists and cases scroll in the shared in-place scroll area
  (`TownInPlaceScroll`, town notes), never in a second one.
- The catalog's **things to fix** stay in the API (`fixes`); the hall does
  not show them.
- Shelves group files by source, `MEMORY.md` first. Each book row shows its
  load badge and age (stale after 30 days); the open book adds its size and
  who reads it. Refused sources and files say
  why; a missing instruction file offers **Create** and a missing memory folder
  (a fresh project) offers **Add the first note**, which creates the folder;
  truncated lists and searches say they show the first ones only. Conditional
  rule descriptions explain when the harness may read them; load candidates
  are never receipts from a running session. MDC rule books are read-only.
- Opening a book reads it fresh from its host and lights its readers' lamps;
  **Read by** lists its live and past readers. **Edit** then **Save** writes it
  with the revision you read. If the file changed meanwhile, the save is refused,
  your text stays and **Load latest** shows theirs. When World can't tell whether a
  write landed, it reads the file again: if the host has your text it says
  Saved; otherwise your text stays on the revision you started from, so saving
  again is refused if anyone else changed the file. **Delete** asks
  first, focused on its button, with **Keep it**; deleting a topic says if
  `MEMORY.md` still lists it. **Add a note** on a shelf adds one, reminding you to add
  Claude topics to `MEMORY.md`. Reload the harness to pick up changes.
- **Search** runs as you type, after two characters and a short pause (`/` or
  any printable key in the hall goes into the field), over the host's files,
  readers and what agents made. Results list **Readers**, **Books**,
  **Lines** and **Made by agents**; ↑, ↓ and Enter pick one, and matching
  books carry a still mark on the Stacks. A new query, another reader or
  another host drops a search still under way.
- The Library stays on the host it opened on or you picked in the header's
  host picker. If that host disconnects, it says the host's memory is
  unavailable and offers the other hosts; it never shows another host's agent
  in its place. `Esc` closes the top layer first: the edit, the book, the
  card, the search text, the light, then the Library. Opening the Library
  reads the host again. File contents are never cached; only the sign's
  counts are.
- To try it without real memory, open World with `?memoryFixture`: a synthetic
  host with two projects, four agents, shared, stale, shadowed, empty, missing and
  refused files. The page drops the parameter at once; edits stay in the page.
  `?memoryFixture=crowd` adds fifty-six more Claude readers (reader-01 …
  reader-56), sixty in all, to try a reading room that scrolls.
  Saving text that contains `[uncertain]` acts out a write whose outcome is
  unknown while someone else edits the file.
