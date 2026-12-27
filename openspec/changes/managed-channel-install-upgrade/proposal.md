## Why

A successful npm upgrade can leave the managed service serving the previous release. The owner requires Linux and macOS installation channels to leave World running the installed version, including fresh installs.

## What Changes

- Standalone and global npm installation set up World's user service by default; `HERDR_WORLD_NO_SERVICE=1` keeps service management manual.
- The documented Homebrew install command runs service setup in the user's terminal after `brew install`. Bare Homebrew installation prints that command in its caveats.
- Running upgrades hand off only the service owned by the same installation, preserving configuration and data. Homebrew upgrades retain their existing sandboxed handoff and use `HOMEBREW_HERDR_WORLD_NO_SERVICE=1` for the service opt-out.
- Native channel contracts check authenticated served versions after fresh installation and running upgrades.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `distribution-boundaries`: managed installation and package upgrade lifecycle.

## Impact

Installers, npm staging, service admission, formula caveats, deployment guidance and disposable Linux/macOS channel acceptance. No new storage or external runtime ownership.
