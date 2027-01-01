# world-identity notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- Qualified host, room, desk, pane and agent identities.

**Code:**

- `server/src/agent/process-folder.ts`, `process-file-evidence.ts`, `server/src/world/harness-folders.ts`, `process-conversations.ts` and `server/src/service/world-agents.ts` qualify each foreground process by terminal, generation and start time. Another host's process facts come from one command each; World's own computer reads `/proc` and the harness folders with Bun's file calls (`localProcessFiles`), so polling local agents starts no program. `server/src/agent/process-folder.test.ts` uses synthetic process inputs; `process-transcript.test.ts` and `claude-process-session.test.ts` run each real-process case through both readers. A process read whose host could not be read (a lost or timed-out herdr-core command, a command that ran past its time on the host, or an SSH command that was refused or could not run) gives the reason "the host cannot be read", not "the process names no conversation".
- `server/src/agent/published-conversation.ts`, `session-resolver.ts`, `server/src/world/snapshot.ts` and `world-cli-ls.ts` carry the folder key through to Chat and the CLI. `shared/worldFacts.ts`, `web/src/world/deskAgentLabels.ts`, `officeAgent.ts`, `town/TownPeek.tsx` and `web/src/components/AgentChat.tsx` use the published label. Denied or ambiguous evidence leaves the key null. Herdr's own resume may drop a folder override.

- `server/src/storage/world-ids.ts`
- `server/src/world/binding-resolution.test.ts`
- `server/src/storage/world-identifiers.ts` (World ID generation)
- `server/src/world/world-cli-actor.ts` (shared CLI caller location and verification)
- `server/src/http/world-cli-endpoint.ts`, `server/src/http/world-cli-endpoint.test.ts` (platform selection, injected process lookup and both runtime authority checks)
- `server/src/world/caller-identity.ts`, `server/src/world/caller-identity.test.ts` (Linux socket ownership and shared ancestry)
- `server/src/world/caller-identity-darwin.ts`, `server/src/world/caller-identity-darwin.test.ts` (bounded numeric macOS socket/process inspection)
- `server/src/world/world-ledger.ts` (actor snapshots on asks, results and history)
- `server/src/world/world-cli-location.test.ts` (isolated TUI/core move attribution)
- `server/src/world/ask-delivery-types.ts` (stable question ownership versus exact recipient authority)
- `server/src/world/world-cli-asks.ts`, `server/src/world/ask-recipient.ts`, `server/src/world/answer-record.ts`, `server/src/world/answer-dispatch.ts` (shared self-answer refusal)
- `server/src/world/answer-dispatch.test.ts` (self-answer identity matrix and original-recipient boundary)
- `server/src/herdr-core/ask-caller.ts` (current core tab/room from World topology)
- `server/src/storage/catalog.ts` (existing actor snapshot stores and limits)
- `web/src/world/worldAsks.ts` (ask actor consumer)
- `server/src/world/agent-resolver.ts` (agent resolver: newcomers, held seats, away, ended, unresolved, conflicts, offers)
- `server/src/world/agent-records.ts` (resolves each complete listing of both runtimes; publishes `agents` and terminal-row `agent_id`; a live record's `name` is its stored World name, else its seat pane's published name; a seat's runtime name that changes after it agreed is followed as a runtime rename; Town's agents (`OfficeAgent.agentId`), Desk's and Board's leaves (`pane.agent_id`) and `herdr-world ls --json` panes carry the ID; while the store is still recording what a read saw on a connection, the reply marks it `agents_reading`, which `ls --json` lists and the browser replica holds as `agentsReading`; the first read after a start says so instead of listing its agents without IDs)
- `server/src/agent/harness-session-id.ts`, `server/src/agent/testing/harness-session-fixtures.ts` (reported session IDs and transcript paths for every supported harness; no discovery)
- `server/src/world/agent-records.test.ts`, `server/src/agent/harness-session-id.test.ts` (every harness's conversation history and missing-ID fallback)
- `server/src/world/process-conversations.ts`, `server/src/service/world-agents.ts` (a Claude or Codex agent on either runtime, through one reader, `readProcessClaim`: the runtime only says which process is in front (`server/src/world/runtime-fronts.ts`: `pane.process_info` for a Herdr TUI pane, the foreground leader a herdr-core terminal's listing names, on the connection's own lease and generation), and the reader reads that process's own records on its host, local or over SSH (`server/src/agent/process-session.ts`), on a listing that shows the terminal changed and otherwise at most every 5 s; a known or empty claim that agrees with Herdr's report, or stands alone, feeds the agent record as source `process`; when the two name different conversations the agent binds neither and publishes `conflict` with both `sources`; each published agent's `conversation` carries `known`, `empty`, `unknown` or `conflict` with its `source` or `reason`. `herdr-world ls --json` shows it on each agent pane (`server/src/world/world-cli-ls.ts`). A process's launch arguments come next (`launchSession`, source `launch`), taken only where neither the record nor the runtime's report names one. The agent's folder is World's weakest claim (`server/src/agent/directory-session.ts`, source `directory`): the newest session a Grok Build, Antigravity, Pi or Muse Code harness saved for the agent's `foreground_cwd` or `cwd`, never when another agent of that harness on the connection works in that folder (`unknown`, "several <harness> agents work in this folder"), and never Send authority. Chat, History and Details read the published conversation by connection, generation and terminal on both runtimes: `createPublishedConversations` in `server/src/service/world-agents.ts` and `server/src/agent/published-conversation.ts`, through `server/src/agent/agent-sessions.ts` and `server/src/herdr-core/agent-sessions.ts`)
- `server/src/agent/process-transcript.ts` (Codex: the current thread among held `thread-writer-locks/<id>.lock` and open rollouts, sub-agents dropped by a header verdict made on the host. Codex keeps every lock it took after `/new` and `/resume` (codex-cli 0.171–0.172, `openspec/changes/archive/2026-12-04-world-agent-identity/evidence.md`), and a `/resume` of a held thread changes no file: several main threads are `unknown`, whichever was written last. A Codex TUI attached to a shared `codex app-server` holds no thread itself and is `unknown`: World has no reliable signal for which daemon thread is the TUI's, and World does not fall back to the launch arguments. Chat shows World's published reason on both runtimes (`server/src/agent/published-conversation.ts`, `server/src/agent/session-resolver.ts`) and never guesses a daemon or title thread for it, nor for any other unavailable state), `server/src/agent/claude-process-session.ts` (Claude `sessions/<pid>.json`, rewritten on `/clear` and `--resume`), both fenced by process start time
- `server/src/world/process-conversations.test.ts`, `server/src/agent/process-session.test.ts`, `server/src/agent/process-transcript.test.ts` (reasons, cadence, generation fence, a herdr-core terminal's foreground read locally and over SSH, a native Codex process with sub-agents and with two held threads; a TUI attached to an app-server); `server/src/herdr-core/agent-sessions.test.ts`, `server/src/agent/session-resolver.test.ts`, `server/src/agent/conversation-matrix.test.ts` (Chat on both runtimes keeps every unavailable state World publishes and makes no daemon, title or folder guess, nor lets a title replace a published conversation; a folder claim reads as `guessed`); `server/src/agent/grok-session.test.ts`, `server/src/agent/muse-session.test.ts`, `server/src/agent/antigravity-session.test.ts` (World's folder claim per harness); `server/src/agent/published-conversation.test.ts` (Chat's rows carry World's conversation, its locator and reason, only under the seat's current generation)
- `server/src/storage/agent-store.ts` (agent records in `entities` and `facts`, seated by a `seat` binding; the World-owned `name` fact holds the name and its runtime mirror; `same` and `end` are the user's identity choices, `offeredAgent` the offer they check)
- `server/src/world/agent-resume.ts`, `server/src/rpc/world-launch.ts` (Resume agents: `world.launch` with `resume_resident` binds the resident's away agent to the terminal its reply names, by the store's `resume` operation; the seat's `resume` fact holds it until a listing read after the result shows its harness there, at most `AGENT_RESUME_START_MS`; each agent write returns the Apartments listing read from the agent records, `readApartments`)
- `server/src/service/world-agent-commands.ts`, `web/src/world/AgentIdentityChoices.tsx` ("Same agent as …?" and End: the published `offer`/`agent_offer`, the `same_as` and `ended` World command fields, the inspector's agent settings; undo refuses both)
- `server/src/world/binding-types.ts` (the `seat` and `place` binding policies)
- `server/src/storage/place-store.ts`, `server/src/world/place-records.ts` (host, room and tab places in `entities` and `facts`, bound by a `place` binding; each complete current listing copies the Board's host and room colours, room spots and colours of tabs without exactly one agent; `server/src/world/board-closing.ts` ends a Herdr room's or tab's place once Herdr proves it closed)
- `server/src/storage/agent-copy-store.ts`, `server/src/world/agent-copies.ts` (each agent's own Board values copied onto it as `facts`: its single-agent tab's colour, status text, desk rank and card placement, its pane's look, its terminal's interest, teams, profile and Town Master; colour, look and status are seeded only onto an agent holding none, then the agent owns them: the store's `appearance` operation writes a colour, status or look command's value onto each agent seated there, and `shared/worldAppearance.ts` reads them first, so they follow the agent across native moves and a confirmed resume)
- `server/src/storage/agent-copy-store.ts#linkAgentRows` (old rows gain their agent as link facts keyed by the row's ID: a live Desk mark or watchlist entry the one agent seated in its terminal, a usage key the agent it counts; `server/src/storage/world-schema.ts` names the pre-upgrade snapshot when an older release refuses a newer schema)
- `server/src/storage/apartments.ts#moveResidentsToAgents` (the upgrade moves each Apartments resident onto the agent its `resident` link names, else the newest agent holding its conversation, else a new ended agent record, and each eviction onto every holder; with every row moved it drops `apartment_residents` and `apartment_evictions`)
- `server/src/world/world-cross-view.test.ts` (agent IDs, states and names across both runtimes, a reload and a restart; Resume agents after a runtime restart; the place copy changes no published value; a Codex agent holding two threads is `unknown` in every reply and `ls`; Apartments lists an agent's earlier conversations and an ended agent's)
- `quint/agent-identity.qnt`, `quint/agent-identity.ts`, `verification/contracts/agent-identity.md` (maintained model, replay adapter, contract)

**Pitfalls:**

- An agent's ID comes from World's store, never from a harness or runtime ID.
  A listing World cannot read clearly (a terminal shown twice) leaves seated
  agents unresolved and changes nothing. A hand-started terminal running an
  away agent's conversation is a new agent, which World offers as the earlier
  one ("Same agent as …?" in the inspector's agent settings); only the user's
  `same_as` command binds it, and End (`ended`) is final. Apartments'
  **Resume agents** is World's own resume: the terminal `world.launch`
  started binds the same agent without asking.
  These rules cover every supported harness. With neither a reported session
  nor a process record (Claude and Codex only), Grok, Antigravity, Pi and Muse
  fall back to World's weak folder claim (the newest session saved for the
  agent's folder; unknown when two agents of that harness share it); any other
  harness's conversation is unknown with a reason, never inferred from a title.
  Chat shows World's reason first, never a search of its own.
- Herdr can briefly answer `agent.get` for a bound pane without its
  `agent_session` (seen after a reconnect while the service was busy). The
  service logs that once per pane at info ("Herdr stopped reporting an agent
  session", `server/src/agent/session-loss-log.ts`). Chat treats a `no_session`
  answer for a pane World saw bound as transient. The evidence is World's
  published leaf `session_fingerprint`, or the bound answer this Chat shows from
  the same connection, runtime generation, pane and agent; never the pane's raw
  `agent_session` or a page-wide memory, so a reused pane ID starts unbound.
  Chat keeps the last conversation, says "Re-checking this agent's session with
  Herdr…" and reads again after 1.5, 3, 6 and 12 s
  (`web/src/components/chat/sessionRecheck.ts`). An empty `missing_session`
  history never replaces a kept window
  (`web/src/components/useAgentHistoryWindow.ts`). Still no session after the
  re-checks keeps the shown messages with a note that this is the last read;
  with nothing shown it says the session was lost, without install advice, which
  is only for a pane that never reported a session. Chat says "Loading
  conversation…" until its first history read completes, never "No messages
  yet." before it. Contract: `openspec/changes/world-busy-service-recovery/`.

- Names are display labels; durable identity is qualified by runtime.
- Local CLI caller verification supports Linux and macOS for both runtimes.
  macOS uses the bundled lsof and ps without privileges, with a 1-second deadline
  and 256 KiB cap per command, at most 4096 processes and 64 ancestors. Unavailable
  tools, unreadable or ambiguous ownership, and exhausted limits stay unverified.
  Other platforms name unavailable verification in refused asks. A pane claim
  and a shared process group still grant no authority.
- `herdr-world whoami` shows the caller's current runtime location. Herdr resolves
  an unchanged launch-time pane ID after a move; no process environment edit is
  needed. New asks, results and history use that location, while saved attribution
  remains a snapshot of where the caller was when it acted.
