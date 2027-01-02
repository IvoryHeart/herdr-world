# Explicit service start

## Why

Installed services must keep starting the server when a later breaking release changes the bare CLI. Ship the service migration first, retaining rollback to the previous release.

## What Changes

- Document `service run [environment-file]` as foreground startup, with an optional file.
- Generate Unix services with explicit startup and migrate untouched generated definitions through installation/update on script, npm, Homebrew, plugin and in-app update paths.
- Preserve personal definitions while retaining explicit restart behavior; report their start mode and replacement line in status/doctor.
- Keep bare startup silent and unchanged; retain Windows task arguments and access configuration.

## Capabilities

### Modified Capabilities

- `distribution-boundaries`: foreground service startup, safe service-definition migration and rollback across managed installation channels. Channel update requirements currently live in the active `managed-channel-install-upgrade` delta for this same capability.

## Impact

Service definitions, CLI diagnostics, installer/plugin handoff, deployment examples and focused platform acceptance. No new stored data or dependency. OS/parser tests cover recovery more directly than an abstract scheduler model. Real macOS/Windows and container execution remain CI/owner evidence.
