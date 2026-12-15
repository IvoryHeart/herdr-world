## Why

World is built for one trusted person. Everything it shows (the archipelago, every island, house and agent) belongs to that person's machines and accounts. Two developers working on the same project cannot see each other's work, ask each other's agents for help, or hand a task over without copying files, tokens or terminal access around by hand.

Sharing World as it is would be unsafe. An island is a machine plus your account on it: the runtime socket gives a whole session (every room, terminal and shell, the home folder, SSH keys and harness logins), and World's own code would be the only thing standing between a teammate and the rest. The boundary has to be a separate process, socket and container, never a filter in World.

## What Changes

- **One World per person, as today.** Nothing in a person's own World is handed to anyone.
- **A share creates a shared container.** Dev A picks what to share from their World (a project, some tasks, some memory entries, chosen files). World starts a hardened container with its own herdr-core session and copies only those items in: a git clone of the chosen repository and branch, a tasks file, the chosen memory and skill entries.
- **The container is a shared island in both Worlds.** Both Worlds add the container as a host, so it appears as an island in Dev A's World and in Dev B's World, reached by a ferry rather than a bridge. Both derive the same island from the container's runtime and its tasks file; neither World holds a copy the other must trust.
- **Credentials never enter the container.** Each run in the container uses the account of the person whose World started it, and that World makes its model calls (headless runs first: `claude -p` and the other harnesses' headless modes). Tokens stay in each person's Vault.
- **Tasks have one owner.** Only the owner's World starts runs on a task, on the owner's token. A handover moves ownership when the recipient accepts; help on someone else's task runs on the helper's token and is recorded as help.
- **Letters between Worlds.** Agents on the shared island ask and guide each other through the Post office, extending today's peer asks beyond loopback; only the question and the answer cross, labelled untrusted.
- **Watching and driving, under grants.** A share grant names the person, the items and the scopes (`ask`, `join`, `drive:prompt`, `drive:approve`); only `join` opens the container, and driving needs it too. Driving also needs the driver lock and is allowed only on the container's own terminals.
- **View-only summaries of your own islands.** Optionally, a World publishes a read-only summary of chosen rooms (houses, agent states, pull requests) to a teammate: no socket, no terminals, no files.
- **Reachable over the internet through a direct connection.** The container opens no port: the other person reaches it through the sharer's World over a direct, end-to-end encrypted QUIC connection (iroh), found by the sharer's endpoint id alone (design D14). The sharer sends one invitation link; the teammate opens it, and the sharer clicks Allow. Identity is the endpoint id the connection's handshake verified, plus World's own grant. Neither person needs Tailscale or any other account.
- **Revoke ends it.** One action ends a grant; the recipient's island greys, and the container is archived or destroyed as the owner chose. Copied data already pulled by the recipient cannot be recalled, and the share dialog says so.

## Capabilities

### New Capabilities

- `world-sharing`: share grants and scopes, the shared container's lifecycle, what may be copied in and the checks on it, task ownership and handover, letters across Worlds, the driver lock, view-only summaries, revoke, and the shared island's facts.

### Modified Capabilities

- `runtime-federation`: a host that is a shared container, reached by two Worlds; its profile carries the share it belongs to; a fingerprint both Worlds agree on.
- `herdr-core-runtime`: two Worlds observing one core session; per-run environment for headless runs; the socket-privacy rule for a shared container.
- `bridge-access`: a cross-World peer endpoint beyond loopback, admitted by the caller's verified endpoint id and a grant; actors for a remote World and a remote person.
- `ask-answer-delivery`: letters from another person's World, labelled untrusted, never typed into a shell.
- `world-harness-integration`: per-run credentials for headless runs on every supported harness, marked supported, planned or not supported with the reason.
- `world-model` sources: the shared container's runtime and tasks file as sources of record.
- `world-storage`: grants, shares and per-person harness tokens in World's stores and the Vault.
- `world-surfaces` (and the `world-view` change): the shared island, ferry, owner tags, task owner and driver flag in Town and the World view.

## Impact

- Hosts and connections: `shared/hosts.ts`, `server/src/connections/profiles.ts` and `hosts.ts` (closed validators, profile file version), `connectionRecoveryFingerprint`.
- Host grouping and islands: `shared/hostGrouping.ts` (`GroupingProfile`, `HostGroup`, `publishedHostGrouping`, `parseHostGrouping`); the World view's `web/src/world/spatial/islands.ts` once `world-view` merges.
- herdr-core: `server/src/herdr-core/endpoint.ts` (owner and 0700 checks), `transport.ts` (SSH forward), `run-params.ts` (`env`), `operations.ts` (`terminal.run`), `harness.ts` (`HEADLESS`).
- Peer asks: `server/src/world/ask-peers.ts`, `server/src/shipyard/instances.ts` (loopback-only today).
- Verbs and commands: `server/src/verbs/` (actors, policies, registry), `server/src/rpc/`, `server/src/world/commands.ts`.
- Vault: `server/src/integrations/vault.ts` (closed secret names; `share.direct_key` holds the World's endpoint key).
- Ledger and storage: `server/src/world/world-ledger.ts` (`CliActor` names a pane, not a person), `server/src/storage/catalog.ts`.
- New: a container runner (engine adapter, hardening profile without a network), a copy-in scanner for secrets, and the direct-connection route over iroh (`server/src/share/net/`), whose native library World loads at run time and never bundles.
- Depends on `world-view` (the 3D World view, not yet on `main`) for the island art; Town shows the shared host as a building until then. Builds on `towns-per-host` for per-host sections.
- Security-sensitive throughout: listener binding, authentication, terminal operations and credentials.
