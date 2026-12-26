## Why

When a Homebrew-managed World on macOS repaired its own service, the
reinstall ran inside the launchd job and wrote the login token and token URLs
to `~/Library/Logs/herdr-world.stdout.log`, a file other local users could
read (#1825).

## What Changes

- `herdr-world service install` prints the login token and token URLs only
  when its output is a terminal. Otherwise (launchd, systemd, Homebrew, a
  self-repair) it prints the token file's path, the plain URLs and how to get
  a signed-in link.
- Service install creates the service log files owner-only and makes older
  ones owner-only.

## Capabilities

### Modified Capabilities

- `bridge-access`: Login secrets stay out of logs.

## Impact

- `server/src/config/service-manager.ts`,
  `server/src/config/service-manager.test.ts`
