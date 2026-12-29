## Why

A service's login can point at a different harness folder from the one an agent uses. Installation misses that folder and World loses its sessions.

## What Changes

Discover existing harness folders and their provenance on the owning host. Route integration commands and reads through the same registry. Publish folder labels with harness observations.

## Capabilities

### Modified Capabilities

- world-harness-integration
- world-model
- world-usage
- world-memory
- world-artefacts

## Impact

Local CLI, host readers over TUI and core, and the World harness list. No user list or discovery database.
