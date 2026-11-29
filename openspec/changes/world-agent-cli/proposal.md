## Why

Agents with only World installed need one command set for every connected runtime.
Only World can disambiguate repeated native addresses and preserve connection authority.

## What Changes

- Deliver runtime discovery, agent listing and screen reads through typed runtime ports.
- Define qualified targets, verified screen-read authority and explicit refusal reasons.
- Deliver send, event/native waits and unfocused interactive starts in issue #1387.
- Document commands in the versioned World skill and deployment guide.

## Capabilities

### New Capabilities

- `world-agent-cli`: Runtime-neutral agent discovery, reads and verified control.

### Modified Capabilities

- `world-surfaces/groups`: verified World agent starts may capture a display parent across runtime connections; manual Teams and native stamps retain their connection boundary.

Existing caller verification, runtime fences and installation commands remain applicable.

## Impact

World CLI and authenticated local service route, runtime capability metadata, verb policy,
OpenSpec and usage documentation. Reuse existing history and spawn storage; no new store, browser surface or native CLI dependency,
raw RPC forwarding, message log or inbox. No unresolved owner decisions.
