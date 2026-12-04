## Why

Agent links may reference another worktree or repository on the same host. Opening them must not require the owner to switch spaces or lose the requested line.

## What Changes

- Route Chat, Ranger and terminal file references through the originating connection and generation into Inspector Files.
- Reuse existing host filesystem read authority for explicit absolute references; preserve checkout confinement for relative paths.
- Show the actual file repository/worktree and a missing-file path with Copy.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/inspector`: host-local source link navigation and failure presentation.

## Impact

Shared file preview, source-link admission, Ranger source navigation and terminal line intent; no new stores or host read grants. Synthetic core filesystem and desktop/phone browser evidence. Preview supplied by dispatcher.
