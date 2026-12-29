## Why

A process listening on a reused loopback port could receive a local HTTPS credential.

## What Changes

Verify the configured listener and refuse redirects on every authenticated local call.

## Capabilities

### Modified Capabilities

- `bridge-access` covers HTTPS credentials on loopback.

## Impact

World CLI, connection management, Shipyard and sibling asks share the policy.
