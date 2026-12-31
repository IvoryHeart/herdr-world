# Explicit preview instance isolation

## Why

A preview started from a Herdr pane can inherit live socket paths that override
its synthetic session. Refusing contradictory startup settings prevents World
from connecting to the wrong runtime.
The agent CLI also guessed the default local World port when its own service
settings were absent; a preview command could reach another instance.

## What Changes

- Refuse startup when an explicit session conflicts with an effective inherited
  control or render socket; print one actionable diagnostic.
- Preserve explicit socket flag precedence and unnamed-session behavior.
- Clear pane variables in the preview recipe and check synthetic connections in
  both preview and isolated-kit recipes; test the kit's environment isolation.
- Refuse agent CLI requests when service settings are absent unless
  `HERDR_WORLD_URL` explicitly selects the loopback instance. Have the kit's
  `exec` environment supply its recorded World URL and data folder.

## Capabilities

### Modified Capabilities

- `runtime-federation`: explicit startup session and CLI instance isolation.

## Impact

Server startup socket resolution, shared agent CLI endpoint selection, focused
process/transport tests and contributor recipes.
No new persisted data or browser state.
