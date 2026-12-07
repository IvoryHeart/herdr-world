Planning map. Nothing here is authorized for implementation until the open decisions in design.md are settled and the spec deltas are written. Each section can ship on its own PR.

## 0. Decide and specify

- [ ] 0.1 Owner settles the open decisions in design.md still open in design.md (hardening settings, identity, egress, Durable Objects).
- [x] 0.2 Spec deltas (first draft): new `world-sharing`; modified `runtime-federation`, `herdr-core-runtime`, `bridge-access`, `ask-answer-delivery`, `world-harness-integration`, `world-model` sources, `world-storage`, `world-surfaces`.
- [ ] 0.3 Quint model for task ownership, handover and the driver lock (`quint/`), with its verification cases.
- [ ] 0.4 Storage approval: grants and shares table(s), per-harness Vault names, the tasks file format; listed in `server/src/storage/catalog.ts`.

## 1. Solo container sessions (P0)

- [x] 1.0 `ContainerEngine` interface with Docker and Podman adapters (D13); detection, version, rootless (done: `server/src/containers/engines.ts`, listed under Integrations → Containers); engine chosen in Settings (done: `ui.containerEngine` through `world.command`, `shared/containerEngine.ts`, listed in the catalog).
- [ ] 1.1 Container runner behind the `ContainerPlacement` interface (D11), `local` placement first (done: hardened run command `server/src/containers/run-spec.ts`, `local` placement `server/src/containers/placement.ts`, verbs `world.containers.list|start|stop|destroy` with the person's acknowledgement (`user_action`; destroy also `confirmed`), engine from World's setting, login keys, no network port (D11), image recipe `containers/pair-box/`; built and run against Docker: start, list, refusal of a stranger, duplicate start, stop, destroy keeping the volume, SSH login and core socket forward through `exec`; each share on its own World-made network with open outbound, the owner's choice on 2026-12-08 until the egress allow-list lands, nothing published inbound; still to do: the egress allow-list and archive): hardening profile (rootless, no privileged mode, capabilities dropped, read-only root, egress allow-list), start, stop, archive, destroy.
- [x] 1.1a `SharedRunHarness` interface (D12) with the Claude adapter; every other registry harness listed as planned with its reason.
- [ ] 1.1b Share dialog (done: Settings → Integrations → Containers lists shared containers with Stop and Remove (asks first, volume kept) and Share… to start one: name, engine from the setting (unset says to choose in Settings), shared account with the trusted-teammates warning, per person shown disabled, keys, limits, protections, harness support; `web/src/world/sharing/`, rules shared in `shared/containerShare.ts`; no browser storage. The verbs are `world.containers.*`, so the browser reaches World itself, never a connection).
- [x] 1.2 Start herdr-core inside the container and add it as a host profile; it appears as an island through `shared/hostGrouping.ts` with no layout change (done: core profile type `container` storing only engine and share id (`server/src/connections/profiles.ts`, host type in `shared/hosts.ts`); transport `server/src/herdr-core/container-transport.ts` over the shared SSH flow `ssh-forward.ts`, login through `<engine> exec -i … sshd -i`, host key read through the engine and pinned in the connection's own known-hosts file; `world.containers.start` adds the profile through the profile service's create, `world.containers.destroy` removes it (`server/src/features/containers/share-host.ts`); cross-view test shows it as its own island; proved against Docker: start, host-key pin, lock read, forward, core `hello` and `server.status`, stop, destroy; still to do: the Settings core list in `web/` does not list the `container` type yet; the image's sshd allows the core socket forward (`AllowTcpForwarding local`, no `PermitOpen`, since OpenSSH applies both to Unix-socket forwards; checked with core `hello` through the forward on 2026-12-08)).
- [x] 1.2a Close the container host's gaps (done: Settings' core list shows a `container` row with label, engine, share id and state, read-only for SSH fields, and points to Integrations, Containers for stop and remove (`web/src/coreConnections.ts`, `CoreConnections.tsx`); code that built its own `ssh` from a core host's `destination` now refuses with "Not available in a shared container yet" and never runs on this computer: host-runtime's bound process runners (workspace Git and files fallback, worktree hooks), terminal uploads and the web IDE; usage scope is `container:<engine>:<share>`; files, memory, usage reads and agent transcripts already go through the core's own host methods, and source links and Shipyard folders return no host for a container (`server/src/herdr-core/container-refusal.ts`); `connections.create`, `update` and `test` refuse a `container` profile, so only `world.containers.start` adds one (`refuseHandMadeContainerProfile`, `server/src/rpc/connections.ts`); still to do: run source links, Shipyard folders and uploads through the container host's own `run`).
- [x] 1.3 Per-run environment on `terminal.run` (`server/src/herdr-core/run-params.ts` `env`, `operations.ts`); never logged, never stored by World.
- [x] 1.4 Per-harness tokens in the Vault (`server/src/integrations/vault.ts`), status only to views. Done: `harness.<id>.token` and its kind, `PUT /api/world/integrations/harness-token/<harness>`, server-side `harnessToken`. The Vault tab sets and clears it (`web/src/components/HarnessTokenField.tsx`).
- [x] 1.3a A run in a shared container uses only the token of the World that starts it (D5): `world.core.launch` on a `container` host adds that World's Vault token as the run's secret environment through the harness adapter (`server/src/share/run-env.ts`, `server/src/rpc/core.ts`); without a token nothing starts and the person is told to set it in Integrations → Vault; a harness without an adapter is refused with its reason; any other host never receives a token.
- [ ] 1.5 Headless launch for every harness in `server/src/herdr-core/harness.ts` `HEADLESS`, each marked supported, planned or not supported with the reason.

## 2. Share and shared island (P0.5)

- [ ] 2.1 Share profile fields: host profile carries its share id and role (owner, recipient); validators in `server/src/connections/profiles.ts` and `hosts.ts`; profile file version bump with migration.
- [ ] 2.2 A share identity both Worlds use to match the runtime, in place of `connectionRecoveryFingerprint`'s SSH destination.
- [x] 2.3 Publish the share on the host group (`GroupingProfile`, `HostGroup`, `publishedHostGrouping`, `parseHostGrouping`) and add it to `server/src/world/world-cross-view.test.ts` (done: `shared/hostShare.ts` `HostShare` `{ shareId, role, access, engine }`, derived in `shared/hostGrouping.ts` from a `container` profile as `owner` (a recipient's host arrives with task 3), published on `hosts` and `groups`, parsed by `parseHostShare` (a malformed share is dropped, the host kept); the cross-view test shows Hosts list, navigator, Desk, Board, Town and `ls --json` agree; still to do: the Settings core list does not show it).
- [ ] 2.4 Copy-in: git clone of a chosen repository and branch, chosen Board cards to the tasks file, chosen memory and skill entries, chosen files; secret scan before each item; recipient accepts copied skills and memory. (done: repositories and files through `world.containers.copy_in` (browser, the person's acknowledgement `user_action`), into a running container the engine lists with World's share label only; a repository's branch is packed with `git bundle` on this computer in a World temporary folder that is always removed, streamed in on `dd`'s standard input as `box` and cloned at `/workspace/<name>` with no remote left, so no network or credential is needed; a file (regular, not a link, not in the home folder's hidden folders, up to 16 MB, plain name) is read once into that folder and placed at `/workspace/shared/<name>`; a destination that exists is refused (copy once; updating is 2.4a); every item is scanned before it enters by World's one secret recognizer (`server/src/share/secret-scan.ts`, also used by the run command), and a finding refuses that item only, naming the path and the kind of secret, never the secret; a repository's scan reads the branch's tracked files at the packed commit (up to 20,000 files and 64 MB, binary files skipped), not its history; each item's outcome is a `share.copy_in` entry in World's history; `server/src/share/copy-in.ts`, `server/src/features/containers/copy-in.ts`; checked against Docker with the pair-box image on 2026-12-08 (`server/src/share/copy-in.live.test.ts`); still to do: scanning history, folders, Board cards to the tasks file, memory and skill entries with the recipient's acceptance, and the share dialog's copy-in step).
- [ ] 2.4a Push update by hand, from either side: push a newer shared item into pair-box or pull one into your own World; show the change first; record it in both Worlds' history.
- [ ] 2.5 Tasks file as a source of record: read by both Worlds, listed in `openspec/specs/world-model/sources.md`; worktree and branch per task (D4).
- [ ] 2.6 Task owner, handover (accept), help; only the owner's World starts runs; ledger entries name person and World (`server/src/world/world-ledger.ts`).
- [ ] 2.7 Access mode `shared-account` (D8): one container account for both Worlds; the share dialog states the token visibility.
- [ ] 2.8 Access mode `per-person` (D8): broker holding the core socket, a Linux user per person, credential proxy so tokens never enter the container.
- [x] 2.9 Access mode chosen per share, published with it and shown on the shared island (done: the mode a container starts with is kept as `share_access` in its `connections.json` profile (optional; absent means `shared-account`, the only mode that could start) beside the `herdr-world.access` label; `ShareMark` shows "Shared · shared account" in the Hosts list, navigator, Desk, Board and Town label, with "trusted teammates only" in the tooltip; `herdr-world ls` prints it; per-person is published as itself once 2.8 can start it).

## 3. Reach over Tailscale (P1)

- [ ] 3.1 Container as a tailnet node with a tag; node sharing to the recipient.
- [ ] 3.2 Tailscale identity adapter (`WhoIs`) as a listed integration; World's grant decides scopes.
- [ ] 3.3 View-only summaries of chosen rooms of a person's own islands, read-only, no socket.

## 4. Letters across Worlds (P2)

- [ ] 4.1 Non-loopback peer route in `server/src/world/ask-peers.ts`, admitted by identity and grant; the same `list`, `answer`, `dismiss` surface.
- [ ] 4.2 New remote actors in `server/src/verbs/types.ts`, denied by default; policies per verb.
- [ ] 4.3 Letters labelled untrusted in the Post office; never delivered into a shell (`ask-answer-delivery`).

## 5. Driving (P3)

- [ ] 5.1 Driver lock owned by pair-box; `drive:prompt` and `drive:approve` scopes; stamped inputs.
- [ ] 5.2 Driving allowed into plain shells and into an agent whose owner is present and agrees (D9).

## 6. World view and Town (after `world-view` merges)

- [ ] 6.1 Shared island reached by a ferry instead of a bridge; owner tags on characters; task owner at the desk; driver flag; one water tower per person.
- [ ] 6.2 Town: the shared host as its own building with the same marks.
- [ ] 6.3 States: fog while starting, offline, revoked (grey), per the plan's state table.

## 7. Hardening before wider use (P4)

- [ ] 7.2 Interactive logins in per-person homes, or kept out, per the decision. (done for the shared account: each supported harness adapter names its saved-login files (`savedLoginFiles`, Claude `.claude/.credentials.json`); every share container covers them with an empty read-only file (`maskFiles` in `server/src/containers/run-spec.ts`), and the image pre-creates `~/.claude` owned by `box` so the rest stays writable; checked against Docker on 2026-12-08: writes are not kept and Claude runs. This stops an accidental `/login` from being reused; a teammate who deliberately renames the folder is outside what the shared account protects against (D8: trusted teammates only), and per-person homes remain.)
- [ ] 7.3 Revoke: generation change, other World refused, archive or destroy; dialog states pulled data cannot be recalled.
