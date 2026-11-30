## Why

Issue #1243 authorizes feature-local CLI wiring to reduce shared-file edits.
The owner approved three stacked PRs; this change delivers the first slice.

## What Changes

- Discover feature CLI declarations through a committed generated index.
- Pass typed feature APIs to admitted endpoint handlers without new lifecycle hooks.
- Pin existing full help and ordered command inventories before migrations.

## Capabilities

### Modified Capabilities

- `distribution-boundaries`: feature-local CLI extension and compatibility.

## Impact

CLI discovery, service wiring, focused tests and contributor guidance. Memory/usage
CLI migrations and Town panels follow separately. Storage is excluded.
