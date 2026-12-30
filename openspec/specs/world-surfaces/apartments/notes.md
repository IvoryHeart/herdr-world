# Apartments notes

[Contract](spec.md). Navigation guidance only; OpenSpec ignores this file. **World facts:** this view only displays World's publication and derives no fact. Read each fact from the browser replica ([world-model notes](../../world-model/notes.md), [`web/src/world/worldObject.ts`](../../../../web/src/world/worldObject.ts)); send every change through [`web/src/world/worldCommands.ts`](../../../../web/src/world/worldCommands.ts) (`world.command`), `world.act`, `world.launch` or `world.create`. A missing fact joins World, not this view. Apartments reads: residents and blocks `shared/apartments.ts` and `shared/apartmentBlocks.ts` (published `apartments`); each resident's look `shared/worldAppearance.ts` (`shown_look`); names `shared/worldNames.ts`.

**Surfaces:**

- Town's building, its green sign and the town center ring (**Buildings**) open Apartments in place: a lobby and one block per harness (town-apartments-blocks). Board's hub (**Past sessions**), and the ring in a town too small for the building, open the Apartments dialog. Both show the same resident card (`ResidentCard.tsx`).
- Search opens resident detail, Read history, Resume in room and confirmed Evict on desktop/phone.
- ?apartments-preview=avatars supplies one-load synthetic appearance cases and removes itself; `=blocks` fills Town's blocks (four harnesses, 28 today, older days, two away) on the first ready host; `=reading` shows the same blocks with counts published as still reading; `=many` adds 5,500 residents found asleep over 90 days, so the window pages (apartments-paged-reads); `=empty` has no one.
- TUI resume opens the new terminal; core reports it back. Claude/Codex resume on the original host.
- **Resume agents** (list view, when agents are away) resumes every away agent as the same agent.

**Code:**

- `web/src/world/places/apartments/`
- `shared/apartments.ts`
- `shared/apartmentBlocks.ts` (counts by harness for `world.snapshot`, the floors/directory/day query within 256 KiB of residents, block order and names)
- `shared/apartmentPages.ts` (the `{ page }` query of `world.apartments.list`: a search from an offset, IDs, terminals or away; at most 200 residents and 256 KiB per page, apartments-paged-reads)
- `server/src/features/apartments/service.ts` (`counts()` cached by list revision and the service's day; `blocks(query)`; `page(query)` over a page source kept per list revision; `checkSources` moves the revision on a host label or profile change), `server/src/service/world-commands.ts` (`apartments` in the published values), `server/src/service/world-service.ts` (an Apartments change republishes World)
- `web/src/world/places/apartments/ResidentCard.tsx` (the resident card the dialog and Town share), `web/src/world/places/apartments/residentLook.ts`, `web/src/world/places/apartments/useApartmentBlocks.ts` (published counts; a query's floors and `useApartmentPage`, asked only while shown and again only when the store's revision passes the answer's), `web/src/world/places/apartments/apartmentsStore.ts` (holds only the revision from `world_apartments_changed` and the connection's epoch; reads nothing on connect)
- In place, shared by Town and the World view: `web/src/world/places/apartments/useApartmentsInPlace.tsx` (levels, controls by spot, cards, slot, path, resume) and `apartmentsInPlace.css`, `web/src/world/places/apartments/ApartmentsCards.tsx` (card bodies, loaded on first open)
- Town in place: `web/src/world/town/TownApartments.tsx` (sign and entry), `web/src/world/town/TownApartmentsInPlace.tsx` (Town's layers: spots to boxes, painting, walk-out), `web/src/world/town/townApartmentsInside.ts` (geometry and close-up art), `web/src/world/town/townApartmentsInside.css`
- World view in place: `web/src/world/isles/islesApartments.tsx` (the prototype's lobby and blocks, spots to rectangles on the building's front, sleepers, older floors), `web/src/world/isles/useIslesPlaces.tsx` (pressing the place opens it)
- `server/src/features/apartments/` (construction, RPC declarations/handlers, close lifecycle and `cli.ts`: `herdr-world apartments`)
- `server/src/world/apartments.ts` (decorated residents kept per stored resident object, so an unchanged resident keeps its object)
- `server/src/world/apartment-census.ts` (`reading()`: a host's first census longer than one pass; `world.snapshot` counts carry `reading: true` until its last pass or a disconnect)
- `server/src/world/apartment-resume.ts`; `server/src/world/agent-resume.ts` (World's resume result binds the away agent)
- `server/src/storage/apartments.ts` (residents are agent records: the `apartment*` facts keyed by conversation item; `readApartments` lists every agent's conversations and move-outs, live and ended, every one, newest first; a write returns only the slots it changed (`readApartmentChanges`), which the port applies slot by slot; the census writes a session no World agent ran as a new ended agent record; `moveResidentsToAgents` is the upgrade from the retired residents table)
- `server/src/storage/apartments-port.ts` (the service's cached list: takes each write's changed residents slot by slot)
- `server/src/storage/testing/apartments.ts` (the real store on an in-memory database, and `recordAgent` for tests)
- `web/src/world/places/apartments/ApartmentsDialog.tsx`
- `web/src/world/places/apartments/ResumeAgents.tsx` (the away line: its first away page while counts name away agents, the rest page by page on a press)
- `web/src/features/apartments/mount.tsx`

**Tests:**

- `server/src/world/apartments.test.ts`
- `server/src/storage/apartments.test.ts` (agent-record residents, listing bound, upgrade from the residents table; each write's changes make the list after it)
- `server/src/storage/agent-store.test.ts` (an agent write among 5,500 residents returns only its own)
- `web/src/world/TownStartup.browser.test.ts` (5,500 residents: Town connects with no Apartments list read, an agent ending reads nothing until a view shows a page, every reply under 1 MB)
- `server/src/world/apartment-census.test.ts`, `server/src/world/apartment-history.test.ts`, `shared/worldAppearance.test.ts` (`residentShownLook`)
- `web/src/world/places/apartments/ApartmentsDialog.dom.test.ts` (pages of 200; a notice re-reads the shown page once, never in a loop; Resume agents reads away pages one at a time)
- `server/src/service/apartments-service.test.ts` (each resident's shown look; counts, a block query and bounded pages; bounded away pages and day lists; host/profile changes move the revision; unchanged residents keep their objects)
- `shared/apartmentBlocks.test.ts`, `web/src/world/town/townApartmentsInside.test.ts`, `web/src/world/places/apartments/apartmentsStore.test.ts`, `web/src/world/places/apartments/apartmentsPreview.test.ts`, `server/src/features/apartments/register.test.ts`
- `server/src/world/world-cross-view.test.ts` (a census session is an ended agent record listed from the one store; resume agents: published counts and away line in every browser)

**Pitfalls:**

- Disconnect/restart is not an observed ending; census is a separate admission route. Apartments lists every conversation an agent record holds that nothing runs now straight from the store, with nothing copied: an agent's earlier conversations, an away agent's current one and an ended agent's; each agent write publishes the new listing. An away agent's current one gains the room, table and folder of the tenant World last saw run it before the restart (`keepAwayPlaces`, kept in memory, bounded; after a World restart the room is unknown and Resume agents uses the host's first room). Capacity bounds only the listing: records are never trimmed.
- One session is one resident; a running session hides its asleep record.
- Eviction forgets the record, not the transcript, and suppresses census rediscovery.
- A first census on a long history takes a pass a minute (400 transcripts each; about 12 minutes for 5,000). Meanwhile the counts say `reading` and views show "Still reading" instead of a climbing number. Its residents are agent records, so a restart lists them at once and reads none of them again; only transcripts that are not conversations are looked at again, once per World run.
- Links too long for one fact continue in `<item>#1`, `<item>#2`… of `apartment.links`; the listing joins them in order. Fact values are limited in characters (SQLite `length`), not bytes.
- The listing keeps one resident per conversation, so records repeating one conversation list it once. No count or age bound hides a resident: when the residents table retired, every row it listed stayed listed, and residents beyond its old 5,000 rows (trimmed on earlier releases) list again once the census finds their transcripts.
- Fallback looks disclose their basis instead of inventing captured appearance.
- `herdr-world apartments [--search] [--offset] [--json]` lists residents read-only, without reports, session IDs or folders; resume uses the shared launcher.
- The browser never counts residents by harness or day, nor picks a floor's residents: counts come from `world.snapshot` (`apartments`), floors from `world.apartments.list` with a `query`. Days are the service's local days. No index or new store: the query runs over the listed residents, and the published counts are counted again only when the list or the day changes. Inside layers repaint only when their facts change.
- Away agents' residents are their own pages (`{ page: { away: true } }`), never part of a floors query; the away line reads them itself (`ResumeAgents`).
- No view reads every resident (#1740). The window, a card, the concierge and the sign's arrivals each ask one page (`{ page }`); a page ends at 200 residents or 256 KiB. Floors and a day's list share 256 KiB of residents per reply. `world_apartments_changed` carries the revision, and a view asks again only when it passes its page's revision or the connection is new; the service also moves the revision when a host's label or the profiles change (`checkSources` in the service), so shown pages show it. Agent and Apartments writes return only the residents they changed, and the service keeps each unchanged resident's shown object (profiles compared by content).

## Usage reference

### Apartments: finished agents

Contract: [Apartments](spec.md).

**Apartments** holds every agent that is not running now, asleep and
resumable: agents from before Apartments existed, on every connected host
(Herdr TUI and herdr-core). Agents move in three ways:

- **Found asleep**: on each connected host World reads the transcripts Claude
  Code (`~/.claude/projects`), Codex (`~/.codex/sessions` and
  `archived_sessions`), Pi and Oh My Pi keep, honouring `CLAUDE_CONFIG_DIR`,
  `CODEX_HOME`, `PI_CODING_AGENT_DIR` and `PI_CONFIG_DIR`. Each such agent
  moves in with its harness as name, its folder, its session, when its
  transcript started and was last written, and its first request as summary.
  World looks through a host's histories when it first sees the host, then
  every 15 minutes, newest first and at most 400 transcripts read per pass
  (a longer history continues a minute later). It reads only each file's
  first bytes, once per World run, and writes nothing on the host. On an SSH
  host every transcript read, the census included, runs through `bash -lc`
  (`server/src/agent/session-file-access.ts`): a host without bash finds no
  one asleep (the log says "Apartments
  could not read past agents on <host>: sh: bash: not found"), while agents
  whose terminal ends still move in. Codex
  subagents and Claude sidechains are another agent's helpers, not agents.
- **Its terminal ended**, seen by World while it observed the host.
- **Retired by the bus** when the bus took it from the bin.

Each resident keeps its name, harness, project folder, room and tab, host, when
it ran, its last task summary, its last report (the closing message of its
transcript, when the host answers within ten seconds; added just after the
move-in, and lost if World stops first), the pull requests and issues the
Sources linked to it, and its harness session (the one its Chat reads: Herdr's
report, or for herdr-core a linked Codex session, Claude's process record or
the launch command, read again while the agent runs). One session is one
resident: an ending World sees replaces the found record of that session.

- Open it from the green **APARTMENTS** sign on the sandstone block in Town's
  park beside the town center (left of the plaza, or right when there is no
  room; a town too small for it hides the building), where the bus brings
  binned agents to its door and the sign's count goes up as each walks in
  (see **Bin and bus** under [Visual control plane](../notes.md#visual-control-plane)),
  from **Buildings** → **Apartments** in
  the town center ring, or from **Past sessions** in Board's hub (Board's
  plain name). All three read the same residents; the sign and hub show
  how many live there, the ring does not.
- **In Town**, the building opens in place: its front wall fades to the
  lobby along the ground floor and one block per harness with residents
  above it (Claude Code, Codex, Pi, Oh My Pi, others by name, then Other).
  Each block's plate names it and its count; its two floors are its two
  newest move-in days with residents (in the service's local time), the
  newest on top, each plate naming its real day (Today, Yesterday or
  "Fri 27 Nov"); a block with one such day shows one. Each
  flat shows one of that day's newest residents asleep in its close-up look
  under a blanket in its kept colour; its name tag ("name · 14:05", or
  "· away") opens its card beside it (a bottom sheet on a phone). A floor's
  plate reads "Today · 28 moved in · +25 more" (three flats) and lists the
  whole day. Each level asks the service for as many flats per floor as it
  draws (four blocks side by side hold one flat each; a block's older
  floors hold three), and draws exactly the residents the service picked.
  A wide screen shows four blocks; more, and every block on a phone, are
  reached with the **Block** chooser in the bar along the top. A block's
  older floors name their block in the same chooser; choosing another opens
  its older floors instead.
  - The concierge (**Search**) searches every resident, as the dialog does;
    choosing one opens its card, going up to its block's floor when it is
    older. A resident with no flat on screen (beyond a day's newest) opens
    its own card, pinned to its
    floor's plate or the block's directory; so does choosing it from a
    day's list. Each card is its own resident's: an **Evict…** started on
    one never carries to the next. The **Board** lists every block with its count and today's and
    yesterday's.
  - A block's plate goes up to its older floors: the block grows above the
    roof with one floor per day, the newest on top and older below, six
    days at a time, while the other blocks dim. Its **Directory** pages
    through every day with residents back to the oldest ("Fri 20 Nov – Thu
    26 Nov · 9 residents · floors 1–6"). Zoom out, Escape or the
    path steps back down.
  - **Resume in room** in a card: when the start is confirmed the resident
    wakes and walks out of the door toward its room, whose desk lights; its
    flat is empty while it runs. Under reduced motion the flat just empties.
    A refused resume (Pi, Oh My Pi and the rest: "World cannot resume this
    agent") leaves it asleep.
  - With agents away, the bar along the top shows "N agents are away" with
    **Resume agents** above the chooser, at either level. Each agent it
    confirms wakes and walks out like **Resume in room**: from its flat when
    one shows, else from its block's ground floor or the lobby, to the door
    and on to its room. The line shows while World's published counts name
    away agents; it reads the away agents' first page, and on a press the
    rest page by page, so it resumes every agent the published count names.
  - With no residents the lobby says "No one lives here yet" and how agents
    move in.
- Each resident shows its avatar, as Town and Inspector show a live agent:
  its Town character on its terminal colour, with its harness's icon, in the
  list (with its harness, project, room and host) and larger in the opened
  resident. World keeps the avatar at move-in: the avatar chosen for its
  pane, else its profile's look, else the character Town drew for it, and
  the colour Town showed: its tab's, else (a spawned agent) its parent's
  tab's, else its room's. Herdr TUI and herdr-core residents look the
  same. A resident whose avatar was not kept (it moved in before World kept
  avatars, or World found it in its harness's history) shows the nearest: its profile's look, else a profile of the same
  harness, else World's default character; hovering the avatar says which.
  World decides the shown look (`residentShownLook` in
  `shared/worldAppearance.ts`, listed as `shown_look`) and records the
  move-in look with the same resolver Town reads (`appearance` in
  `world.snapshot`).
  Its colour then falls back to the plain tile.
- Each resident shows its own usage this week under its row and in the
  opened resident, worded as an agent card's line: "This week: at work 3 h ·
  waited on you 0 min · 7.1M tokens". A harness World reads no log of
  (Cursor, OpenCode and others) reads "tokens and cost not available for
  this harness". World counts a resident under the usage agents it ran as
  while World watched it, in its own harness session only (a resumed
  session adds its new run; another session later in the same terminal
  starts its own count). Runs of one harness that follow each other in one
  shell terminal (a crew terminal's fixer, then its next fixer) share one
  usage agent, so their lines read "This week, with 1 other run in its
  terminal: …" with the shared numbers. World counts only agents it watched
  at work, so an unknown line says why: "found in its history, World kept no
  usage for it" (ended before this World watched it, ran outside it, or left
  into a shell before a World restart), "World
  did not record it while it ran" (from before World kept usage), or
  "nothing recorded this week". A fresh World data folder therefore shows
  usage only for agents that end after it started watching them: close an
  agent's terminal, or leave it into a shell, and it moves in with its
  usage.
  While the read is not in the line is empty. Clicking the line, from Town
  or from Board's hub, closes Apartments, shows Town and opens the
  observatory's This week by Agent with that resident's card
  open (its agent with the most tokens this week); a resident with no row
  this week opens This week with no card (`web/src/world/usage/ResidentUsageLine.tsx`,
  `web/src/world/usage/usageOpener.ts`).
- `?apartments-preview=avatars` in the page's address shows synthetic
  residents, one per avatar case and one OpenCode resident, for that load
  only (the page removes it at once; nothing is saved). Add `&usageFixture`
  for synthetic usage lines.
- While World's first census still reads a long history, Town's Apartments
  sign says **Still reading…**, the lobby's Residents board and the
  Apartments window say "Still reading past agents", and Board's hub shows no
  count. `?apartments-preview=reading` shows this for one load.
- A resident whose session runs again at a desk is hidden while it runs, and
  returns when it stops, also when its terminal stays open with a shell. Its
  newer end is recorded when that terminal closes. A transcript written in the last 10 minutes is left
  for a later pass, since its agent may still be running.
- Search matches name, harness, project, folder, room, host, summary, report,
  `#42` or `PR 42`, repository and the day it ran or moved in (`2026-11-19`).
  Residents list newest first, 200 at a time; **Newer** and **Older** page
  through every match.
- Opening a resident shows its facts, how it moved in, summary, report and
  linked work. **Read history** reads its conversation from the harness
  transcript on its host, the same chat reading Inspector uses (the latest 200
  messages); a message opens in full. History needs that host connected.
- **Resume in room** starts the agent again with its harness's own resume
  (`claude --resume <session>` or `codex resume <session>`) in a room on the
  host where it ran: its old room when it still exists, or the one chosen. A
  Herdr TUI room opens the new terminal; herdr-core says it is back. The
  command is also shown to run by hand. Resume is refused on another host,
  for a resident with no session, and for harnesses other than Claude and
  Codex; the resident stays either way.
- **Resume agents**: after a runtime restart (or a disconnect) its agents
  are away. Each away agent's current conversation moves in as a found
  resident at once, from World's agent record (as every recorded
  conversation nothing runs now does), and the list shows "N agents
  are away" with **Resume agents**. It resumes each away agent's newest
  resident as above, in its old room when it is still there, else the host's
  first room, and World binds the new terminal to the same agent: Town,
  Desk, Board and `herdr-world ls` show it with its ID and conversation. A
  failure lists each agent and why, and that agent stays away: a launch
  the runtime refused, or one whose host reconnected meanwhile, binds
  nothing even when it names a terminal. Only Claude
  and Codex agents can be resumed; others stay listed.
- **Evict…**, then **Evict**, forgets a resident. Its transcript stays on the
  host, and a later pass does not bring it back; it returns only if it runs
  again and World sees it end. World keeps every resident, whatever their
  age or number; the census reads every transcript, oldest included.
  Running, recent, empty and evicted transcripts are not residents.
- Limits: Kimi, Grok, Muse and Antigravity keep histories World does not look
  through, so their agents are recorded only when World sees them end. An
  agent whose host disconnects, restarts or changes runtime generation is not
  recorded as ended, nor one that ends while World is stopped; its agent
  record moves its conversation in as found (above), and a found record
  covers it later when its harness is one of the four above. Found agents have
  no room, tab or linked work. Records live in World's own store on this
  computer.
