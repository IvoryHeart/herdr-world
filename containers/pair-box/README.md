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

## Run

World starts it with the hardened profile of `server/src/containers/run-spec.ts`
(`--read-only`, `--cap-drop=ALL`, `--user=10001:10001`, tmpfs on `/tmp` and
`/run`, a named workspace volume). It needs `HERDR_SHARE_ACCESS=shared-account`
and the people's SSH public keys in `HERDR_SHARE_LOGINS`, one per line, which
is how World passes them; the entrypoint writes them to a file on `/run`. For
a hand run, a read-only file of public keys at `HERDR_SHARE_AUTHORIZED_KEYS`
(default `/etc/herdr-share/authorized_keys`) works instead. sshd listens on
2222 inside the container; World publishes no port and logs in through the
engine's `exec`.

## Hardening

- Non-root throughout; the entrypoint refuses to run as root.
- sshd runs as `box` with keys only: no passwords, no root login, no agent or
  X11 forwarding, `AllowUsers box`. Host keys persist on the volume.
- No secret is baked in; none is expected in the environment at start. Run
  tokens arrive per run (D5).
- The engine keeps at most 20 MB of the container's log (run spec). The
  workspace volume has no size limit.
- Read-only root: every writable path is on `/workspace` or tmpfs.

## Not done yet

- `per-person` mode: the entrypoint exits non-zero with a clear message; the
  broker and per-person users are a later task.
- Only Claude Code is installed; other harness adapters come with D12.
- Network egress limits: none yet. Outbound is open, so programs in the
  container can reach the internet and services on the computer that runs it:
  with Docker Desktop, `host.docker.internal` reaches even a service bound to
  `127.0.0.1`. Its local network and tailnet are probably reachable too.
  A limit has to be enforced outside the image (design D11).
- Not built or run in CI; the image is unverified by an automated test.

## What was checked

By hand and by the opt-in live tests (`server/src/share/*.live.test.ts`),
against Docker Desktop on macOS, never in CI:

- 2026-12-08: the image was built and run, with an earlier version of World's
  code: start, stop, login and the core socket forward.
- 2026-12-14: the recipe was built without any cached layer through World's own
  build code. With an image built earlier from this recipe: start, stop and
  start again, SSH logins on the read-only root, log limits, copy-in, push and
  pull.

Not checked: Podman, Docker on Linux, and `per-person` mode.
