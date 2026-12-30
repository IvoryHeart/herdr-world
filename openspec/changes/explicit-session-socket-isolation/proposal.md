# Explicit startup session isolation

## Why

A preview started from a Herdr pane can inherit live socket paths that override
its synthetic session. Refusing contradictory startup settings prevents World
from connecting to the wrong runtime.

## What Changes

- Refuse startup when an explicit session conflicts with an effective inherited
  control or render socket; print one actionable diagnostic.
- Preserve explicit socket flag precedence and unnamed-session behavior.
- Clear pane variables in the preview recipe and check synthetic connections in
  both preview and isolated-kit recipes; test the kit's environment isolation.

## Capabilities

### Modified Capabilities

- `runtime-federation`: explicit startup session isolation.

## Impact

Server startup socket resolution, focused process tests and contributor recipes.
No new persisted data or browser state.
