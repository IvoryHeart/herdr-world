## Why

At night Town lights a room only while an agent in it is working or waiting
on you. Opening an idle agent from Town walks it to its desk, but its room
stays dark, so the agent you are looking at sits in the dark (#1521).

## What Changes

- At night a room is also lit while an agent you have open sits at a desk
  there. "Open" is World's open terminal and agent windows, the same state
  every view shows; Town keeps no copy of its own.
- That desk throws the agent's state colour, or a warm light when the agent
  is idle.
- The light comes on when the agent sits down and goes off when its window
  closes and it is idle, or when it stands up to leave. Lights switch
  without a fade, so calm and reduced motion need nothing extra.
- Town's Help line for the time of day mentions the rule.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/town`: the Town status light gains the open-window rule.

## Impact

Browser: `web/src/world/town/townLighting.ts`, `townRenderer.ts`,
`TownCanvas.tsx`, `scene/townSceneDiff.ts`, `townDiagnostics.ts` (each lit
room's light value), `town.help.ts` and `docs/HELP.md`. Tests:
`townLighting.test.ts` and the TownCanvas `extended-controls` browser case.
