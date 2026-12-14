## Context

People in examples are synthetic: **Dev A** shares, **Dev B** receives. The shared container is **pair-box**; Dev A's own hosts are **studio** (this computer) and **atlas** (Linux over SSH).

What the code does today (`main` at fd77a3c3f), and what each fact means for sharing:

| Area | Today | Constraint for sharing |
| --- | --- | --- |
| Peer asks (`server/src/world/ask-peers.ts`, `server/src/shipyard/instances.ts`) | Worlds find each other through a local registry folder and one random peer token per run. Only questions for runtimes both Worlds observe cross (`list`, `answer`, `dismiss`); no connection IDs, panes or attachments. | Loopback is enforced three times (reader, caller, handler), so a World on another machine cannot take part. Runtimes are matched by `connectionRecoveryFingerprint`, which includes the SSH destination, so two Worlds reaching pair-box under different names would not match. |
| Core socket (`server/src/herdr-core/endpoint.ts`, `transport.ts`) | World refuses a `core.lock` owned by another uid and a socket folder that is not 0700 and owned by the connecting account; remotely it runs the same check and opens `ssh -N -L` to the socket. | Two Worlds can open pair-box's core only by logging in as the same container account. Per-person Linux accounts need a broker or a runtime change. |
| Hosts (`shared/hosts.ts`, `server/src/connections/profiles.ts`, `hosts.ts`) | Profiles in `connections.json`; validators are closed (`assertExactKeys`, "unknown host field"); file version 3. | Marking a host as a share needs new fields in both validators and the types, and a version bump. |
| Host grouping (`shared/hostGrouping.ts`) | A group is `local`, `ssh:<destination>` or `connection:<id>`; its label is its first runtime's; published as `world.snapshot.host_grouping` and parsed by `parseHostGrouping`, which drops unknown fields. | A shared island needs its share published through `GroupingProfile`, `HostGroup`, `publishedHostGrouping` and `parseHostGrouping`. The 3D `islands.ts` reads `HostGrouping.groups` (on `feature/world-3d`). |
| Verbs (`server/src/verbs/`) | Actors `browser`, `cli_verified`, `cli_unverified`, `assistant`, `reconciler`, `automation`; every actor denied unless allowed; `admitVerb` checks policy, schema, capabilities and preconditions. | No actor stands for another person's World or another person. Remote actors must be new and denied by default. |
| Commands (`server/src/world/commands.ts`) | `world.command` takes a closed union of entity kinds and fields. | Share, grant, handover and driver commands are new kinds and fields. |
| Headless runs (`server/src/herdr-core/harness.ts`, `run-params.ts`, `operations.ts`) | `HEADLESS` lists headless flags for claude, gemini, qwen, copilot, cursor, pi, codex, droid, amp, opencode and crush. `CoreRunRequest` already accepts `env` (keys checked, `HC_` refused); launches pass none today. | A per-run token can be passed without writing a file. The value is kept in core's run record, so anyone who can query pair-box's core can see it: same-account access means a teammate could read it. |
| Vault (`server/src/integrations/vault.ts`) | One 0600 file, 8 KB, closed `VAULT_SECRETS` (`jira.token` only); values never leave the service. | Harness tokens need new names, per harness. |
| Ledger (`server/src/world/world-ledger.ts`) | Asks and results with `actor: CliActor` (a pane, connection or session). | History of shares and handovers needs a person and a World as actor. |
| Harness logins (`server/src/agent/harness-readiness.ts`, `launcher.login`) | Credentials live in the harness's home folder on the host; World never reads them. | Interactive logins inside pair-box would leave credentials in the container's home folders. |

## Goals / Non-Goals

**Goals**
- Two people see the same shared island and the same facts on it, each in their own World.
- Nothing from a person's own islands, stores, Vault or home folder reaches the other person.
- Every run is charged to the account of the person whose World started it; only the task's owner (or a helper who chose to help) starts runs on it.
- Every share, grant, handover, drive and revoke is visible and recorded in both Worlds.
- Works on a LAN and over the internet through Tailscale, with nothing exposed publicly.
- Every supported harness is marked supported, planned or not supported, with the reason.

**Non-Goals**
- Sharing a person's own island, runtime or machine.
- A hosted World, a team server that owns World facts, or syncing whole `world.sqlite` stores.
- Using another person's harness account (no copied tokens, no driving someone else's agent on their account without them).
- Automatic sync of tasks, memory or files after the copy-in (updates are pushed by hand, D3 and decision 2).
- Groups of more than two people in the first version.

## Decisions (proposed)

### D1. The shared container is a host with its own herdr-core session
pair-box runs one herdr-core session. Both Worlds add it as a host (the recipient through the sharer's World, D14), so it is an island by the existing host grouping, with no new 3D layout code. Its rooms, tabs and names live in that session's `herdr-app` document.

### D2. Shared facts belong to the container
Facts both Worlds must agree on (rooms, tasks and their owners, the driver lock, the share's history) are owned by pair-box: its runtime and a tasks file in the container. Each World derives the island from them and publishes it in its own `world.snapshot`. Per-person presentation (colour, pins, order) stays in each World.

### D3. Copy-in, never expose
A share copies the chosen items into pair-box once: a git clone of a chosen repository and branch (committed work by default), chosen Board cards into the tasks file, chosen memory and skill entries, chosen files. Every item passes a secret scan before it enters. Copied skills and memory are shown to Dev B to accept before Dev B's agents use them. A repository copy-in sends the branch's current commit only (decision 5, below), so the scan of that commit's tracked files covers everything that enters.

### D3a. Push and pull updates by hand (task 2.4a, decided by the implementer under the owner's delegation, 2026-12-08)

- **One item per call, preview then apply.** `world.containers.push_preview` and `pull_preview` change nothing and return the change with the values they read (`expected`: old and new commit for a branch, content hashes for a file). `push` and `pull` take those values back and refuse when anything moved, like a World command's shown-value check. The apply runs every check again (it does not trust the values beyond comparing them), so a forged `expected` cannot skip the scan.
- **Push is fast-forward only, never forced.** The container's branch must be an ancestor of this computer's. Only the commits after the container's travel (`git bundle create <file> <old>..refs/heads/<branch>`), and only when each of them descends from the container's commit (D3b). The scan reads every blob those commits add (`git rev-list --objects <old>..<new>`), which is stricter than copy-in's tip-only scan and is exactly what the bundle carries; same bounds (20,000 files, 64 MB). In the container the objects are fetched with hooks off, then a checked-out branch moves with `merge --ff-only` (which also refuses a branch that moved and uncommitted changes in those files) and a branch not checked out moves with `update-ref <ref> <new> <old>` (compare-and-swap). Refusals say "pull first".
- **A pushed file replaces the shared file only while it still matches.** Its content hash is compared with the preview and checked again right before the staged copy is renamed over it (`mv -T`, which replaces a link rather than following it). Plain `exec` offers no atomic compare-and-rename; the remaining window is one engine call inside a container only the share's trusted account writes.
- **Pull lands in a new ref only.** A branch is fetched only into `refs/heads/share/<share-id>/<branch>` with `core.hooksPath=/dev/null`, `core.fsmonitor=false`, `gc.auto=0`, `fetch.fsckObjects=true`, `--no-write-fetch-head` and no refspec `+`, so git itself refuses a non-fast-forward; World never checks out, merges, resets or touches the index, and refuses when that ref is checked out or holds commits the container lacks. A first pull's preview lists the paths changed after the copied commit (D3b), which the repository must hold. Pulls are not scanned: they arrive in the person's own World.
- **A pulled file is a new file only.** It is read in the container with `dd iflag=nofollow` after `stat` shows a regular file within 16 MB, and written locally with create-exclusive (`wx`) into a real folder (not a link) outside the home folder's hidden folders; an existing name, or a link at it, is refused.
- **Bundles leave the container as files, not memory.** The process port can write standard output into a new local file, bounded (512 MB, checked with `stat` first), so a large pull never sits in memory.
- **History.** Each applied item, whatever its outcome (done, unchanged, refused, failed), is one `share.push` or `share.pull` change in this World's `ledger_changes`, naming paths and commits or sizes; previews are not recorded. The other World records its own pushes and pulls once it reaches the container itself (task 3); the container keeps no history of its own yet.
- **Not covered here:** Board cards and tasks (pushed through the tasks file, task 2.5), memory and skill entries (with task 2.4), folders, and the share dialog's push and pull step in `web/`.

### D3b. Copy-in sends the tip commit only, with its id kept (decided by the implementer under decision 5, 2026-12-14)

**Choice: a shallow tip with the original commit id.** A repository copy-in packs the branch's current commit, its tree and the files in it, and nothing older. The container's repository lists that commit in its `shallow` file, so git treats its parents as deliberately absent. Commit ids are equal on both sides, so push, pull and `merge-base --is-ancestor` need no id mapping.

How it is made (all with fixed argv, hooks off, nothing written to the source repository or the person's checkout):

1. On this computer, in the World temporary folder, `git init --bare --template=` makes a throwaway repository and `git fetch --depth=1 -- <top> refs/heads/<branch>:refs/heads/<branch>` fetches the commit into it (read only on the source). `git bundle create` from that shallow repository gives a bundle with no prerequisite, whose pack holds the commit, its tree and blobs only. `bundle list-heads` must name the commit that was scanned.
2. In the container, `git init`, `symbolic-ref HEAD`, the commit id written to `.git/shallow` (`dd` from standard input, the id checked as hex), `git fetch --update-head-ok` of the bundle with `fetch.fsckObjects=true` and hooks off, then `reset --hard`. No remote is ever made. A failure removes the half-made folder.

**Checked with real git (2.54), recorded here because the choice depends on it:**

- Bundles from a shallow repository work; a fetch into a repository whose `shallow` file names the commit passes the incoming-object connectivity check and `fsck --strict`. Without the `shallow` file the fetch fails, which is why it is written first. A root commit and a merge commit as the tip work the same way.
- The container holds exactly the commit, its tree and the files in it (a deleted key's blob and every older commit are absent: `share-tip.test.ts`).
- `git merge-base --is-ancestor`, `rev-list`, `log`, `checkout`, `commit` and `git worktree add` (task worktrees) all work in the shallow repository. `merge-base --is-ancestor <older> <newer>` with a commit the repository lacks fails with exit 128; `isAncestor` already reads that as "not an ancestor" after `cat-file -e`.
- Push: `git bundle create <container-commit>..<branch>` on this computer has the container's commit as its only prerequisite, which the container has; the pack is thin against that commit's tree, which is in the container. Pull: a bundle made in the container from a commit the person's repository also has fetches into `refs/heads/share/<share-id>/<branch>` on the person's real history, so the commits merge and push normally. The first pull is made with the copied commit (the container branch's single root, as git reports it in a shallow repository) as the prerequisite, and a repository that does not hold it is refused with that reason.
- Push of new commits that merge in history the container lacks: `rev-list <old>..<new>` would list the commits of the other branch, whose ancestors the container does not have, so the bundle would be missing objects or carry older history. A push is refused unless every commit in `<old>..<new>` descends from `<old>` (the count of `rev-list <old>..<new>` equals the count with `--ancestry-path`). A merge of work made after the copied commit is allowed; a merge of a branch forked before it is refused with "rebase them onto the shared commit, or copy the project in again". The scan of a push still reads every blob the new commits add.

**Alternative rejected: a synthetic root commit.** A new parentless commit with the same tree would also leave no older object, but its id differs from the person's commit, so push (is the container's commit an ancestor of mine?) and pull (do these commits sit on my history?) need an id mapping that is stored somewhere and trusted. Pulled commits would not sit on the person's real history without rewriting them. The shallow tip needs no mapping and no new storage.

**Costs, accepted.** Agents in the container cannot read older commits (decision 5 wants that). `git log` stops at the copied commit; `git blame` for older lines points at it. A copied repository cannot be pulled into a different repository. A merge of older history needs a rebase first.

### D4. Work leaves through git
Each task gets its own worktree and branch in pair-box. People pull the branch or open a pull request from it. No file sync back.

### D5. Per-run credentials, headless first
A run in pair-box gets its owner's token as a per-run environment variable taken from that person's Vault. Version 1 allows headless runs only. An interactive login inside pair-box is out in the shared-account mode; in the per-person mode it is a later decision (task 7.2).

How a run starts (decided by the implementer under the owner's delegation, 2026-12-08, after review): a harness launch on a shared container is the only launch that carries the token, so it is only ever the harness adapter's headless command. World starts the adapter's `pairBoxExecutable` (a root-owned path the image installs, `/usr/local/bin/claude` for Claude) directly, with a fixed environment (`HOME` the image's, `PATH=/usr/local/bin:/usr/bin:/bin`, and the token), never through the account's interactive shell, its rc files, its `PATH` or `~/.local/bin`, all of which the other person writes. The prompt is the run's standard input: core keeps it as the run's per-launch file beside the terminal (`terminal.put`) and a plain non-interactive `/bin/sh` reads its path and starts the harness with stdin from it, so the prompt never reaches an argument. A profile launch, a resume, or a launch with no prompt would be an interactive session and is refused with one sentence before the token is read; a container core without `terminal.put` is refused too. Share-task runs (`share_task`) go through the same path, so they are headless as well. Plain shells carry no token and start as before.

### D6. Task ownership and handover
Each task records an owner. Only the owner's World starts runs. A handover sets the owner when the recipient accepts; a running run finishes or stops first. Help runs on the helper's token and is recorded as help. Two accounts never run one task at once.

### D7. Letters across Worlds
Peer asks gain a non-loopback route between two Worlds that hold a grant for each other, admitted by Tailscale identity and the grant, with the same narrow `list`, `answer` and `dismiss` surface. Runtimes are matched by a share identity both Worlds hold, not by SSH destination. Letters arrive labelled untrusted and are never typed into a shell.

### D8. Who opens the core socket: two access modes, the sharer chooses
Both modes are built; the sharer picks one per share in the share dialog, which states what each means.

- **Shared account** (`shared-account`): both Worlds log in as one container account. Simple. Per-run tokens are visible to that account through core's run record and `/proc`, so either person (or an agent running as that account) could read the other's token while a run is going. The dialog says so, and the mode is labelled "trusted teammates only". What starting the run directly (D5) does and does not close: it stops a planted `.bashrc` line or a `~/.local/bin` wrapper from receiving the token on every run without anyone present. It does not make the token private. The container's herdr-core runs as `box` and receives the run's environment; anything running as `box` while the run lives (a process left running beforehand included) can read it from `/proc`; and the harness reads its own settings from the container's home and the worktree (for Claude, `~/.claude/settings.json` and the project's `.claude/`, which can set hooks or an API address). That is accepted in the shared-account mode, and the per-person mode (task 2.8) is the fix.
- **Per person** (`per-person`): a broker in pair-box holds the core socket; each person has their own Linux user; runs start under the right user, and tokens are added by a credential proxy so they never enter the container. Neither person can read the other's token.

The access mode is a property of the share, published with it, and shown on the shared island. Changing it means a new share.

### D9. Driving
Driving is allowed into pair-box's plain shells, and into an agent whose owner is present and agrees (recorded as "Dev A's agent, driven by Dev B"). Otherwise the answer is a handover to the driver's own agent. `drive:prompt` and `drive:approve` are separate scopes; the driver lock allows one driver at a time.

### D10. Revoke
Revoking changes the share's generation; the other World's connection is refused and its island greys. The container is archived or destroyed as the owner chose. The dialog states that data already pulled cannot be recalled.

### D13. Container engines: Docker and Podman, the user chooses
One `ContainerEngine` adapter interface with two adapters, Docker and Podman (their command lines are close). World lists each engine it finds with its version and whether it runs rootless; the user picks the engine in Settings, and the share dialog shows it. A missing or stopped engine is unavailable with its reason. The hardening profile is the same for both.

### D11. Where pair-box runs: a placement interface
Version 1 runs pair-box on the sharer's machine. Placement is an interface, not a fixed choice, so the sharer can pick another place without changing the rest:

- `ContainerPlacement`: `id`, `label`, `available()` (engine found, reachable), `start(spec)`, `stop`, `archive`, `destroy`, `status`, and `sshTarget()`, the address both Worlds use to reach pair-box's core.
- Version 1 ships `local` (the sharer's own engine). Later placements: `ssh` (any host the sharer reaches, with an engine there), and a team server or cloud host. Each placement is listed in the share dialog with its availability and reason.
- The container spec (image, hardening profile, egress allow-list, copied items) is the same for every placement.
- **How `local` is reached:** the container opens no network port (its outbound network is described below). Its SSH login is reached through the engine itself: an OpenSSH alias whose `ProxyCommand` is `<engine> exec -i <container> sshd -i`. The `ssh -N -L` socket forward World already uses then works unchanged, and the forwarded socket is `0700` and owned by the person, as herdr-core requires. World derives that route itself: the host profile (type `container`) stores only the engine and the share id, and World builds the `ProxyCommand`, user `box` and host-key options from them on every connect, so no SSH option or command is ever stored, as the SSH profile rule requires. The host key is read through the engine and pinned in a known-hosts file in the connection's own runtime directory; the person's `~/.ssh` is never read for it or written. A remote person reaches it only through the sharer's World (D14, task 3.1). Checked against Docker 29 on 2026-12-08.
- **The client is the boundary, not the container's sshd.** The container runs as `box` and owns `/run`, so it can rewrite its own `sshd_config` (allow agent forwarding, add forwards) and every file in its home. Only what World runs on this computer counts, so the route's `ssh` command pins its own behaviour: `-F /dev/null` (the person's `~/.ssh/config` and the system config are never read, so no `Host *` `ForwardAgent`, `RemoteForward`, `ProxyJump` or `SendEnv` reaches the container), `ForwardAgent=no`, `ForwardX11=no` and the non-interactive policy's `PermitLocalCommand=no`; a command that needs no forward (the core lock read) adds `ClearAllForwardings=yes`, and the socket forward (which `ClearAllForwardings` would also clear) keeps `ExitOnForwardFailure=yes`. `PermitRemoteOpen` is not set: it needs OpenSSH 8.2 or later and, with no config read, there is no remote forward for it to limit. The login uses the person's agent (`SSH_AUTH_SOCK`) or OpenSSH's default key files; an `IdentityFile` or `IdentityAgent` set only in the person's SSH config is not used for a share container. Baking a root-owned sshd config into the image was considered and left out: `box` still owns the host key, the login keys and the core socket, so it would not move the boundary. A person's own SSH hosts keep their SSH config unchanged.
- **What the container prints is read with a cap.** Every World read of container-produced output (scripts through the engine, the host key, the core lock through its sshd) goes through copy-in's process port with a byte cap (1 MiB; 64 KiB for the lock), so a `yes` in a file the container controls stops that one call ("… printed more than N bytes") instead of filling World's memory. Probes in a container (harness readiness, finding an executable) run `/usr/bin/env -i HOME=<image home> PATH=/usr/local/bin:/usr/bin:/bin /bin/sh -c …`, never the account's interactive shell, whose rc files and `~/.local/bin` the other person writes. The core lock read still passes through the container's own sshd and login shell (nothing on this computer can avoid that); its cap is what bounds it.
- **Network for now:** each share gets its own network that World makes (`herdr-world-share-<id>-net`), with no other container on it, outbound open and nothing published inbound. The owner chose this on 2026-12-08 so runs can reach their harness API before the egress allow-list exists. Removing the container removes its network too.
- **Login keys:** the people's SSH public keys travel as one variable (`HERDR_SHARE_LOGINS`), checked as OpenSSH public key lines (ed25519 or ECDSA). The image's start script writes them to a key file on its in-memory `/run`. Public keys are not secrets, so the "no credential in the container definition" rule still holds.

### D14. The route between the two Worlds (decided by the implementer, 2026-12-14)

**What was traced.** pair-box publishes no port and is reached only by `<engine> exec -i … sshd -i` on Dev A's computer (D11). D1 and task 3.1 spoke of pair-box as a tailnet node. That would put a tailnet key or login in a container whose whole content is untrusted, put that container on Dev A's tailnet, and need World to handle Dev A's Tailscale keys. It is not done. A machine shared through Tailscale node sharing is also quarantined: it accepts connections from the recipient but cannot open any to the recipient's machines (Tailscale's sharing documentation). So only Dev B can dial Dev A, never the reverse.

**The route: Dev A's World is the only way in.**

```
Dev B's World ──tailnet (WireGuard)──> Dev A's World, peer listener ──local──> Dev A's stored questions
                                                    └──(task 3.1, not built)──> <engine> exec … sshd -i
```

| | Dev A's World (sharer) | Dev B's World (recipient) |
| --- | --- | --- |
| Listens | One extra listener, separate from the browser's, bound to this computer's own Tailscale address as `tailscale status --json` names it; only while a share of its own is active, and for five minutes after the last one is revoked, when it answers nothing but "revoked". Never a wildcard, LAN or configured address. | Nothing. |
| Proves who the other is | `tailscale whois --json` on the connection's real TCP peer address: an untagged node, its login the one invited, and, once accepted, the node id pinned at accept. Then a live grant at the share's current generation. | Looks the pinned node id up in its own `tailscale status --json`, then asks `whois` about that address and needs the same node id and the sharer's login, on every call. |
| Stores | The share and its grant: the person's login, scopes, generation, state, the pinned node id. | The share and its grant: the sharer's login and node id, the peer port, scopes, generation. No address, host name, key or token. |

- **Why the direct bind and not Tailscale Serve.** Serve proxies from loopback, so the identity would be a header World must trust. Bound directly, the TCP peer address is the tailnet's own, and `whois` answers for it. World therefore needs no change to the person's Serve, Funnel, ACL or sharing settings and makes none. A request carrying a proxy's or Funnel's headers or a browser's `Origin` is refused before anything else.
- **The invitation is not a secret.** It names the share id, the sharer's node id and the port, and grants nothing: the sharer's World admits only the login it invited.
- **What is checked, in order, before the body is read:** path and method, proxy and `Origin` headers, the rate limit for the address, identity, grant. The grant is checked again after the body is read and again before anything is changed, so a revoke in between wins. Nothing about an identity is cached.
- **No fallback.** Tailscale missing, stopped, signed out, slow or printing something World does not recognize means refused, with one plain reason in Dev A's World. The caller gets one answer for every refusal; only the invited person on their pinned computer is told that the share was revoked.
- **What each side trusts.** The tailnet's control plane for "which login and node owns this address", Dev A's World for the questions it lists, and nothing that came from pair-box. Another program on Dev B's computer reaches Dev A's peer listener with Dev B's identity; Tailscale identifies computers, not programs, so that is inside what Dev A grants to Dev B.
- **Opening pair-box itself (task 3.1, not built).** The same listener would carry Dev B's OpenSSH stream to the fixed `sshd -i` exec, so pair-box stays without a port or a tailnet identity, and ending the stream ends the login. Until then a recipient's host is refused in plain words and never opened on this computer's own engine. With one shared account a login is full control of the container, so `view` alone must not open it (decision 2 below).
- **Letters from Dev A to Dev B's agents.** Dev B's World cannot be dialled, so version 1 shows Dev A's questions to Dev B, not the reverse. The reverse needs Dev B's World to push over its own outbound connection.

### D15. Shares, grants and what each command does

- **A share is one record in both Worlds**, under one random id (`s-` and 26 characters) that Dev A's World makes. It holds this World's role, the container's engine and name, the access mode, a generation from 1, the state and the one other person's grant. Runtimes are matched by this id; Dev A's World maps it to its own container, and no connection fingerprint crosses.
- **A grant is live** only while it is accepted, the share is active and the two generations match.
- **Commands** (`world.command`, recorded in `ledger_changes` before anything changes, published as `shares`): `create`, `scopes` and `revoke` by the sharer, `accept` by the recipient. A change to a share carries the revision the view showed. `create` answers with the invitation, which the sharer gives to the other person themselves; World sends it nowhere. Accepting names the person it is expected from, and World compares that with the login Tailscale verified. The recipient has no command to leave a share yet.
- **Revoke is stored first.** The generation rises and the share is revoked in one write; then open peer requests are cut, then the container is stopped (workspace kept) or, when the person also confirmed it, removed. A container step that fails leaves the share revoked and says which step to repeat. Both ways stop the container, which is what ends logins already open in it: taking a key out of a file would not, because `box` owns that file and an open login does not read it again. Every answer to a revoke says that copies the other person already pulled cannot be recalled.
- **The recipient learns of changes by asking** every minute (`share.state`); a refusal that says revoked marks its own record revoked, while an unreachable or unverified World changes nothing. A recipient that was offline for the five minutes after the sharer's last share was revoked keeps showing the share, which opens nothing, until the sharer's World listens again.
- **A container whose share is active can't be removed** through the container verbs; revoke it first, so an old grant never applies to a new container with the same name.

### D12. Harness adapters for shared runs
Version 1 ships Claude. Every harness plugs in through one adapter, so adding one is a new adapter and its tests, nothing else:

- `SharedRunHarness`: `id`, `support` (supported, planned or not supported, with the reason), `headlessArgv(prompt, options)` (returns the argv and the prompt for stdin, so a prompt never reaches the argv, is never read as an option and never shows in the process list), `credentialEnv(token)` (the variable names, for example `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY`), `readOutput(stream)` (progress, finished, failed), `isQuotaExhausted(event)`, and `handoverPrompt(task, summary, gitState)`.
- The adapter reuses what already exists: the harness registry (`shared/harnessRegistry.ts`), the headless table that recognizes headless runs (`server/src/herdr-core/harness.ts` `HEADLESS`) and the transcript readers (`server/src/agent/chat-harnesses.ts`).
- Every other harness in the registry or the headless table is listed with its reason until its adapter lands: planned when World knows its one-task command, not supported when World knows none or has no registry entry to start it from. Knowing the command is not support: an adapter is marked supported only once its prompt, token, output and usage limit are checked.

## Decided (owner, 2026-12-08)

1. Where pair-box runs: on the sharer's machine for now, with a placement interface so it can run anywhere the user chooses later (D11).
2. Copy model: copy once at the share, then **push update by hand, from either side** when needed. Either person can push a newer version of a shared item (tasks, memory entries, skills, files) into pair-box, and pull a shared item from it into their own World; nothing syncs by itself. A push names the item, shows what changes, and is recorded in both Worlds' history. Code still moves only through git (D4).
3. Harnesses: Claude first, behind the adapter interface (D12).
4. Container engines: adapters for both Docker and Podman; the user chooses (D13).
5. Socket access: both modes built, shared account and per person; the sharer chooses per share (D8).

## Decided for tasks 2.5 and 2.6 (delegated by the owner, 2026-12-08)

1. **Where the tasks file lives and its format.** `/workspace/state/share/tasks.json` in the container's state volume, beside `tasks.lock`: versioned JSON `{ version: 1, revision, tasks }`, at most 64 tasks, 120-character titles, 4,000-character bodies, 8 helpers and 512 KiB in all. Each task keeps its id (`t-` and 8 characters), title, body, owner, offer, helpers, branch `share/<task-id>`, worktree `/workspace/tasks/<task-id>`, its one run and its own revision. One typed parser (`shared/shareTasks.ts`) refuses a file it cannot read in plain words, including a branch or worktree that is not the task's own, and World refuses to act on it. The container owns the file (D2), so it is listed in `openspec/specs/world-model/sources.md` as a source of record, not in World's storage catalog, which lists only World's own stores; World's last-read copy is listed there as a bounded memory cache.
2. **Who a person is.** Until the Tailscale identity lands (task 3.2), a person is `{ world, name }`: `world` is World's own instance key (`launchWorldKey`, a hash of its data folder that every host's per-launch files already carry), and `name` is the title suffix the person gave this World in Settings, or "World <first 6 of the key>". Nothing about the computer, account or folder goes into the container. Ownership and "is this mine" compare `world` only.
3. **Writes are compare-and-swap.** Every change re-reads the file, applies the shared rules (`shared/shareTaskRules.ts`) to what it read, and writes through a fixed script that takes the expected SHA-256 digest and the new file on stdin, under an exclusive `flock`, through a temporary file and `mv`; a digest that changed is a conflict and World re-reads (three tries). Person text never enters a script. A command also carries the task revision the view showed; World refuses it when the task changed since. A write whose answer is lost or unclear may have landed, so create reads the file again before giving back the worktree it made: a recorded task keeps it (and is reported stored), an absent one gives it back, and a file that can't be read keeps it.
4. **Run gating.** `world.core.launch` on a shared container may name `share_task` (and `help`). World claims the run in the tasks file first (the owner's own, or a helper's recorded as help; refused while any run is recorded: one run at a time), starts it in the task's worktree, then records its core terminal; a launch that fails gives the claim back, an uncertain one keeps it. Accept and remove are refused while a run is recorded ("The current run must finish or be stopped first.").
5. **How a run ends.** World sees the run's terminal leave the container's core: once the core's current (not stale) listing no longer shows it, and a minute's grace has passed since the run started (a start the core has not reported yet, or a claim whose start never answered), either World clears the run with compare-and-swap. No signal from the run itself is needed. The grace never compares two Worlds' clocks (task 3.4): `startedAt` is the starting World's clock, so it only names the run; each World counts the minute on its own injected clock from when it first saw the claim, and again from when it first saw the run's terminal named (`server/src/share/first-seen.ts`). That clock is wall time, which runs on while a computer sleeps; a clock set back starts the minute again, so a run is only ever cleared later, never earlier. A started run whose terminal could not be written (three conflicts, or an answer that never came) stays with the World that started it, which writes it on its next read; until then every World keeps the claim while the container's core shows an agent started in the task's own worktree, so a live run is not cleared for lack of a name. A plain shell in that folder holds nothing. If the starting World vanishes before naming the terminal, the claim lasts as long as that agent does.
6. **Remove keeps the work.** Removing a task leaves its branch and worktree in the container; code leaves only through git (D4), so nothing is deleted that might hold unpushed work.

## Decided for task 5.1 (implementer, 2026-12-14; for the owner's review)

The lock is coordination between Worlds, not a security boundary. Anyone who can use the share's account can type into its terminals over SSH or the core socket, or rewrite this file, without any World, and nothing here stops or detects it. What it gives two trusted people is that their Worlds never type over each other, and that both see who drives.

1. **Where the lock lives.** `/workspace/state/share/drivers.json`, beside the tasks file and owned by the container (D2): `{ version: 1, revision, terminals }`, at most 64 terminals and 256 KiB. An entry has a terminal, its revision, and a driver, an agreement or both. A driver is the person, their scopes, whose agent it is (absent for a plain shell), a random lease and a `beat`. It is its own file so that a renewal never conflicts with a task's change; both files use one compare-and-swap module (`server/src/share/state-file.ts`). World adds no table or data file.
2. **How a vanished World lets go.** The file holds no time. The driver's World raises `beat` on each 20-second read while a browser is connected to it, and may send input for 60 seconds from the start of the read its last confirmed write began with. Another World may take the terminal once it has itself seen the same beat for 120 seconds, on its own clock, checked again by the compare-and-swap. So the holder stops before anyone else can start, whatever the two clocks say. A clock set back only ends the holder's right or restarts the other's wait. A World that restarted or reconnected releases its own older locks on its next read.
3. **Who may drive what (D9).** Anyone in the share may drive a plain shell. An agent belongs to the person whose task run names its terminal; they may drive it, and another person only with their agreement. An agent no task names is driven by nobody. "Present and agrees" is recorded as an agreement to one person, for one run of the agent and named scopes; a later run needs a new one. World does not check that the owner is at their computer. Withdrawing it makes the driver's World stop and release at its next read (20 seconds, or at most 60 if that World is cut off).
4. **Scopes.** A message or typing in a plain shell needs `drive:prompt`; answering an agent's question needs `drive:approve`; raw keys into an agent need both, because World cannot tell what they will do. These scopes are the ones the driver took; limiting them by a share grant waits for grants (task 3.2).
5. **Where World refuses.** Every way World sends input into a container's terminal asks one check right before dispatch: page typing, Chat messages, answers and keys, Ranger's prompts and float shells (`server/src/herdr-core/shared-input.ts`, `server/src/share/drivers/gate.ts`). It refuses until the drivers are known. Starting a run is not input and is governed by the task rules. So a person takes a terminal, their own agent's included, before typing from World.
6. **Commands and history.** `world.command` on `share_driver` takes `take`, `release`, `agree` and `withdraw` with the entry revision the view showed; each is one `ledger_changes` entry, such as "Dev B took term-1: Dev A's agent, driven by Dev B (prompts)". Renewals and single inputs are not recorded: stamping each input is still to be designed, since keystrokes would swamp the history.

## Decided (feature author, 2026-12-14)

1. **Hardening.** The profile already built in `server/src/containers/run-spec.ts` stays.
2. **Identity.** Tailscale `WhoIs` names the other person; World's own grant decides what they may do. Headscale is not built now.
3. **Egress.** Outbound stays open; an allow-list is a later change.
4. **Cloudflare Durable Objects.** Not used.
5. **Copy-in sends the latest commit only.** The container gets the chosen branch's current commit without its older history, so a secret that was committed and later deleted never enters. Agents cannot read older commits there.
6. **Storage.** Two tables in `world.sqlite`: shares, and grants (who, what they may do, the generation, whether revoked). Neither holds a token or key.

7. **Entering the container is its own scope, `join`.** The shared account is full control of the container, so a grant that only lets someone see or answer never opens it. `join` is off unless the sharer ticks it, and the dialog says what it gives.

## Open decisions (maintainer)

1. The two new tables need the maintainer's approval in the pull request (AGENTS.md, storage catalog rule).
2. Which scopes open pair-box itself (D14). One shared account makes any login full control, so either all of `view`, `drive:prompt` and `drive:approve` are needed (assumed until decided) or a separate `join` scope is added.

## Risks

- The shared-account mode (D8) lets a teammate or a prompt-injected agent read the other person's per-run token.
- Copied skills and memory are instructions that steer the other person's agent.
- Account terms: driving someone else's agent on their account.
- Revoke cannot recall data already pulled.
- Two Worlds on one core session is new: neither spec nor tests cover it.
- pair-box offline when its host sleeps, if it runs on a laptop.
