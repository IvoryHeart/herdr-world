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
and a read-only mount of public keys at `HERDR_SHARE_AUTHORIZED_KEYS`
(default `/etc/herdr-share/authorized_keys`). sshd listens on 2222.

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
  container can reach the internet and probably also services on the computer
  that runs it (`host.docker.internal`), its local network and its tailnet.
  A limit has to be enforced outside the image (design D11).
- Not built or run in CI; the image is unverified by an automated test.

## Not verified

The image has not been built: no container engine daemon was running when it
was written. Unchecked: the apt/npm/core install steps, that `herdr-core server
start` runs as a background service without systemd inside a container, and
that sshd as a non-root user accepts logins on the read-only root.
