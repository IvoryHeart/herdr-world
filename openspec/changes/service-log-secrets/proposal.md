## Why

When a Homebrew-managed World on macOS repaired its own service, the
reinstall ran inside the launchd job and wrote the login token and token URLs
to `~/Library/Logs/herdr-world.stdout.log`, a file other local users could
read (#1825).

## What Changes

- `herdr-world service install` prints the login token and token URLs only
  when stdout is a terminal. Otherwise (a service manager, Homebrew's
  post-install finish, a self-repair, redirected output) it prints the token
  file's path, the plain URLs and how to get a signed-in link.
- Service install creates both service log files owner-only before the
  service manager opens them and tightens older ones without clearing them.
- Service help and the deployment guide describe the behaviour.

## Capabilities

### Modified Capabilities

- `distribution-boundaries`: private managed-service installation output and logs.

## Impact

`server/src/config/service-manager.ts` and its focused tests. Log paths, token
storage, authentication and service lifecycle are unchanged. No new store or
view state.
