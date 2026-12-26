# Design

## Context

See the proposal for the leak. All service installs share one access-output path;
launchd currently creates missing log files using its default permissions.

## Decisions

- Capture `process.stdout.isTTY === true` at the command boundary, with an
  injectable boolean for deterministic tests. Gate both the standalone token
  line and tokens embedded in every URL with the same value. Detecting a
  supervisor alone would miss redirected manual installs.
- Pre-create both configured logs in append mode with `0600`, then chmod them
  to `0600` to repair existing files. Preserve contents; do not replace files
  already open by a self-repairing job. Leave the shared macOS Logs directory's
  permissions alone. Linux continues using the journal.
- No new store, authentication change, service ordering or recovery mechanism.
  Tests use temporary homes and fake service-manager commands, checking the
  files at the bootstrap boundary. Direct output/filesystem evidence covers
  this synchronous boundary more directly than a state model; native launchd
  execution remains platform evidence in PR CI.

## Risks / Trade-offs

Existing logs may contain previously emitted tokens; reinstall restricts access
but preserves user logs. This change does not rotate credentials or rewrite
historical log content. POSIX mode assertions run on Unix; Windows does not
enforce Unix permission bits.
