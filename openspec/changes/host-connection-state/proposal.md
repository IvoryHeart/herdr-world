## Why

A saved SSH host stopped coming back by itself (#1869). After a few failed
tries in a row, mostly a tunnel whose local socket never appeared, World gave
up and left the host in `error` until World was restarted. No view had a
Reconnect, the CLI had no way to try again, and each view described a host
that was down in its own words, some as errors.

## What Changes

- A saved host that auto-connects is never given up on. World retries
  retryable failures with capped exponential backoff and jitter (1 s base,
  30 s cap). It resets the backoff once a connection has stayed up for 30 s.
  A tunnel whose local socket never appears and an ssh process that would
  not exit are retryable. Authentication, host-key, invalid remote HOME and
  unclassified failures stay permanent errors.
- World publishes one connection state per host in `world.snapshot`, on the
  host's `authority`:
  - `state`: `reconnecting` or `offline-stale`;
  - `retry_at`: when World tries next, only while reconnecting;
  - `reason`: the last error;
  - `reconnect: true`: Reconnect can try it now.

  A browser that cannot reach World offers no Reconnect.
- Reconnect tries a host's runtimes at once and resets their backoff. It
  goes through the `connections.reconnect_host` verb, from the browser and
  from `herdr-world connections reconnect <id>`.
- Every view shows that state the same way (see design.md): the
  `HostConnectionNotice` with "Reconnecting…" and the next try, or "Can't
  reach <host>" with the reason, plus a Reconnect button. Find and the CLI
  use the same words in one sentence. A view leaves the notice by itself
  when World publishes the host again.

## Capabilities

### Modified Capabilities

- `runtime-federation`: Published host connection state; Reconnect a host now.
- `world-surfaces/shell-navigation`: One connection-state treatment in every view; stale while down, live on recovery.

## Impact

- Service:
  - `server/src/terminal/ssh-tunnel.ts`
  - `server/src/connections/profile-service.ts`
  - `server/src/connections/manager.ts`
  - `server/src/connections/host-service.ts`
  - `server/src/rpc/connections.ts`
  - `server/src/verbs/rpc.ts`
  - `server/src/verbs/policy-baseline.json`
  - `server/src/world/snapshot-records.ts`
  - `shared/worldFacts.ts`
- CLI:
  - `server/src/cli/host-connections.ts`
  - `server/src/cli/connections.ts`
  - `server/src/http/connections-cli.ts`
  - `server/src/world/world-cli-ls.ts`
- Browser:
  - `web/src/world/hostConnection.ts`
  - `web/src/world/HostConnectionNotice.tsx`
  - the Town, Board, agent-window, profile and Find surfaces
  - Settings › Connections and Integrations
- No new table, file or browser storage key.
