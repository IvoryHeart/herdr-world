# runtime-federation notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec. Per-host file access is delivered; sections remain planned: [towns-per-host](../../changes/towns-per-host/specs/runtime-federation/spec.md): reading another host through its runtime with nothing installed, and publishing hosts, reach and sections.

**Surfaces:**

- Manage connections, Hosts filter, aggregate observations and World's host read and watch.

**Code:**

- `server/src/host-access/` (shared file ports, TUI binding, parser/reach tests and isolated runtime fixtures)
- `server/src/host-access/{host,stat,facts,reach}.ts` (one runtime route per generation, capability refusal with "update hc", GNU/BSD listing parser and reach publication)
- `shared/hostGrouping.ts`, `server/src/service/world-commands.ts`, `server/src/world/world-cli-ls.ts` (stable machine keys, hello/linked-row aliases, first-runtime colour and published reach shared by every view and CLI)
- `shared/hostShare.ts` (the share a shared container's host group publishes: share id, role, access mode, engine; derived in `shared/hostGrouping.ts` from the container profile's `share_access`, parsed by `parseHostShare`, shown by `web/src/world/sharing/ShareMark.tsx` in the Hosts list, navigator, Desk, Board and Town building label, and by `herdr-world ls` in `server/src/cli/world-ls.ts`)
- `server/src/agent/runtime-session-files.ts`, `process-file-evidence.ts`, `session-file-access.ts`; `server/src/workspace/{remote-files,host-file-read,html-preview-files}.ts`; `server/src/connections/agent-tab-title.ts` (native core and single-command TUI file access)
- `server/src/host-access/tui.ts`, `server/src/workspace/process.ts`, `server/src/agent/codex-compression.test.ts`, `server/src/host-access/tui.test.ts` (binary TUI command output, including stdin, compressed Chat/History/census reads and downloads without a remote zstd tool)
- `server/src/host-access/{facts,stat}.ts`, `server/src/agent/claude-ssh.test.ts`, `server/src/connections/runtime-process.test.ts` (NUL-delimited transcript discovery, metadata checked against requested paths including newline names, and cancellable local continuation discovery)
- `scripts/test-hosts.ts`, `scripts/test-hosts/suites.ts`, `.github/workflows/host-files.yml`, `server/src/host-access/{core,tui}-{library-read,library-update,library-create,host-operations}.live.test.ts` (core-only and TUI-only BusyBox containers without interpreters or World; fresh-container setup in `server/src/host-access/testing/live-host.ts`)

- `server/src/notifications/herdr-notification-listener.ts`
- `server/src/notifications/web-push.test.ts`
- `server/src/world/host-read.ts`
- `server/src/world/host-read.test.ts`
- `server/src/world/host-watch.ts`
- `server/src/world/host-watch.test.ts`
- `server/src/world/world-watches.ts` (starts and stops the host watch and the pull request watch together)
- `server/src/world/pull-request-watch.ts`
- `server/src/world/pull-request-watch.test.ts`
- `server/src/world/agent-activity-cache.ts` (per-session activity maximum World publishes)
- `server/src/world/agent-activity-cache.test.ts`
- `server/src/world/snapshot.ts`
- `server/src/world/snapshot.test.ts`
- `server/src/connections/runtime.ts` (event forwarding)
- `server/src/connections/event-subscription.ts` (subscription ACK and closure lifecycle invalidations)
- `server/src/world/snapshot-invalidation.ts` (read epochs and generation-scoped subscription recovery)
- `server/src/storage/catalog.ts` (in-memory observation cache and recovery-fence ownership and limits)
- `server/src/world/snapshot-types.ts` (published snapshot and service cache types)
- `server/src/connections/runtime-observation.test.ts` (Q04 baseline and closure recovery)
- `server/src/world/world-cross-view.test.ts` (Town, Desk and CLI stale authority parity)
- `server/src/connections/subscription-loop.ts`
- `server/src/terminal/herdr-client.ts` (subscription transport)
- `server/src/utils/herdr-events.ts` (activity-only invalidation classification)
- `server/src/connections/registry-ownership.ts`
- `server/src/connections/profiles.ts` (core profile types `local`, `ssh`
  and `container`; a `container` profile stores only `container_engine` and
  `share_id`, and refuses any SSH field, socket path or core place)
- `server/src/connections/container-profile.test.ts` (container profile
  validation, persistence, published core place, its own host and island,
  never probed by discovery)
- `server/src/connections/first-run.ts`
- `server/src/cli/connections.test.ts`
- `server/src/connections/registry-process.test.ts`
- `server/src/cli/connections.ts`
- `server/src/cli/connection-service.ts`
- `server/src/service/connections-cli.test.ts`
- `server/src/service/connections-cli-instances.test.ts`
- `server/src/cli/connection-service.test.ts`
- `server/src/connections/manager.ts`
- `server/src/connections/manager.test.ts`
- `server/src/connections/host-service.ts`
- `server/src/connections/host-discovery.ts` (a `container` host is never
  probed; its one runtime is the core its share started)
- `shared/hosts.ts` (host types `local`, `ssh` and `container`, a share
  container named by engine and share id; host id `host-share-<engine>-<id>`)
- `server/src/storage/share-store.ts`, `shared/shareGrants.ts` (share-world
  D15: the `shares` and `grants` tables, written together from the revision a
  change was made from; `server/src/connections/container-profile.ts` keeps a
  shared host's role and, for a recipient, the share's identity).
- `server/src/containers/inventory.ts`, `shared/shareContainers.ts`,
  `web/src/world/sharing/useSharedContainers.ts` (share-world D2 and D11: the
  engines' shared containers and the image build, read after each action and on
  a bounded watch, published as `share_containers`; every Settings window, the
  CLI's `ls` and the cross-view test read only that. One read queue with a
  90 s deadline orders a view's look, an action's read-back and the watch;
  at most 200 rows with the count of the rest, and each kept volume with its
  removal command, `web/src/world/sharing/publishedContainers.ts` and
  `SharedContainersPanel.tsx`).
- `server/src/share/repository-review.ts`, `shared/shareReview.ts`,
  `web/src/world/sharing/UpdateReviewView.tsx` (share-world D3a, D3c: a pull
  preview's per-file sanitized net diffs from quarantined objects, the paths
  only commits in between change, the flags for executables, symlinks,
  submodules and files tools run by themselves, and the `confirm` lines),
  `web/src/world/sharing/UpdateStageView.tsx` (the acknowledgment a flagged or
  partly reviewed pull waits for, cleared by a new preview; no change shown
  for a refused or failed stage).
- `server/src/share/pinned-folder.ts` (share-world D3a, D3c: a pulled file is
  written under a private name relative to the descriptor of the folder that
  was checked and published with `linkat`, which never replaces; only the
  private name is ever removed; no descriptor-relative create, no pull).
- `server/src/share/` (share-world: everything a shared container adds on the
  service, the parts below; `testing/` holds its fakes)
- `server/src/share/net/pins.ts`, `library.ts`, `tarball.ts`, `commands.ts`,
  `slot.ts`, `shared/shareNet.ts`, `server/src/features/share-net/`,
  `web/src/world/sharing/DirectConnections.tsx` (share-world D18: iroh's
  native library, never bundled; loaded from `HERDR_WORLD_IROH_LIB` or
  `<data>/lib/iroh-1.2.0/` only when its SHA-256 is the pin's; installed from
  the pinned npm tarball by the recorded `world.command` `share_net`
  `install`, refused while sharing is off; published as `share_net`; shown in
  Settings → Integrations → Containers, "Direct connections", with Install
  and the manual path; `herdr-world share-net status|install [--local]`; the
  installers download it unless `--no-direct-connections`;
  `iroh-type-only.test.ts` keeps production imports type-only. The feature
  API `shareNetKey` gives the library to the direct route.)
- `server/src/containers/` (share-world D11, D13: the container engines, the
  run command, the placement and the image build)
- `containers/pair-box/` (the recipe of the shared container's image:
  `entrypoint.sh` starts core as `box`; `login.sh` is the only thing run as
  root, keeps the SSH host key on its own volume and the login keys on `/run`,
  and starts `sshd_config`'s login server for one connection;
  `model-relay.mjs` runs a paid run under its starter's own account
  (`sharer` or `guest`, D17) and carries its model calls to World;
  `run-view.mjs` shows that run in its core terminal; `exec.sh`
  (`pair-box-exec`) drops and checks Linux privileges before every ordinary
  command, engine or login (R3-11). Raise the
  `pair-box.recipe` label with `PAIR_BOX_RECIPE` in
  `server/src/containers/placement.ts` when World needs the new image)
- `server/src/share/net/` (share-world D14: direct connections between
  Worlds over iroh, which replaced the Tailscale identity adapter and peer
  listener on 2026-12-16. `direct-net.ts` is the port (bind, accept with the
  verified remote endpoint id, dial, streams) and `testing/fake-net.ts` its
  in-memory fake; `iroh.ts` builds it from the bindings that `library.ts`
  loads at run time, never bundled; `key.ts` keeps this World's key in the
  Vault as `share.direct_key`; `endpoint.ts` decides when the endpoint
  listens (an own share active, or five minutes after the last revoke) or is
  only bound for a dial, with its connection and handshake limits).
- `server/src/share/peer/` (share-world D14: the other person's World.
  `wire.ts` frames one call (a request and a reply, each a length and JSON) on
  a bidirectional stream; `handler.ts` admits by path, rate, the caller's
  verified endpoint id and grant before it looks at a body;
  `questions.ts` shows and closes only the shared container's questions;
  `sessions.ts` is what a revoke cuts; `admission-limits.ts` counts calls, those
  still being identified apart from those admitted; `reasons.ts` is the fixed list
  of codes the invited person's World turns into its own sentences; `client.ts` is
  the recipient's side).
  Its verbs are `server/src/verbs/peer.ts`, the only ones a remote actor has
  beside the delivery of an answer already recorded.
- `server/src/share/grants/`, `server/src/features/sharing/` (share-world D15:
  `world.command` on `shares` (`create`, `accept`) and `share` (`scopes`,
  `network` (D11: the container's outbound network, carried in the
  invitation, which the join checks; a change stops the container),
  `invite_again`, `allow`, `deny`, `revoke`, and the recipient's `login_key`
  and `leave` in `received.ts`); `invitation.ts` makes and reads the one-time
  `hw2.…` link, whose secret only `create` and `invite_again` answer with;
  `incoming.ts` records a join as pending until Allow or Deny,
  recorded in history before anything changes and published as `shares`;
  `watch.ts` is how a recipient learns of a change, each minute;
  `shared-hosts.ts` adds the recipient's host once the share has `join`, and
  removes it when they leave or remove the share;
  `drive-limits.ts` keeps driving within the grant;
  `invite-targets.ts` is where an invitation can go now (the connection, its
  runtime generation and the engine's id of the running container), published
  as `share_invite`; `create` names that target and `commands.ts` checks it
  again after the direct endpoint is up and right before saving;
  `letters.ts` reads the sharer's questions page by page under the sharer's
  terms (its revision of the share), and a list read earlier never replaces
  a newer one;
  the snapshot carries live shares and the 16 most recently revoked
  (`windowShares`, `shared/shareGrants.ts`) with the count of the rest, which
  `world.shares.revoked` reads a page at a time;
  the browser's side is **Shares with people** under Integrations → Containers
  (`web/src/world/sharing/SharesSection.tsx`, in the world-surfaces notes), and
  `herdr-world ls` prints each share, its status in the words of
  `shareStatus` in `shared/shareGrants.ts`, which Settings uses too).
- `server/src/share/login/` (share-world D14, task 3.1: the recipient's way
  into the container with the scope `join`. `stream.ts` carries one login's
  bytes on a QUIC stream, its flow control slowing the side that sends;
  `logins.ts` and `process.ts` are the sharer's side; `relay.ts`, `routes.ts`
  and `dial.ts` (the dial to the pinned endpoint id) the recipient's.
  `two-worlds.test.ts` runs both Worlds over the fake network;
  `bun run test --live server/src/share/login/two-worlds.live.test.ts` uses
  this computer's own `ssh` and `sshd -i` with throwaway keys).
- `server/src/containers/public-keys.ts`, `server/src/containers/share-keys.ts`
  (a login's two public keys: parsed, fingerprinted, the host key read and a
  login key put in or taken out through the engine; `setWorldLogin` puts the
  sharer's own World key into its container by engine id, in place of an
  earlier start's)
- `server/src/features/containers/share-host.ts`,
  `server/src/features/containers/share-host.test.ts` (`containers.start`
  adds the share's core profile through the profile service's own create,
  with the `container_id` of the container it was added for, which
  `server/src/herdr-core/host.ts`, `container-transport.ts`,
  `server/src/share/login/logins.ts` and containment use to reach that
  container only; `containers.destroy` removes it only for that container;
  `containers.stop` keeps it offline. `server/src/features/containers/service.ts`
  refuses an action without its engine and full container id and runs one
  share's lifecycle one step at a time)
- `server/src/containers/container-check.ts`,
  `server/src/features/containers/start-again.test.ts`
  (`world.containers.start_again`, browser with `user_action`: Start on a
  stopped container; its `container inspect` record must agree with the `run`
  command World would give now, option for option, Podman's log size read in
  bytes; no restart policy)
- `server/src/containers/image-recipe.ts`, `server/src/containers/image-build.ts`,
  `server/src/containers/image-build.test.ts`,
  `server/src/features/containers/build-image.ts`
  (`world.containers.build_image` and `build_cancel`, browser with
  `user_action`: the recipe in `containers/pair-box/` embedded as text and
  built on the chosen engine, one at a time, its end one `share.image_build`
  history entry; `world.containers.list` says whether each engine has the
  image and what a build downloads)
- `server/src/features/containers/copy-in.ts`,
  `server/src/features/containers/copy-in.test.ts` (share-world 2.4:
  `world.containers.copy_in`, browser with `user_action`; only a running
  container the engine lists with World's share label; one `share.copy_in`
  history entry per item)
- `server/src/share/copy-in.ts`, `server/src/share/copy-in.test.ts`,
  `server/src/share/copy-in.live.test.ts` (copy once: a repository branch as
  the latest commit only (same commit id, no parent, no older object) as a
  `git bundle` from a World temporary folder that is always removed,
  streamed in on `dd`'s stdin as `box` and made at `/workspace/<name>` with
  that commit listed as a shallow boundary; a
  file at `/workspace/shared/<name>`; an existing destination is refused;
  the live test runs against Docker with `HERDR_WORLD_LIVE_DOCKER=1`)
- `server/src/share/browser-replies.test.ts` (every container, copy-in, push
  and pull answer of the real service, refusals included, read by the
  browser's own parsers, over the fake `server/src/containers/testing/docker.ts`
  and a local-folder container; `browser-commands.test.ts` does the requests)
- `server/src/share/copy-in-items.ts` (the item schema the verb and the
  service share; plain names, branch names, full paths),
  `server/src/share/repository-source.ts` (work tree and branch checks, the
  scan of the branch's tracked files at the packed commit, which is all that
  is sent: 20,000 files and 64 MB at most, binaries skipped; `bundleTip`
  makes the tip-only bundle from a depth-1 fetch into a throwaway repository;
  the bundle, 512 MB at most), `server/src/share/file-source.ts` (a regular file, not a link, not
  in the home folder's hidden folders even through a folder link, 16 MB at
  most, read once and scanned as sent), `server/src/share/pair-box-copy.ts`
  (golden container argv; a repository is made in its own staging folder and
  renamed into place without replacing anything), `server/src/share/copy-step.ts`,
  `server/src/share/copy-process.ts` (fixed argv, timeout, output bound,
  stdin from a file or text, stdout into a new file), with their tests
- `server/src/features/containers/share-update.ts`,
  `server/src/features/containers/share-update.test.ts` (share-world 2.4a:
  `world.containers.push_preview`, `push`, `pull_preview` and `pull`,
  browser with `user_action`, the two applies also `confirmed`; only a
  running container the engine lists with World's share label; previews
  record nothing, each applied item is one `share.push` or `share.pull`
  history entry naming paths and commits or sizes, never a secret)
- `server/src/share/share-update.ts` (preview and apply, each in a World
  temporary folder that is always removed), `server/src/share/share-update-items.ts`
  (push and pull item schemas, the `expected` values an apply carries back),
  `server/src/share/repository-push.ts` (fast-forward only; only the new
  commits bundled from the container's commit; every blob they add scanned,
  20,000 files and 64 MB at most; refused when the container's branch moved:
  "pull first", or when a new commit merges in history older than the
  container's commit, which would send history it lacks; D3c: each new
  commit's own text and every path the new commits add are scanned too),
  `server/src/share/file-push.ts` (scanned before any diff is made; replace
  `/workspace/shared/<name>` only while its content hash matches the
  preview, compared and renamed in one step under World's lock),
  `server/src/share/repository-pull.ts` (bundle packed inside the container,
  streamed out bounded; the first pull being the commits after the one root
  the copy started from, which must be on the repository's own history;
  checked in a quarantine that every incoming commit follows it, then the
  objects fetched and `refs/heads/share/<share-id>/<branch>` set by a
  compare-and-swap from the previewed value while no worktree has it, no
  hook, no checkout), `server/src/share/file-pull.ts` (a new local file only,
  never through a link on either side, 16 MB at most),
  `server/src/share/pair-box-update.ts` (container argv; fixed `sh` scripts
  with positional arguments: the shared-file read and the compare-and-replace
  under `flock`, both inside the shared folder entered with `cd -P`; `fetch`
  then `merge --ff-only` only while the folder's HEAD is still the branch at
  the previewed commit, or a compare-and-swap `update-ref` only while no
  folder has it; `bundle create` and `cat` out), with
  `pair-box-update.live.test.ts` (the scripts in the real image, Docker,
  `HERDR_WORLD_LIVE_DOCKER=1`),
  `server/src/share/container-checkout.ts` (which folder of the container has
  a branch checked out, and how much is uncommitted there),
  `server/src/share/git-history.ts` (one set of history questions for both
  sides, and `GIT`, the one start of every git call: `--no-replace-objects`,
  so the scan reads what a bundle carries), `server/src/share/share-tip.test.ts` (real git in temporary
  folders against a local-folder container, `testing/directory-container.ts`:
  a deleted key's blob never enters; push, pull and task worktrees), `server/src/share/text-change.ts` (bounded line summary: work bounded before
  any split; a two-sided change past 20,000 lines a side is size-only), with
  `share-push.test.ts`, `share-pull.test.ts`, `pair-box-update.test.ts`,
  `text-change.test.ts`, the fake `server/src/share/testing/update-world.ts`,
  real-git helpers `server/src/share/testing/real-git.ts`
  and `server/src/share/share-update.live.test.ts` (Docker,
  `HERDR_WORLD_LIVE_DOCKER=1`)
- `server/src/share/secret-scan.ts`, `server/src/share/secret-scan.test.ts`
  (World's one secret recognizer: kinds only, never the value; the share
  run command's setting check and copy-in both use it; environment files and
  private SSH keys by name; a secret in a path's own name, shown by a
  stand-in; the archive and container formats refused, D3c),
  `server/src/share/file-source.ts` (a chosen file opened without following a
  link or waiting on a pipe, and checked by its real path to be the very
  file that is open)
- `server/src/connections/host-service.test.ts`
- `server/src/connections/host-discovery.test.ts`
- `server/src/service/host-connections.test.ts`
- `server/src/service/testing/services.ts` (real-socket test client delivers replies after the native read completes, keeping same-process host events and RPCs from reentering Bun's frame parser)
- `server/src/world/host-snapshots.test.ts`
- `server/src/connections/local-discovery.ts`
- `server/src/connections/first-run.test.ts`
- `shared/herdrIdentity.ts`
- `shared/herdrIdentity.test.ts`
- `server/src/connections/`
- `server/src/world/`
- `server/src/adapters/`
- `shared/`

**Pitfalls:**

- Connection identity and generation cannot fall back to another runtime.
- Closing an acknowledged Herdr event stream keeps the last rooms and agents
  visible, marked stale, with actions unavailable in every view and the CLI.
  Automatic retry restores actions only after a new ACK and admitted re-list;
  initial pre-ACK fallback reads remain available. No reconnect click is required.

## Usage reference

- **Per-host Herdr identity.** **Manage connections → Check version again**
  reads the selected card's running server version and protocol. Compatibility
  expires after one minute; failed or disconnected checks remain unknown.
  The installed binary is separate and unknown. Upgrade is explicitly unavailable
  until its target and safe handoff are verified; no remote update runs.
## Remote, Multi-Client, and Operations

- Manage shared local/SSH profiles with independent browser selection. A
  browser starts on the connection it last used while that connection still
  exists, otherwise on the service's default; phones still open on Town.
  Disconnect does not stop Herdr/workspaces. A Linux/macOS World service can reach Unix or Windows SSH hosts;
  a Windows World service supports local profiles. See [connection setup](../../../docs/DEPLOYMENT.md#local-and-ssh-connections).
- **CLI connection changes apply immediately.** `herdr-world connections add`,
  `remove` and `set-default` apply through the running service on loopback, in
  the same queue as **Manage connections**, retaining concurrent Settings edits.
  Auto-connect additions connect at once; removal retires only that host's
  runtime and open contexts. Other connections and browser sessions stay open.
  Choose another default before removing the current one; explicit service
  Herdr settings still pin the process default. `--restart` remains optional
  on loopback for the installed service; omit it for a development or preview
  World. `HERDR_WORLD_DATA_DIR` selects the data folder; its live instance lock
  records the actual service address, and the CLI uses that folder's own token.
  `HERDR_WORLD_URL` and `HERDR_WORLD_TOKEN` cannot redirect these edits, and a
  service owning another registry refuses them. A managed service bound to one
  non-loopback address still needs `--restart`: it stops the service, saves
  offline, then starts it again even if the edit is refused. Stop a foreground
  process there before editing.
  An unreachable live owner, refused edit or unreadable HTTP reply names the
  target service and gives recovery steps, without an offline retry. Check that
  World's data folder, address and live catalogue before retrying, or stop it
  before editing offline. Offline commands serialize the whole read/edit/save,
  so successful unrelated edits survive concurrent CLI commands. Service startup
  and first-run discovery share that ownership; a starting or busy owner can
  refuse an edit without writing. Ownership follows the registry even across
  data folders, survives process pauses and releases automatically on process exit.
  Keep the private `connections.json.ownership.sqlite` sidecar in place; never
  delete or replace it to bypass a busy owner. With no live owner, edits are saved
  for the next start; for older services without locks, the installed service's configured address
  is still checked. Validation errors exit 2; persistence and service failures exit 1.
- Remote file/image-paste/Git/hook operations run on the same host; session
  inspection has the metadata limits described above.
- **herdr-core connections.** Open **Hosts → Manage connections → Add
  herdr-core** for this computer, a Unix SSH host or a Windows SSH host.
  Set the session (`default` unless you changed `HC_SESSION`). Set a state
  directory only if core uses a custom `XDG_STATE_HOME`. World reads
  `core.lock` on every attempt and opens that existing socket or named pipe;
  it never starts core during connection or retry. Unix socket directories
  must be private (0700) with no other mode bits: a setgid folder (`drwx--S---`,
  as under Alpine's default home) is refused with "the remote core socket
  directory must be private (mode 0700)"; clear it with `chmod g-s`. Windows needs PowerShell and SSH key login; the
  pipe must be accessible only to your account, SYSTEM and Administrators.
  Start core without elevation so the SSH account can open it.
  The card shows the version and live terminals. **Hosts** filters core and
  Herdr TUI buildings together. A stale core keeps its last topology for
  reference and refuses actions until fresh observation succeeds.
- **Core-only setup.** Without the Herdr TUI installed, the first core
  connection becomes the default and Town shows only its building. With the
  TUI installed, its Local connection remains the default and core is added
  beside it. This saved default differs from the launcher preference: new
  agents prefer a connected core. **Add Local** and
  `herdr-world connections set-default <id>` remain available.
- **Install or start core.** **Manage connections** offers **Install
  herdr-core…** for this computer and saved Unix SSH hosts without a ready
  core. Town's **Set up herdr-core** and a stopped core connection offer the
  same flow. Review the version, location and login startup, then confirm
  **Install and start**, or **Start and connect** for an installed core.
  Existing runtimes are never replaced or updated. Progress stays available
  after closing the dialog; a failure gives a reason and **Try again**.
  Success means the connection is ready. Custom state directories need a
  manual start; Windows SSH installs are manual. See
  [runtime setup](../../../docs/DEPLOYMENT.md#herdr-installation-and-upgrades).
  If the card says **stops at logout**, run its displayed
  `sudo loginctl enable-linger -- <user>` command on that host.
- **Core rooms and launches.** Core agents appear in Town, Board, Desk and
  Needs you. App-placed agents share rooms from their app space/tab labels;
  subagents join their parent's room; others use the core's main room.
  An app space with no name is named once, for display only, from its oldest
  terminal's folder, else its tab, else its agent, and keeps that name while
  the space lasts; plates and Board cards show such a name in lighter letters
  with a tooltip saying where it came from, and a repeated name gets a number
  (`api`, `api 2`) that stays when other rooms leave. World never renames the
  space; with nothing to name it from, it reads `Herdr space`.
  **New agent** defaults to core when ready. Choose a TUI room to use that
  runtime. Profiles resolve an installed executable on the selected host;
  installation and harness sign-in remain yours. Claude and Codex receive
  their first task as a launch argument. Other harnesses receive it only
  after core reports the original foreground program idle. An unreported
  trust prompt receives nothing: World says the agent started without its
  brief; review Terminal and send it through Chat. A lost launch reply may
  mean it started; a lost brief reply means the brief is uncertain. Neither
  automatically repeats. Core currently has no harness login tab.
  **Terminal** starts an unplaced plain shell. World-started agents appear
  in Herdr apps and are kept by core; closing their app pane ends them.
  **Add room**, **Rename** and **Close** manage World's rooms; app-created
  rooms stay the app's to rename or close.
- **Stop core agents.** The bin and **Close room** list the programs and
  descendants that will end. An observed replacement or new child invalidates
  confirmation and shows a fresh list. A child created during the native
  kill can still end; the result names it. See the
  [runtime limits](../herdr-core-runtime/notes.md#runtime-limits).
- **Core Chat and asks.** Open an agent for the shared **Chat**, **Terminal**,
  **Files** and **Changes** window. The Agents open setting applies to both
  runtimes. **Open chat** selects Chat; an ordinary open shows Terminal until
  a conversation can be read, unless you choose a tab yourself.
  Chat uses the same transcript readers as the TUI. Claude's live process
  record, launch/resume arguments or an explicit session link identify the
  conversation. Directory discovery is marked as a possible guess. When none
  is readable, Chat shows **Conversation unavailable** with **Refresh** and
  **Open Terminal**; a Codex agent also offers **Link Codex session**, which
  never changes where input goes. **Refresh conversation**
  reads the latest 200 entries, with disclosed shortening above 16,000
  characters per entry or 256,000 total. A changed host, program, foreground
  or title discards the read. See the [harness inventory](../../../docs/core-harnesses.md).
  Messages, answers, **Stop** (Esc) and keys use core's native input, including
  harnesses without transcript readers. Missing recipient evidence refuses
  input and asks you to reopen Chat. An unanswered possible send stays
  **Uncertain**, never automatically repeated.
  `herdr-world ask` inside a verified local Linux core terminal can receive
  its saved answer after three seconds without a CLI acknowledgement.
  Replaced programs, reconnects and World restarts retire that binding;
  `ask get` still retrieves the stored answer. Remote or ambiguous callers
  remain unverified and use retrieval only.
- **Shared seen and pins.** A foreground, focused peek or agent window held
  for about half a second marks a core turn seen in Herdr apps too. Lists,
  minimized windows and background pages do not. If an app marks it unread
  during that look, World waits for another turn or a new look. Label sharing
  is best effort; core has no atomic compare-and-set.
  Core's pin is shared with Herdr apps. Pinning a desk pins its agents (or
  terminals if none are agents); unpinning clears every terminal in the tab.
  Pinned desks and cards go first; offline hosts show their last pins and
  refuse changes. TUI tab pins, room pins and **Mark reviewed** stay World-only.
  Each tab and room has one pin, published by World: Town's desk, Board's card,
  Spaces' tab bar, room list and phone sheet, close guards, the Bin and
  `herdr-world ls --json` all read it, and every view pins through
  `world.command`. Pins this browser kept before (`tabPins.v1`,
  `workspacePins.v1`) are pinned through World once and then removed.
- **Core files, changes and worktrees.** Files and Changes follow the
  program's current folder and Git worktree, using World's tools on that
  connection's Unix host. A replaced program asks you to refresh. A core
  room's **Worktrees…** offers **Create**, **Open** and **Remove this
  worktree…**. Creation uses origin's freshly fetched default branch (or the
  checked-out commit without origin), the repository's worktree location and
  its configured command. Paseo hooks work as for TUI worktrees. Removal
  confirms the programs that end, runs teardown, ends them, then removes the
  checkout. A failed hook ends/removes nothing; a failed Git removal keeps
  the room for retry. Opening the repository's main checkout as a room never
  makes it removable. Ranger reads core rooms and can create worktrees and
  send previewed prompts; its screen/history limits are
  [above](../herdr-core-runtime/notes.md#runtime-limits). Scheduled tasks refuse a wiped or replaced core.
- **Core terminal.** Its Terminal tab holds a readable size while no Herdr
  app pane holds it; a passive watch never sends resize. When an app holds
  the size, World scales the drawing to at least 85% and scrolls the rest.
  The line under the name says whose size it is. Typing takes the size by
  core's rule; typing or clicking the app pane takes it back. Keys queued
  while opening arrive once, in order. Failed input drops later queued keys;
  nothing is replayed. Terminal replies go only after you type there.
  Switching Inspector tabs keeps its viewer; closing, minimizing or hiding
  the page releases it. A disconnect or replacement ends input with a
  reason. When core returns, an open view watches again. The limits are
  four watches per page and 32 per service; a slow browser holds output
  until it catches up. A core missing resize notifications is refused.
  On phones, the composer, key rows and uploads work as on TUI terminals.
  Uploads go to the core host; Windows SSH uses a private temporary folder.
  Drafts survive reopening until the connection generation changes.
- **Room shell.** **Shell** in a core agent's peek opens one shared float
  shell per room in the agent's current folder. **×**, a click outside or
  `Ctrl+Alt+F` hides it and leaves it running; **End shell** or `exit` ends
  it. End confirms any descendants first. A changed connection closes the
  view with **Open again**. World never joins a foreign terminal that has
  taken the shell's name. TUI agents use the Herdr Float plugin instead.
- **Core task summaries and stamps.** `task-summary` writes an expiring label
  on its own core terminal; `stamp CHILD PARENT` records display parentage,
  never a native parent or kill cascade. Both verify the caller's process.
- **Testing core without a runtime.** Open `?coreFixture`, then **Hosts →
  Manage connections → Fixture core (testing) → Start fixture core**. It
  creates synthetic agents and a disposable repository, with no real harness
  or core programs. Open **reviewer → Chat**, **Terminal** or **Files**;
  the **web** room offers **Worktrees…**. The fixture's controls resize an
  app pane, mark scout unread, pin scout, simulate logout loss, replace an
  agent or lose the next input reply. **Kill fixture core** shows stale
  refusal; **Remove fixture** cleans up its connection and repository.
  `?coreFixture=alphabet` uses native IDs including `t19` and `t1b`.
  For install steps use `?coreInstall=fake` or `?coreInstall=error`: the URL
  switch disappears, every step says it is simulated, and no host is changed.
  Reload to end install test mode.

- Enable local browser alerts and background Web Push in **Settings → Notifications &
  sounds → Task notifications**, which says how alerts arrive (background
  push or this page only) or why they cannot (browser permission blocked). See [push setup and troubleshooting](../../../docs/DEPLOYMENT.md#web-push-notifications).
  Notification sync waits while a tab is hidden. If the browser temporarily
  rejects sync because the document is inactive, World retries quietly when
  the tab becomes visible or resumes; other sync failures still show an error.
  Testing only: open `?notificationSync=invalid-state` (removed immediately),
  switch to another tab, then return to World. The first sync simulates an
  inactive document; returning retries without a red sync-error notice.
  **Open agent** follows **Agents open** (Chat by default when supported,
  otherwise Terminal), after checking the notification's owning runtime and
  agent session. In Spaces it enters that owning host; a refused notification
  leaves the current Inspector open.
- **Chimes.** While a World page is open, World plays its own chime for a
  change that needs you: a sound for who (the Town master, the crew, or the
  agent's profile) and a pattern for why (needs you: two rising notes;
  for you: a soft double knock; finished: one falling note). A toast always
  says who and why, or "sender unknown" when Herdr didn't say. Changes within
  3 seconds share one chime and one "N changes" toast. **Settings → Notifications & sounds** sets
  this device's chimes and volume (per device), the Town master's and crew's
  sounds and which patterns play (all your browsers), and who the Town master
  is: only you assign it, and its needs-you chime still plays while you focus
  on other agents. A profile's **Look & sound** gives its agents their own
  chime. An agent sends you a "for you" with `herdr notification show <title>`
  and no `--sound`. While World chimes, its notifications are silent; Herdr's
  own client may still play its sound (`[ui.sound] enabled = false` turns it
  off).
  An agent's interest (World's published `interest`) gates its toast and
  system notification as it gates its chime: a muted agent raises none, and
  while a focused agent is reachable only focused agents and the Town master's
  needs-you do.
  Muting this device also silences push while World is open, including just
  after enabling notifications. Changes to device settings apply across open
  tabs, and queued burst sounds obey your current sound settings.
  Missing sender metadata stays unknown and uses the crew sound.
- Multiple browsers receive pushed events. Pause/resume yours, see client counts,
  or pause others. Herdr semantic task alerts use the relevant pane when Herdr
  supplies one; pane-less alerts open World without guessing a target. Older
  Herdr runtimes use agent-status completion alerts.
- Choose light/dark/system appearance, persistent accents, and terminal themes
  per appearance mode in **Settings → Appearance → Terminal colours and font**. Built-ins
  include Solarized, Dracula, One Dark, Nord, Tokyo Night, Catppuccin, and GitHub;
  custom themes set base/ANSI colors. Themes apply live to all terminals and save
  per browser. **Settings → Appearance → Black background** uses
  pure black instead of blue-grey for the interface and terminals in the dark
  theme, from the first paint. **Text size** scales the UI from 80% to 150%,
  including mobile.
- Manage a user service from the CLI; check releases and run checksum-verified
  one-click standalone updates under a supported supervisor. Probe `/health` or
  `/healthz`. See [services](../../../docs/DEPLOYMENT.md#user-service).
- Keep Herdr on the version this World release verified: installer replacements and updates
  bring Herdr, the Codex/Claude/Pi harness integrations and the Herdr World plugin up to
  date, and **Settings → Herdr and connection details → Upgrade Herdr** (or **Update
  Herdr integrations**)
  appears when something is behind. A running server keeps its panes through a
  live handoff when World can prove nothing supervises it (Linux); otherwise World says a restart is
  needed. See
  [Herdr installation and upgrades](../../../docs/DEPLOYMENT.md#herdr-installation-and-upgrades).

**All listeners require login**, including loopback. World generates a persistent
token unless an 8–1024-character password is configured; 15+ characters are
recommended beyond a trusted private network. Failed logins receive a bounded cooldown. Configure [native HTTPS](../../../docs/DEPLOYMENT.md#native-https)
or an authenticated HTTPS proxy for encrypted access. World supplies no multi-user authorization or sandboxing; read [SECURITY.md](../../../SECURITY.md).

## SSH responsiveness

SSH runtimes share a private command connection while terminal transport stays
independent. Background reads leave command slots available for interactive work;
Git status refreshes in the background, and large untracked-file lists avoid a
command per file. Stalled sessions end through keepalives. See
[SSH setup and operator controls](../../../docs/DEPLOYMENT.md#ssh-command-sharing-and-port-forwards).
