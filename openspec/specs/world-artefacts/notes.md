# Artefacts notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- The Library is the home: its **Made by agents** board in the Reading room (on a phone, which draws no board, the bar's **Made by agents** button) opens a card listing one host's artefacts, newest first, filtered by the Library's reader (everything, a project, an agent). Each row shows kind, title, maker, project and age, with "deleted" and "guess" marks; a gone maker reads "name (gone)".
- The Library's search bar finds artefacts as you type by title, kind, maker, project and path or link ("Made by agents N found", above memory results).
- Picking one opens it in the Library's card: Markdown, text, images and PDFs; **Open in Files** (a file, opened in a live agent's Inspector, Files view) and **Open link** (a new tab).
- Town's Library sign adds "N made". Settings and Cmd+K find the Library by "made", "artefacts" or "reports".
- Desk cards, Town peeks and Chat show a **Made N** summary with the latest one or two titles; it switches to Town and opens the Library on that agent. Desk rows show "N made".
- Chat shows only the **Made N** line; artefacts are not drawn as cards among the messages (#1847). The Library lists each one. The one exception is a file a harness sent itself (below), which keeps its card at the time it was sent.
- A harness's native send-file call (Claude Code's SendUserFile, `SEND_FILE_TOOLS` in `server/src/agent/artefacts.ts`) is evidence `native_send` with the call's caption. Its Chat card says it was sent in that harness and offers **Share to Chat** (`world.shares.adopt`, [Chat notes](../world-surfaces/chat/notes.md)). With **Settings → Agents → Files your agents send → Show in Chat**, a verified send lands in Chat by itself once (`server/src/features/shares/register.ts`, `onListed` in `server/src/world/artefact-shelf.ts`). Another harness's send-file tool joins `SEND_FILE_TOOLS`.
- herdr-core agents show artefacts too: core answers `agent_quest.list`.
- A host whose agents have all stopped keeps its Library while they made something: Town's sign reads "N made", the town center, Board, Settings and Cmd+K open it, and it shows only **Made by agents** (a note says memory shows again when an agent with memory starts; search looks through the made things only). A file is read through its maker's room, else any room World shows on that host.
- Testing switch: `?memoryFixture` adds a synthetic shelf with a report, a published link, a guessed link, a deleted file and an image whose maker has gone. `?memoryFixture=gone` is the same host after every agent stopped: no memory, every maker gone.

**Code:**

- `shared/harnessRegistry.ts` declares the internal directories that `server/src/agent/artefacts.ts` excludes under default and alternate harness folders. `server/src/agent/artefacts.test.ts` checks both kinds.

- `shared/agentArtefacts.ts` (record, kinds, wire check, shelf)
- `server/src/agent/artefacts.ts` (discovery and presence)
- `server/src/agent/session-projection-cache.ts` (derived with the quest; creator room), `server/src/agent/artefacts.ts` (a fold that a long transcript's retired records extend: `server/src/agent/session-tail.ts`)
- `server/src/agent/herdr-conversation.ts` (`agent_quest.list` rows)
- `shared/coreHostMethods.ts`, `server/src/rpc/core-host.ts` (core desk read)
- `server/src/world/artefact-shelf.ts` (one host's shelf: running and gone makers; a gone maker's room label resolved to the host's room)
- `server/src/world/apartment-history.ts` (`resolveResidentSession`, shared with Apartments' history)
- `server/src/features/artefacts/` (`world.artefacts.list`)
- `web/src/world/agentQuests.ts` (`useAgentDeskReads`: one `AgentDeskReader` per page shared by Town, Desk and Board; asks only about agents whose pane, session or status changed, and refreshes working agents and makers while shown)
- `web/src/world/memory/artefactShelfClient.ts` (browser shelf store, one read a minute per host generation)
- `web/src/world/memory/artefactShelfModel.ts` (readers, search, maker, summary, readable kinds)
- `web/src/world/memory/LibraryArtefacts.tsx`, `libraryArtefacts.css` (rows and reader)
- `web/src/world/town/TownLibraryHall.tsx` (the notice board's place on the desk, the Made tab and the narrow board button), `web/src/world/town/LibraryHallSide.tsx` (the notice board and the Made by agents results), `web/src/world/memory/useLibrary.ts` (search and reader wiring)
- `web/src/world/memory/MemoryLibraryHost.tsx` (`artefactRoute`: room to read, Open in Files)
- `web/src/world/memory/memoryTargets.ts` (`memoryHostsOf`: hosts without memory marked `memory: false`; their shelves read by the publisher; `libraryAvailable`)
- `web/src/world/memory/memoryClient.ts` (`libraryHosts`, `noteHostMade`: which hosts the Library offers)
- `web/src/world/memory/artefactFixture.ts` (`?memoryFixture` shelf, loaded only with that switch: `memorySwitchFixture.ts`)
- `web/src/world/town/TownLibrary.tsx` (sign count)
- `web/src/world/MadeSummary.tsx`, `madeSummary.css` (Desk and Town summary)
- `web/src/components/chat/ChatMade.tsx`, `chatMade.css` (Chat summary and cards)
- `web/src/world/DeskView.tsx`, `web/src/world/TownView.tsx`, `web/src/world/town/TownPeek.tsx`
- `web/src/world/artefactOpen.ts`, `web/src/world/WorldInspectorConversation.tsx` (Files open request)

**Tests:**

- `server/src/agent/artefacts.test.ts`
- `server/src/agent/conversation-matrix.test.ts`
- `server/src/herdr-core/agent-sessions.test.ts` (core desk read)
- `server/src/world/artefact-shelf.test.ts`
- `web/src/world/agentQuests.test.ts`
- `web/src/world/memory/artefactShelf.test.ts`
- `web/src/world/memory/libraryArtefactReader.dom.test.tsx` (reader follows the current record; a host with no memory agent shows only what was made)
- `web/src/world/town/townLibrary.test.ts` (sign; a host whose agents all stopped)

**Pitfalls:**

- Views only display records from the desk read or the shelf; never derive or keep an artefact list in a view.
- Only Claude Code and Codex transcripts are read, on Herdr and herdr-core alike.
- IDs hash the connection with the place; never compare artefacts across connections by path.
- Relative paths resolve against the cwd recorded for that call, never the latest one.
- The creator room is first-seen in memory per transcript; after a service restart a moved agent's artefact takes its current room.
- Gone makers come from Apartments' residents (newest 40 per host); an agent World never saw run leaves nothing.
- The Library opens on a host while a live agent with memory support runs there, or while its shelf holds something made. Every host without memory has its shelf read (once a minute at most, four hosts at a time) so every entry point knows.
- Remote hosts and links are never probed, so their presence is unknown, not gone.
- Apartments records a gone maker's room by label. The shelf names the one room with that label now; when none or several have it, the room is unknown and the row shows the label as it was.
- A view that asks for a fresh shelf is owed one read when the minute is up, so Chat's finished turn shows what it made without another change.
- Files written by shell redirection are not found; only the harness's own write and add-file records count.
- World stores references only; the reader's content leaves with it.
