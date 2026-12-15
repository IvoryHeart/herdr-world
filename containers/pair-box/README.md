# pair-box image

The shared container for the share-world feature (design D1, D5, D8):
one herdr-core session that two Worlds reach over SSH. Tag:
`localhost/herdr-world-pair-box:dev`. It is never pushed anywhere.

## What is inside

- Debian bookworm slim on Node 22 (`BASE_IMAGE`, pinned by version tag).
- git, ca-certificates, openssh-server.
- herdr-core, `HERDR_CORE_VERSION` (0.1.23), installed by World's own
  `scripts/herdr-core-install.sh` (official manifest, SHA-256 checked).
- Claude Code, `CLAUDE_CODE_VERSION` (2.1.337), from npm.
- User `box` (uid/gid 10001) for the `shared-account` mode. Home is
  `/workspace/home` and `XDG_STATE_HOME` is `/workspace/state`, both on the
  workspace volume; the core socket directory is mode 0700, owned by `box`.
- Users `sharer` (10002) and `guest` (10003), both in group `box`, for paid
  runs only: each person's runs go on under their own account, so the other
  person's programs can't reach the run's relay or read its placeholder
  (design D17). `sharer` has no login; `guest` logs in with the same keys as
  `box`.

## Build

In World: Settings, Integrations, Containers, Build image. World carries the
recipe's files, so this works in an installed release too. From a source
checkout:

```sh
bun run containers:build-pair-box -- --engine docker   # or podman
```

The build runs from the repository root (context `.`). Override pins with
`--build-arg` on a hand-run `docker build`. To pin the base by digest, resolve
the tag (`skopeo inspect --format '{{.Digest}}' docker://...`) and set
`BASE_IMAGE=docker.io/library/node:22.12.0-bookworm-slim@sha256:<digest>`.
The build needs network access (apt, npm, releases.herdr.dev).

## Files

- `Containerfile`: the image. Its label `pair-box.recipe` is how World knows an
  image it can run (`PAIR_BOX_RECIPE` in `server/src/containers/placement.ts`);
  raise both together.
- `entrypoint.sh`: starts herdr-core as `box`, then only keeps the container up.
- `login.sh` (`/usr/local/sbin/pair-box-login`): the only thing that runs as
  root, and only when World starts it. It makes the SSH host key and the login
  key file where they are missing, then becomes the command World gave.
- `sshd_config`: the settings of the sshd World starts for one connection.
- `model-relay.mjs.txt`: one run under its starter's account. It starts the
  run World describes, admits only its own account's connections on the
  container's loopback and carries the run's model calls to World, which makes
  them. World embeds it as text, so it is named as text here; the image has it
  as `/usr/local/lib/pair-box/model-relay.mjs`.
- `run-view.mjs.txt`: what a run's terminal in herdr-core runs as `box`: the
  run's output, read only.
- `exec.sh` (`/usr/local/bin/pair-box-exec`): every ordinary command World
  runs, through the engine or a login, goes through it; it drops every Linux
  privilege, sets no-new-privileges and refuses to start the command when it
  is root or still holds one.
- `egress-relay.mjs.txt`: a share's opt-in internet access (design D11). It is
  not in the image: World passes it to the image's own node through `exec`
  (`node --input-type=module -e …`), and it listens on the container's
  loopback at 3128 as the HTTP proxy the container's `HTTPS_PROXY` names. World
  decides and makes every connection; the container keeps `--network=none`.

## Run

World starts it with the hardened profile of `server/src/containers/run-spec.ts`
(`--network=none`, `--read-only`, `--user=10001:10001`, every capability dropped
but the three its login server needs, tmpfs on `/tmp` and a root-owned `/run`, a
named workspace volume, and a second volume for the host key over
`/etc/herdr-share/login`). It needs `HERDR_SHARE_ACCESS=shared-account` and the
people's SSH public keys in `HERDR_SHARE_LOGINS`, one per line. There is no
listener and no port: World starts `pair-box-login sshd -i` through the engine's
`exec` for each login.

## Hardening

- No network: only the container's own loopback. Package installs and git
  remotes do not work inside.
- The main process and everything people and agents run are uid 10001 with no
  capability in any set and `no-new-privileges`; the entrypoint refuses to run
  as root or with a privilege.
- The host key, the sshd settings and the login keys belong to root: `box`
  can't read the private key or change any of them. A new container has a new
  host key.
- Keys only: no passwords, no root login, no terminal, agent or X11 forwarding,
  `AllowUsers box guest`; every login command goes through `pair-box-exec`.
- No secret is baked in or passed in. A run gets a placeholder and the relay's
  address; the model credential stays with World (design D5).
- The engine keeps at most 20 MB of the container's log (run spec). The
  workspace volume has no size limit.
- Read-only root: every path `box` can write is on `/workspace` or `/tmp`.

## Not done yet

- `per-person` mode: the entrypoint exits non-zero with a clear message;
  per-person users are a later task.
- Only Claude Code is installed; other harness adapters come with D12.
- Not built or run in CI; the image is unverified by an automated test.

## What was checked

By hand and by the opt-in live tests (`server/src/share/*.live.test.ts`),
against Docker Desktop on macOS, never in CI:

- 2026-12-08: the image was built and run, with an earlier version of World's
  code: start, stop, login and the core socket forward.
- 2026-12-14: the recipe was built through World's own build code; start, stop
  and start again, SSH logins on the read-only root, log limits, copy-in, push
  and pull.
- 2026-12-14, recipe 2: no network; the host key, settings and login keys out of
  `box`'s reach and a new key for a new container; and the image's real
  `claude -p` through the model relay to a stand-in provider on the same
  computer, with a made-up token that no program of `box` could find
  (`server/src/share/broker/broker.live.test.ts`). No real provider was called.

- 2026-12-16, recipe 3: paid runs under `sharer` and `guest`; with the run
  going, `box` and the other run account find neither the token nor the
  placeholder and cause no provider call; `pair-box-exec` for `box`, `sharer`,
  `guest`, a login and the relay, and its refusal of root (Docker 29.9).

Not checked: Podman, Docker on Linux, and `per-person` mode.
