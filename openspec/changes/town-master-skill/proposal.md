## Why

The agent coordinating the Town needs operating guidance without loading that
guidance into every worker. Issue #1388 authorizes a second managed skill using
the runtime-neutral commands delivered by #1386 and #1387.

## What Changes

- Install, update, report and remove `town-master/SKILL.md` alongside `herdr-world`.
- Show each skill's version and path in CLI status and local Settings.
- Report the verified caller's Town master seat through `whoami`.
- Document census, inspection, steering, delegation, event waits and reporting.

## Capabilities

### Modified Capabilities

- `world-harness-integration`: two managed skills, shared paths and a verified seat read.

## Impact

Integration installer, CLI identity response, Settings, storage catalog and agent
guides. No new agent operations, role assignment changes, runtime mutations or
data store. Existing installation and role authority remain unchanged. No open
owner decisions; the mandate authorizes implementation and PR delivery.
