# App view publication and desk commands

## Why
The desktop app must read and change World through herdr-world. It needs qualified desk moves on both runtimes and complete, private read projections without repeated process launches.

## What Changes
- Implement #1989 task 2.4 as agent move TARGET DESTINATION and pane move for terminals.
- Add held ls reads, relations, Desk columns, Board reads and two afforded actions.
- Centralize element definitions under shared/elements; keep the existing catalog work with #1971.

## Capabilities
### New Capabilities
None.
### Modified Capabilities
- world-model: private, versioned read projection and revision waits.
- world-surfaces/desk-attention: service-owned column routing.
- world-surfaces/town-moves: CLI entry and core placement.
- world-board-elements: shared definitions and Board read projection.

## Impact
No new stored data, runtime lifecycle actions, pairing or visual redesign. Existing sources, World commands, queues and history remain authoritative.
