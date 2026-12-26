# Proposal

## Why

Managed service self-repair can print the login token and tokenized URLs into
world-readable launchd logs. Only a person installing from a terminal should
receive those credentials in stdout.

## What Changes

- Print login tokens and tokenized service URLs only when stdout is a TTY.
- Keep the token-file path and plain local/LAN URLs in non-interactive output.
- Create service log files owner-only before startup and tighten existing logs
  during reinstall without removing their contents.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `distribution-boundaries`: private managed-service installation output and logs.

## Impact

`server/src/config/service-manager.ts` and its focused tests. Existing log paths,
token storage, authentication and service lifecycle remain unchanged. No new
store or view state.
