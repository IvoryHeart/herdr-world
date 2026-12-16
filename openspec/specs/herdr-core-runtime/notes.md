# herdr-core-runtime notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- Core desks, native terminals, room shells, launcher and core placement operations.

**Code:**

- `server/src/herdr-core/topology.ts`, `server/src/herdr-core/room-identity.ts`,
  `server/src/herdr-core/topology.test.ts`,
  `server/src/herdr-core/world-read-model.test.ts` (shared room/tab projection:
  app spaces, folder rooms, room IDs and refusals)
- `server/src/herdr-core/app-layout.ts`, `server/src/herdr-core/app-layout.test.ts`
  (`herdr-app` observer: doc events, missed cuts, reconnects, fencing)
- `server/src/herdr-core/app-layout-edit.ts`, `server/src/herdr-core/app-layout-migration.ts`,
  `server/src/herdr-core/app-layout-import-refs.ts`,
  `server/src/herdr-core/app-layout-maintain.ts`, `server/src/herdr-core/app-layout-maintain.test.ts`
  (upkeep on observed terminal adds/removals; no write on connect or read),
  `server/src/herdr-core/connections.ts` (`importLayout`), `server/src/rpc/connections.ts`
  (`connections.core_import_layout`, the per-core **Publish legacy layout** action),
  `server/src/herdr-core/app-layout-edit.test.ts`, `server/src/herdr-core/app-layout-ordering.test.ts`,
  `server/src/herdr-core/app-layout.live.test.ts` (raw JSON intents, CAS conflict
  schedules, migration and isolated real-core readback)
- `server/src/world/core-layout-remap.ts`, `server/src/world/core-layout-remap.test.ts`,
  `server/src/world/board-store.ts`, `server/src/world/board-service-ops.ts`
  (committed room/tab references and pins; service-only op), wired in
  `server/src/service/board-element-sources.ts`
- `web/src/world/CoreAppLayout.browser.tsx`,
  `web/src/world/CoreAppLayout.quick.browser.test.ts` (standalone Town/Board consumer
  checks and five-viewport captures, without a World server)
- `server/src/herdr-core/fixture.ts`, `web/src/coreFixture.ts`,
  `web/src/components/CoreConnections.tsx` (core cards' **Publish legacy layout**; `?coreFixture` shared-layout and
  `no-layout`, `migration` and `layout-conflict` scenarios, external edit controls)
- `web/src/world/town/townOpen.ts`, `web/src/world/TownView.tsx` (an empty desk's
  tap explains why it opens nothing)
- `web/src/world/officeRoomActions.ts`, `web/src/world/town/TownRoomPlaque.tsx`,
  `web/src/world/board/useBoardHerdrActions.tsx` (room edit refusals from rows)
- `server/src/herdr-core/mirror.ts`, `server/src/herdr-core/runtime.ts`,
  `server/src/herdr-core/screen.ts` (fenced screen-read admission),
  `server/src/herdr-core/client.ts`, `server/src/herdr-core/write-method.ts`,
  `server/src/herdr-core/observation-types.ts`
  (observation, document events, framed RPC and shared response/event types)
- `server/src/herdr-core/watch-params.ts` (the watch's observer attach and its
  reply check, the owner of the `core-watch-interactive` and
  `core-watch-unconfirmed` mutation controls)
- `server/src/herdr-core/operations.ts`, `server/src/herdr-core/launch-placement.ts`,
  `server/src/herdr-core/operations.test.ts` (launch placement);
  `server/src/rpc/world-create.ts` (a core **Terminal** is a
  placed desk); `server/src/world/core-desk-start.test.ts` (a desk started in a
  core space or folder room, through the snapshot into Town's rooms and desks)
- `server/src/herdr-core/run-params.ts` (shared host-native absolute folder
  validation for projection and launch; drive and UNC paths)
- `server/src/herdr-core/layout.ts`, `server/src/storage/core-topology.ts`,
  `server/src/storage/catalog.ts` (legacy layout and migration metadata)
- `server/src/herdr-core/delivery.ts`, `server/src/herdr-core/delivery.test.ts`
- `server/src/herdr-core/native-send.test.ts`
- `server/src/herdr-core/recipient.ts`

- `server/src/herdr-core/transport.ts` (transport per core profile: this
  computer, an SSH host, a Windows SSH host or a share container),
  `server/src/herdr-core/ssh-forward.ts` (the shared Unix SSH flow: one
  remote `cat` of `core.lock`, then a stream-local forward to that socket),
  `server/src/herdr-core/transport.test.ts`
- `server/src/herdr-core/container-transport.ts`,
  `server/src/herdr-core/container-transport.test.ts` (share-world 1.2: a
  share container's core over SSH through `<engine> exec -i … sshd -i`, started as
  the container's root so its account can't touch the login's keys; the
  host key is read through the engine on each connect and pinned in a
  known-hosts file in the connection's own runtime directory, never
  `~/.ssh/known_hosts`; user `box`, the person's own agent or default keys;
  every option derived from engine and share id; `-F /dev/null`,
  `ForwardAgent=no`, `ForwardX11=no`, and `ClearAllForwardings=yes` on the
  lock read, so the person's SSH config and the container's sshd config
  never add a forward (design D11); golden argv for the read and the
  forward in the test)
- `server/src/herdr-core/share-route.ts` (share-world D14: the SSH options
  every login to a share container carries, World's own agent and key alone
  among them, and the slot the sharing feature fills with the way into a
  container another person shares)
- `server/src/share/keys/` (share-world D11 and D14: `world-keys.ts`, World's
  own ed25519 login key, made on first need and held only in World's process,
  and `worldLoginOptions`, the `IdentityAgent`, `IdentityFile` and
  `IdentitiesOnly` options; `agent.ts`, the SSH agent World answers itself on
  a socket in a private runtime folder; `fresh-key.ts`, the recipient giving
  a restarted World's new key with `login_key` before a login. Created in
  `server/src/rpc/core.ts` `composeCore`, stopped with core; the container
  transport puts the sharer's key in its own container before every connect)
- `server/src/herdr-core/host.ts` (`coreHostForProfile`: a share container's
  scripts run inside it through its engine, never on this computer, with
  their output capped; its probes run a plain `/bin/sh` with the image's
  fixed `HOME` and `PATH`, never the account's rc shell; its
  `sharedContainer` marks it, `coreHostScope` names its usage scope)
- `server/src/containers/bounded-run.ts`,
  `server/src/containers/bounded-run.test.ts` (share-world D11: every read of
  what a share container prints goes through copy-in's capped process port;
  past the cap the process is killed and the call fails plainly)
- `server/src/herdr-core/container-refusal.ts`,
  `server/src/herdr-core/container-refusal.test.ts` (share-world 1.2a: code
  that would build its own `ssh` to a container's login refuses with "Not
  available in a shared container yet" and never runs on this computer;
  host-runtime's bound commands, uploads and the web IDE use it; files,
  memory, usage and agent transcripts already run through the core's own
  host methods; source links and Shipyard folders read no container)
- `server/src/connections/container-profile.ts`
  (`refuseHandMadeContainerProfile`: `connections.create`, `update` and
  `test` refuse a `container` profile; only the containers verbs add one)
- `web/src/coreConnections.ts` (Settings lists a container row with engine
  and share id, no SSH fields; its card points to Integrations, Containers
  instead of offering Remove)
- `server/src/containers/share-container.ts` (pair-box facts: container name,
  core session and state directory, login and host-key commands)
- `server/src/herdr-core/shared-input.ts` (share-world 5.1: typing, messages,
  answers, keys and float shells into a shared container are sent only while
  this World holds the terminal's driver lock; asked right before dispatch in
  `runtime.ts`, `typing.ts` through `watches.ts`, and `float-shell.ts`; the
  decision is `server/src/share/drivers/gate.ts`)
- `server/src/share/tasks/runs.ts` (share-world 2.6: `world.core.launch` with
  `share_task` claims the task's one run in the shared container's tasks file
  before starting, starts in the task's worktree and records the terminal;
  wired in `server/src/rpc/core.ts`)
- `server/src/share/run-env.ts`, `server/src/share/run-env.test.ts`,
  `server/src/share/shared-run-program.ts`,
  `server/src/share/shared-run-program.test.ts` (share-world D5: a harness
  launch on a shared container spends this World's account, so it runs only
  as the adapter's headless command at the image's root-owned path
  (`pairBoxExecutable`), started by the run's relay under the starter's own
  account with its prompt on stdin (D17); its terminal in core runs only
  `sharedRunView`, the image's `run-view.mjs`; a profile, a resume or a
  launch with no prompt is refused; `launchCore` takes the view as
  `program` (`server/src/herdr-core/launch-file.ts` `CoreLaunchProgram`),
  never `coreShellArgv`; a launch file it could not hand over whose kill core
  did not confirm throws `CoreLaunchFileUncertain`, and `launchCore` answers
  `uncertain` with `held_terminal`, which keeps the task's claim on that
  terminal (tests `launch-file.test.ts`); `server/src/herdr-core/launch-failure.ts` words a
  failed `terminal.run`)
- `server/src/share/broker/`, `containers/pair-box/model-relay.mjs.txt` (share-world
  D5: a shared run's model calls are made by the World that starts it, so its
  token never enters the container. `launch.ts` opens the way before
  `terminal.run` from `server/src/rpc/core.ts` and refuses the run without it;
  `runs.ts` ends it with the run, the share, the connection or World;
  `broker.ts` checks and sends each call; `policy.ts` says what may pass,
  from the adapter's `model` (`server/src/share/harness/claude.ts`);
  `frames.ts` is the form both ends speak; `redact.ts` keeps the credential
  out of answers. The relay runs in the container over
  `CoreHost.runArgv`, as `sharer` or `guest`, never `box` (D17), admits only
  its own account's connections and starts the run from World's `start`
  frame. `bun run test --live
  server/src/share/broker/broker.live.test.ts` runs the image's real agent
  against a stand-in provider on Docker)
- `server/src/share/egress/`, `containers/pair-box/egress-relay.mjs.txt` (share-world
  D11: a share's opt-in internet access. The container keeps
  `--network=none`; `run-spec.ts` adds the `herdr-world.network=internet`
  label and the proxy variables, `supervisor.ts` keeps one relay per running
  container with that label through `docker|podman exec -i -u box … node -e`,
  following the inventory's reads, `egress.ts` carries each connection under
  a window and `policy.ts` lets only public addresses through, checked after
  World resolves the name. `start_again` makes a container anew when only its
  network differs from its share's (`placement.ts`, `container-check.ts`).
  `bun run test --live server/src/share/egress/egress.live.test.ts` checks it
  on Docker with the image as built)
- `server/src/herdr-core/host-runtime.ts`
- `server/src/herdr-core/host-runtime.test.ts`
- `server/src/herdr-core/town-move.ts`
- `server/src/herdr-core/town-moves.test.ts`
- `server/src/herdr-core/connections.test.ts`
- `server/src/agent/process-transcript.ts`
- `server/src/agent/published-conversation.ts` (Chat reads the conversation World publishes)
- `server/src/agent/process-transcript.test.ts`
- `server/src/herdr-core/headless-chat.test.ts`
- `server/src/herdr-core/harness.ts`
- `server/src/agent/published-conversation.test.ts`
- `server/src/world/agent-move.ts`
- `server/src/world/agent-move.test.ts`
- `server/src/world/agent-move-views.test.ts` (two connections of one Herdr
  through the real TUI side)
- `server/src/world/agent-move-sides.ts`
- `server/src/world/move-settle.ts`
- `server/src/world/agent-rehome.ts`
- `server/src/rpc/agent-move.ts`
- `shared/agentMove.ts`
- `web/src/world/town/townRuntimeMove.ts` (handoff request and its toast outcome)
- `web/src/world/moveBoardRefuses.ts` (`?moveBoardRefuses=1` testing switch)
- `server/src/herdr-core/shared-state.ts` (`waitsWithoutResult`: started-harness readiness)
- `server/src/herdr-core/harness-start.test.ts`
- `server/src/herdr-core/testing/capture-harness-start.ts`
- `server/src/herdr-core/testing/recorded/core-0.1.21-harness-start.json`
- `server/src/herdr-core/core.live.test.ts` (native status in the unified read
  model; places agents through a scratch core's `herdr-app` document)
- `server/src/herdr-core/testing/scratch-core.ts` (isolated real core; `rpc`
  and `setDocument` act as another Herdr client)
- `server/src/herdr-core/harnesses.live.test.ts` (ready, blocked and completed reports)
- `scripts/herdr-core-smoke.ts` (checksum-verified newest-release live suites)
- `scripts/release-walk/contract.py`, `scripts/release-walk/assets.py` (pinned
  release-walk core download and receipt version)
- `scripts/check-homebrew-runtime.rb` (Homebrew install acceptance fixture)
- `server/src/herdr-core/`
- `server/src/rpc/core.ts` (share-world: the shared-container launch, qualified by connection and generation, with the task claim and the run broker)
- `server/src/share/shared-run-program.ts`
- `server/src/share/broker/` (per-run model relay)
- `server/src/share/tasks/runs.ts`
- `server/src/rpc/core.test.ts`

**Pitfalls:**

- Core moves and explicit space renames edit the shared document. A conflict
  rereads and reapplies only the original intent; unknown results are not replayed.
  Labels remain compatibility output, never a second placement authority.

## Usage reference

## Runtime support

A host is this computer or one exact OpenSSH alias / `user@host` destination.
The service and CLI discover herdr-core and the Herdr TUI on each host and connect
every runtime found. `herdr-world connections add sample@host.example` needs no
runtime flag. `herdr-world connections discover <host-id>` repeats discovery;
connecting a host also repeats it. Discovery checks presence and version, never
starts or installs a runtime. Saved live endpoints remain available even when
the runtime executable is off PATH. Core uses `HC_SESSION` locally (otherwise `default`)
and its standard state directory, including `XDG_STATE_HOME`.

An empty host stays saved and reports **No runtime installed**, with the registered
runtime choices. Installation always needs a person's action. Once any runtime is
found, host responses offer no installation suggestions; the Integrations API
lists additional runtime choices per host. A probe failure is an unavailable or
degraded host, never evidence that a runtime needs installing. SSH uses fixed,
bounded, noninteractive probes; passwords, keys and arbitrary SSH options are
never saved. Set SSH policy in OpenSSH configuration; use `--windows` for a Windows
SSH host.

Each runtime retains its own immutable connection ID and generation. One failed
runtime makes the host degraded while reachable siblings remain actionable.
Retained topology for the failed or removed runtime is stale and non-actionable.
Rediscovery reuses a removed runtime's ID, with a new generation on reconnect.
Legacy profiles on this computer or the same exact SSH destination become one host
without rewriting runtime IDs, room positions, pins, colours or saved Hosts filter
ticks. Different SSH aliases are not resolved or guessed to be the same machine.
Explicit startup socket/session/SSH overrides retain their pinned runtime behavior.
Per-runtime auto-connect settings remain effective after migration; a host's flag
reflects whether any member enables it. Startup connects the saved default and
profiles with auto-connect enabled, then discovers eligible hosts. A failed host
or catalogue write does not prevent other startup targets from connecting.
When automatic discovery finds only existing runtimes in a legacy registry, it
keeps discovery metadata in memory without rewriting that registry. An explicit
host discovery or a newly discovered runtime persists the host schema migration.
Disconnecting one runtime keeps it stopped when a sibling reconnects or its
per-connection Connect is used. Explicit host Connect or rediscovery connects all
found runtimes; newly discovered runtimes connect during automatic discovery too.

`herdr-world ls` returns hosts with their runtimes and rooms; `connections` lists
host/runtime kind, version and state. Existing per-connection API arrays and legacy
runtime-specific CLI add flags remain available. The current browser Hosts and
Manage connections screens still present runtime entries; their host grouping is
a separate screen change. See [host connections](../../../docs/host-connections.md) for the
API shape and migration rules.

herdr-core is primary for new agents when installed and connected. Choose a
Herdr TUI room to launch there instead.

`service uninstall` removes current and legacy World user services on macOS and
Linux when their definitions identify them as World-owned. It preserves settings,
tokens, unrelated services and herdr-core's login item.

✓ means supported. **partial** links to a limit; **not yet** means World has
no control for it. Platform and harness limits apply across the table.

| Capability | Herdr TUI | herdr-core |
| --- | --- | --- |
| Local discovery and connection | ✓ | ✓ |
| Unix host over SSH | ✓ | ✓ |
| Windows host over SSH | [partial](notes.md#runtime-limits) | [partial](notes.md#runtime-limits) |
| Town, Desk, Board and Needs you | ✓ | [partial](notes.md#runtime-limits) |
| Open terminals, type and resize | ✓ | [partial](notes.md#runtime-limits) |
| Start and stop agents | ✓ | [partial](notes.md#runtime-limits) |
| Room shells | ✓ (Herdr Float plugin) | ✓ (World's float shell) |
| Chat and asks | [partial](notes.md#runtime-limits) | [partial](notes.md#runtime-limits) |
| Files and Git changes | [partial](notes.md#runtime-limits) | [partial](notes.md#runtime-limits) |
| Worktrees | [partial](notes.md#runtime-limits) | [partial](notes.md#runtime-limits) |
| Ranger | [partial](notes.md#runtime-limits) | [partial](notes.md#runtime-limits) |
| Pins | ✓ (World only) | ✓ (shared with Herdr apps) |
| Notifications and chimes | ✓ | [partial](notes.md#runtime-limits) |
| Usage and fuel | [partial](notes.md#runtime-limits) | [partial](notes.md#runtime-limits) |
| Harness integrations | [partial](notes.md#runtime-limits) | [partial](notes.md#runtime-limits) |
| Herdr phone app pairing in World | [not yet](notes.md#runtime-limits) | [not yet](notes.md#runtime-limits) |
| World on your phone (browser/PWA) | ✓ | ✓ |

### Runtime versions

- **Herdr TUI:** the verified current range is **0.9.0–0.9.5**, terminal
  protocol **22**; World installs **0.9.5**. Legacy codecs **14–20** remain
  supported. Protocol **21**, older protocols and future protocols are refused.
  A newer TUI using a supported protocol can connect; it is outside this verified
  version range. Upgrade World for an unsupported protocol. Never downgrade a
  live server to make it connect.
- **herdr-core:** **0.1.22** is the verified baseline, also checked against
  **0.1.21**. There is no version pin or read-only certification gate: older
  and newer releases can connect when
  they provide the required methods and features. A missing feature is refused
  with a reason. Before 0.1.21, attaching an observer can move a terminal to
  core's headless size; World reports the move. The daily and manual
  [release smoke](../../../docs/development.md#herdr-core-release-smoke) checks newer
  releases for drift without changing your installed runtime.
  Release-walk acceptance pins **0.1.22** for repeatable runtime downloads and
  receipts; install previews and fake release fixtures use the same baseline.

### Shared Herdr app layout

The [shared-layout design](app-layout-design.md) records the owner's 2026-11-27
decision: World is a peer of the desktop app, with no World arrangement of
core rooms. The active
[placement change](../../changes/core-app-placement-contract/proposal.md)
tracks three deliveries: design, reads, then writes/migration.

World reads the machine-local `herdr-app` document with `doc.get` on each core
connection and generation (`app-layout.ts`). It rereads on a local `doc` event,
after a missed event cut and on every reconnect; linked machines' events and
other documents are ignored, and an overtaken reply never replaces a newer one.
The document's exact schema comes from
[`mirror::Document`](https://github.com/herdrdev/herdr-app/blob/1180a5cec3b8bd4dfebf4a9b217ab8cb59a96ffa/src/mirror.rs)
and [`layout::Node`](https://github.com/herdrdev/herdr-app/blob/1180a5cec3b8bd4dfebf4a9b217ab8cb59a96ffa/src/layout.rs):
spaces hold named tabs in document order, including empty tabs; their block,
row, column and stack nodes (and their
floating panes) name terminals. Unknown node types and fields stay in the raw
JSON and place nothing. A reference with `/` is a linked machine's terminal:
shown, never acted on. A core without `doc.get`, or a document that fails to
parse, is **unavailable** (World keeps the last good layout), never absent.
Known string/list fields default only when omitted: explicit null (for example
`spaces: null`) is malformed. A document event arriving between read publication
and promise cleanup still schedules its read on that same generation.

Placement, for every view and the CLI: a terminal in the document sits in its
space and tab, named as the app names them (an unnamed space takes its
folder, a tab name or its oldest agent, as remembered names). Otherwise it
joins the room of its working folder, named after that folder; separate crew
worktrees are separate rooms. Without a working folder it is in the core's own
room. `herdr.space`, `herdr.tab`,
`where`, M1 layout and parentage never place or name a room. Room IDs are
`hc:space:<id>` for a plain space ID (else a digest) and `hc:folder:<digest>`.
Folder paths use the core host's syntax: Unix absolute paths, Windows drive
roots and UNC shares keep their native spelling. World removes trailing
separators while keeping roots absolute; its own OS never resolves these paths.

World creates named spaces, launches agent tabs, moves desks/panes and explicitly
renames/closes spaces in this document. A desk started in a room is a desk of
that room (#1841): an agent, a **Terminal** from Town, Desk or Board
(`world.create` passes `place` to `launchCore`) and a plain shell World moves
here from another runtime each get a tab of their own there, kept. A launch into
a folder-derived or unplaced room turns it into one new space in the same write,
as joining it by a move does: its existing terminals come along as one desk, so
the new desk never lands in a second room of the same name. A resident another
editor placed meanwhile stays where that editor put it. World's float shell
alone stays unplaced and not kept. Folder-derived rooms cannot be renamed;
create a named shared space first.
Every `doc.set` uses the version just read. Only definite conflicts are retried,
with the original targets and programs, at most eight attempts within five seconds.
Missing or changed targets refuse; an unknown result rereads without replay.
Adoption sets `keep:true` before inserting a pane. Compatibility labels/captions
follow committed placement; a later failure reports partial/uncertain placement
and never restores a saved whole document.

World never writes to a core on connect or on a read. **Hosts → Manage
connections →** a connected core's **Publish legacy layout** imports, for that
core only, missing legacy spaces/tabs (including empty ones) and labelled
unadopted terminals, preserving existing app names/membership. Crew gets distinct
desk tabs. Schema-2 migration acknowledgements/provenance and checkout metadata
reuse `core_topology` and its existing limits, with no automatic trimming; its
legacy names/tabs have no layout authority. Committed IDs carry room references,
Board/Town pins and checkout metadata. Acknowledged import does not resurrect
spaces later removed in the app. Reference remapping also recovers after commit
before acknowledgement and on a second connection to the same durable core. Moving the last pane does not prune its foreign
source container. Removing a checkout preserves an app-owned space.

Upkeep runs only when core reports a terminal added or removed after World
connected. A removed terminal (core answers `not_found`; addresses are never
reused) leaves the document whoever created it, with any tab it left empty;
spaces stay. A new live terminal whose `herdr.space`/`herdr.tab` labels name a
place the document lacks is adopted there alone, so a `herdr.space=crew` desk
joins **Crew**. Labels and `where` go only to terminals the same edit adopted;
an existing `where` is never replaced and no placeholder name is written. An
unnamed space keeps its folder, so Herdr names it from that folder: an agent
launch into a folder or main room, and a room created with a blank name (it
needs a name or a folder), write no space name. Only terminals the edit
adopted get `keep`. Tapping a
desk with no terminal says why instead of doing nothing.

Preview: `?coreFixture` → **Manage connections** → **Fixture core** → **Start
fixture core** shows the **web** space (reviewer, builder, tests, scout), the
api/docs/infra spaces and crew folders; **Herdr app: rename web space** and
**Herdr app: move scout** edit the document as another client would, with no
reconnect. `?coreFixture=no-layout` has no document: crew-1 and crew-2 are
separate folder rooms despite shared labels.
`?coreFixture=no-layout-windows` gives crew-1 `C:\Projects\crew-1` and crew-2
`\\server.example\share\crew-2`; start it the same way and check both folder
rooms in Town and Board. These are synthetic paths, not real Windows evidence.

Write-stage previews (dispatcher starts an isolated preview; no owner runtime is
connected by these testing switches):

1. Open `/town?coreFixture=migration` → **Hosts → Manage connections → Fixture core
   (testing) → Start fixture core**. Close the dialog and note the separate
   **crew-1**/**crew-2** folder rooms: connecting wrote nothing. Reopen it and
   click **Publish legacy layout** on the **Fixture core** connection card.
   Town and Board now show **Crew** with distinct **crew-1** and **crew-2** desks,
   plus migrated **Review** and **Empty** spaces. Clicking Publish again changes
   no membership and restarts no programs.
2. Open `/town?coreFixture=layout-conflict` → the same **Start fixture core**.
   In Town drag the **research** desk from **web** into **docs**. The first write
   races another editor: the desk moves and **Infra edited elsewhere** survives.
   Open **web**'s room plaque, choose **Rename**, enter **Shared web**, and confirm.
   Switch to **Board**: **Shared web** and the research desk under **docs** agree.
   **Race next layout edit** arms another one-shot conflict without file edits.
3. Use **Remove fixture** when finished. These fake-core previews cannot appear
   in Herdr's actual phone app. The authorized owner/dispatcher separately tries
   the same move and explicit rename on the reported real machine and records
   before/after Town, Board and actual phone **Spaces** captures with matching
   machine and committed space/tab IDs; verify Linux **Crew** has its desk tabs.

Q8 remains open for real desktop/phone rendering and before/after Town, Board
and phone evidence. Fixture pictures are not phone evidence. The standalone browser check can save
synthetic before/after Town and Board PNGs plus draw/dimension receipts:

```sh
# Each viewport is a separate invocation under the two-minute file deadline.
for viewport in phone mac-laptop linux-half linux-wide portrait; do
  CORE_APP_LAYOUT_CAPTURE_VIEWPORT="$viewport" \
    CORE_APP_LAYOUT_CAPTURES="$PWD/.agents/captures/core-app-layout" \
    CHROME_BIN=/path/to/chrome bun run test web/src/world/CoreAppLayout.quick.browser.test.ts || exit 1
done
```

It uses the shared capture helper at all five repository viewports; the phone
viewport is browser emulation, never an actual phone comparison.
The standalone check reserves the shared browser exclusively, so competing
software-rendered Town scenes cannot consume its readiness deadline. Animation,
real timers and draw/revision checks remain enabled.

### Runtime limits

- **Windows:** local core and Windows SSH core have not been tested on real
  hardware. Fake-host and PowerShell-on-Linux tests cover the transport, not
  real Windows ACLs, named pipes or keys. Core has no Windows ARM64 build.
  World can install core on local Windows x64; Windows SSH setup is manual.
  Windows hosts support terminals and native runtime controls, but not the
  Unix-based file, Git, worktree, transcript-history or usage tools.
- **Core releases:** unreleased changes after **0.1.22** wait for the next
  core release. Released versions retain read-write support; the smoke flags
  drift. The [protocol questions](spec.md#upstream-questions-q1q11)
  record the remaining upstream boundaries.
- **Views and rooms:** core supplies status. A harness that reports none stays
  **unknown**. Core agents have no quest controls or Town step bubbles; use
  Chat or Terminal. **Spaces** in World is a Herdr TUI workspace view. Herdr's
  phone Spaces is a separate app reading the shared core document. Linked-machine
  core terminals are observations, not directly controllable desks.
- **Town moves on core:** move a desk or agent within the same core through
  the shared document. Joining a folder room's desk (no shared space yet)
  moves that desk's terminals into the same new space in the same write.
  Opening the same checkout twice at once reuses one space. An
  invalid/unavailable layout, changed target or missing
  document/adoption method refuses with a reason, without runtime fallback.
- **Move agents between runtimes:** drag a desk into a room of the other
  runtime (Herdr TUI ↔ herdr-core), or choose **Move to…** on its Town peek,
  in Town's **M** chooser (rooms marked "another runtime") or on its Board
  peek; on Board, dropping a single-terminal card on another runtime's tab
  works too. World starts the agent's harness in that room with its
  conversation resumed (`claude --resume`, `codex resume`) in the agent's
  folder. For a core agent World finds the conversation from a session linked
  in its Chat, Claude's process record, the rollout file Codex holds open
  (its name carries the session ID), or the launch arguments; a Codex that
  no longer holds its rollout open needs its session linked in Chat first.
  With nothing to resume (a plain terminal, or an agent World cannot
  find a conversation for) World first says the conversation won't continue;
  once you confirm, it starts a new shell, or the same harness fresh, in the
  same folder. It waits until the new one is
  ready, carries the desk's colour, pin, Board place, strings and spawn lines
  to the new desk, then closes the original. The desk it left goes when
  nothing else is in it: Herdr closes a tab with its last pane, and on
  herdr-core World removes the ended terminal from Herdr's shared layout and
  drops its tab only if the tab holds no other pane; a row, column or stack
  the removal empties goes too, so a desk that was once split leaves no empty
  row (`AppDocument.removeTerminal` in `app-layout-edit.ts`) (core keeps an ended
  terminal's record, so layout upkeep alone would keep the empty desk;
  `forgetEndedCoreTerminals` in `server/src/herdr-core/app-layout-maintain.ts`).
  A copy that exits as it starts leaves no desk either. The new desk carries
  the name World shows (a desk label a person gave, else the agent's given
  name, else the harness; `carriedName` in `server/src/world/agent-move.ts`
  with `paneName` in `shared/worldNames.ts`), and a desk holding only a shell
  arrives as a desk of its own, on herdr-core placed and kept. A Codex thread
  with no saved rollout yet (a fresh agent holds its thread lock first) is
  not resumed: the move asks to start it fresh instead of closing it for a
  `codex resume` that would fail (`saved` in
  `server/src/world/agent-move-sides.ts`). Moves within one runtime still
  use that runtime's own move and keep the agent running. A pinned desk moves
  to any room it can go to, on either runtime, and stays pinned there, so a
  desk moved in from Herdr TUI (pinned) moves on again. Refused, with the
  reason, and nothing started: a working agent or one asking a question on
  its screen (a fresh agent's update or startup question; answer it first),
  a plain terminal running a program, a desk with more than one terminal, a
  core agent whose own
  spawned agents would end with it, a runtime on another machine, or a stale
  or reconnected host. If the new agent does not start within a minute, the
  half-started one is closed and the original keeps running. If the original
  starts working, splits or starts agents of its own before it closes, the new
  one is closed and the original stays, desk and all. When a runtime
  does not confirm that an agent ended, or a reply is lost, World says which
  one may still be running instead of reporting a move: a lost start keeps the
  original and names the new one; a lost close that leaves the original
  unreadable keeps the new one and its desk.
  Codex keeps one conversation open at a time, so a Codex agent closes first
  and then resumes in the new room; if it doesn't start there it resumes back
  in its own room, and if that fails too the message says which `codex
  resume` command continues it. If the Codex agent starts there but the
  Board refuses its desk, the original has already closed: the toast says it
  moved and that its desk details stayed behind (colour, pin and links stay
  on the old desk). Testing switch: open World with `?moveBoardRefuses=1`
  (the page drops it at once; it lasts until a reload, `=0` turns it off) and
  every move to another runtime asks the service to refuse its desk rehome
  (`web/src/world/moveBoardRefuses.ts`). A Claude copy that reports a new
  conversation instead of its own is closed and the move goes the same way.
  Two connections that reach the same Herdr are one runtime: Move to…
  doesn't offer the other's rooms as another runtime, and a move between them
  is Herdr's own. A core desk moved to another core room keeps running and
  keeps its Board colour, pin and links. Each move step is logged by the
  service under `agent-move` (`move admit`, `move start`, `move recheck`,
  `move rehome`, `move close`, `move unpin`, `move outcome`), and a refused
  move's toast shows the reason. A Herdr TUI original counts as closed only
  once Herdr stops showing it (about five seconds), else the move says it may
  still be running; a pin kept under the other connection of the same Herdr
  goes only then. A moved agent can't
  move again for about 20 seconds ("still settling"). A move outlives the
  page's socket: each move carries a `move_id`, and a page whose socket
  closed mid-move asks again with `follow` once it reconnects and gets that
  move's outcome (`server/src/rpc/agent-move.ts`, kept in memory ten minutes;
  `move reply lost` and `move follow` in the log). The page's heartbeat keeps
  a slow socket that still delivers (`web/src/api.ts`), so a remote link
  doesn't close it mid-move.
- **Core agent environment (Unix):** New agent finds and starts the harness
  through the core host's `$SHELL` (`/bin/sh` when unset): interactive on Linux,
  login and interactive on macOS. Supported shells are sh, bash, zsh, dash,
  ksh, mksh and fish. Their startup files can add tools such as nvm and bun.
  World receives the executable path, without collecting,
  copying or saving the shell environment. Other shells (including csh, tcsh,
  nu, xonsh and elvish) keep direct launching with the inherited environment;
  their startup files are not loaded. Startup files that replace the shell
  with another shell or tmux can prevent launch or time out the catalog probe.
  Windows keeps native launching.
- **Core launch arguments:** choose a room whose launcher says **Starts in
  herdr-core**; a room's name alone does not identify its runtime. World gives
  core the executable and arguments directly, including long Claude settings
  and multiline prompts. It does not type a launch command into a terminal.
- **Claude in Herdr TUI rooms (Unix):** Quick start and profile launches give
  Claude a short settings-file path, so the full status-line tap cannot be cut
  off by a terminal's input-line limit and leave the shell at a `> ` prompt.
  World prepares the file on the selected host, outside terminal input, in
  `~/.cache/herdr-world/claude-launch/`. Files contain only World's tap settings,
  are private to the user and reused for identical tap content; user settings
  stay untouched. If preparation fails, New agent reports an error before
  creating a tab or starting an agent. Windows keeps inline settings.
- **Core agents run by wrappers and headless:** a core desk shows the agent
  that runs in its terminal's foreground, as Herdr's TUI finds it: the
  foreground program, else, on a core on this machine (Linux), the processes
  in its foreground group, nearest first. So `bash run.sh` running
  `claude -p … | tee log`, or `sh -c "claude …"`, shows Claude, looking as if
  started directly; a plain shell running `git` or `bun test` stays a plain
  terminal. A remote or macOS core reports only the foreground program, so a
  wrapper there shows its agent only once the agent reports status itself.
  A live headless run (`claude -p`, `codex exec`, `gemini -p`,
  `opencode run` and the like) counts as working, report or none, unless it
  asks you something. An interactive agent's status is its own report; with
  none it stays unknown, never working. A working or waiting report from an
  agent that has left the terminal (killed mid-turn, with a shell, editor or
  empty wrapper in front) is stale: World shows it idle, so it walks to the
  bar and its desk and room go dark. A report speaks only for the harness that
  runs: when another harness replaces the one that reported, or a new process
  starts after World saw the reporter exit, the newcomer is unknown (working,
  if headless) until it reports itself. An agent World saw run inside a
  still-running wrapper stays at that desk's terminal after it exits, idle, so
  it walks to the bar between headless calls instead of vanishing; once the
  wrapper ends and the shell is back, the desk is a plain terminal again. A
  word that is an option's value never marks a run headless
  (`codex -C exec` is interactive Codex in a folder named `exec`). A shell
  function or alias piped into another command (`f | cat`) runs as a copy of
  the shell; World looks inside it as it does a wrapper.
- **Codex status on Linux core:** working/idle comes from Codex's native
  OSC 7501 reports, just as on macOS. If core publishes no status, World
  shows **unknown** even when Chat and Terminal work. World cannot recover
  missing core/harness reports from the screen or transcript; that reporting
  limitation needs a fix in the runtime or harness. Linux core **0.1.21** with
  Codex **0.167.0** can publish idle/working; the missing-report case is not
  a general Linux status-mapping restriction in World.
- **Started agents show ready:** Codex reports working for a moment while it
  starts, so core counts a turn before anyone asked it anything, and World's
  launch sets `herdr.seen=0`. Claude Code and Codex end a turn that has a
  result with `done`, so World shows them **idle** whenever they say idle,
  and pushes no finished alert for that turn. Other harnesses keep Herdr's
  rule (idle above seen is done). A World page looking at the desk raises
  `herdr.seen`, which is why older builds only sometimes showed `done`. To
  re-record with a new core or harness:
  `HERDR_CORE_BIN=<herdr-core> bun server/src/herdr-core/testing/capture-harness-start.ts <out.json>`
  (scratch core and harness config; it copies only the sign-in files).
- **Terminal size:** watching never sends a resize. An open core Terminal tab
  also holds an interactive viewer: it fits the terminal only when no Herdr
  app pane holds it. Typing takes the size by core's rule; using an app pane
  takes it back. Closing or minimizing gives it back. Older cores have the
  observer exception above. Core allows four watches per page and 32 per service.
- **A grid wider than its window** (an app pane's or core's headless size)
  draws at no less than `MIN_WATCH_SCALE` and the view scrolls, with a visible
  scrollbar (`web/src/world/coreWatch.css`). The grid line under the title
  says "fits this window" only when the scaled drawing fits the visible area
  (`watchOverflow` and `watchGridText` in `web/src/coreWatch.ts`); otherwise it
  says the grid is wider (or taller) than the window and to scroll (#1392).
  The watch is never laid out wider than its window: inside the Inspector's
  flex body `.core-watch` keeps `min-width: 0`, or a docked window would clip
  the drawing while the view measured itself as fitting. World fits the grid
  it holds to the view without the scrollbars a larger drawing shows, and
  rescales before the next paint. Town's docked window is covered by
  `?stage=docked` in `web/src/world/CoreFiles.browser.tsx`, run by
  `server/src/herdr-core/files.quick.browser.test.ts` at 1440×900 and 1024×768 (#1656).
- **Core input and stopping:** World checks the original program before a send
  or kill. Core can still type queued input into a replacement shell, or end
  a new child created during a kill. World names any extra ended terminals.
  An **Uncertain** result is never retried automatically; check before trying
  again. See upstream questions Q3 and Q11 in the protocol questions above.
- **Chat and asks:** transcript support depends on the
  [harness and platform](../../../docs/core-harnesses.md); input can still work without
  a readable conversation. On Linux and macOS, core Chat can identify headless
  `codex exec` and `claude -p` conversations from the foreground process's own
  session record or unique writable transcript (or Claude session debug file).
  SSH discovery runs on that agent's host. It never chooses the newest Claude
  or Codex file in a directory: missing, unreadable or ambiguous process evidence
  leaves Chat unavailable unless an explicit session reference is present.
  Runs that disable session persistence have no transcript to read.
  Verified local Linux asks can receive saved answers
  in their original session. Remote and unverified asks use `ask get` or `--wait`.
  `--owner-only` means only you can answer.
- **Ranger:** on core it reads the current screen, not terminal scrollback or
  agent history. Use World's controls to start/stop agents or split terminals.
  Its file and worktree tools need a Unix host.
- **Notifications:** core sends Web Push for working → done and needs-you
  status changes. It has no Herdr TUI custom notification stream or its
  “for you” chimes. A core push opens World, without a verified Chat-session
  target. Browser permission and HTTPS requirements apply to both runtimes.
- **Usage and integrations:** World's usage/fuel collector reads Unix Herdr TUI
  and core connections for Claude Code, Codex, Pi and Gemini. Core attribution
  needs explicit resume/session arguments or a uniquely resolved Codex title;
  other records remain host-level. World's harness skills work with
  either runtime; core status comes only from core, never TUI hooks or screen
  inference. See [integration differences](../../../docs/harness-integrations.md#runtime-differences).
- **Phone pairing:** World has no pairing UI for Herdr's phone app on either
  runtime. Use Herdr's own tools for that app. To use World on a phone, open
  World's URL and [install its PWA](../../../README.md#install-as-a-pwa).

This table follows the [TUI protocol checks](../../../shared/herdrIdentity.ts),
[core connection tests](../../../server/src/herdr-core/connections.test.ts),
[host tools](../../../server/src/herdr-core/host-runtime.test.ts),
[core controls](../../../server/src/rpc/core.test.ts) and
[service wiring](../../../server/src/service/world-service.ts).

Agent questions, answers and task results survive service restarts in the
instance's private `world.sqlite`. The service sends alerts for you from a durable
outbox; an interrupted send retains explicit uncertainty. Retrieve answers with
`herdr-world ask get ID` or `--wait`. New asks from a verified local Linux
agent can also receive the saved answer in their original Chat session without
`--wait`. Town Summary’s Outbox keeps waiting, unconfirmed and not-sent deliveries separate
from open questions; you can close a delivery or explicitly resend to the
same session after accepting a possible duplicate. A changed session is skipped.
See [migration and backups](../../../docs/DEPLOYMENT.md#durable-questions-results-and-backups).

The service also exposes shared [harness usage data](../../../docs/usage.md): bounded
token records from Claude Code, Codex, Pi and Gemini logs on qualified local or
SSH hosts, with source health, host/workspace/tab/pane rollups and optional
versioned price-table estimates. Town's expenses boards and Board's summary,
host zones and workspace cards read it (below).

The [usage analytics API and CLI](../../../docs/usage-analytics.md) expose that data by
agent, Git project, room or UTC day through `world.usage.analytics` and
`herdr-world usage`. Active and waiting-on-you milliseconds are observed runtime
status intervals, with explicit partial coverage; idle is never owner wait and
gaps remain unknown. Numeric daily time history stays in the instance's private
data folder for seven days; open intervals never resume after restart. Tokens
come from existing logs, Pi's explicitly recorded cost is separate from optional
price estimates, and Claude/Codex cost stays unknown without reported numbers.
PR counts are distinct known authored PRs in the configured work-source catalogue,
with source creation/merge dates and current session-qualified links for agent
attribution. Missing sources never imply zero. Reads refuse unqualified pane/room
filters, unsupported windows and arbitrary paths. `usage --fixture` runs a
synthetic example offline, including an owner wait and a usage limit.

## Foreground admission

See [Foreground admission](../ask-answer-delivery/notes.md#foreground-admission) for agent input checks, restarts and wrapper scripts.
