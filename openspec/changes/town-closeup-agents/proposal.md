## Why

Town draws every agent as a 12 × 18 pixel character, scaled to 1.4 Town
pixels per character pixel. At the desk level and inside places that open in
place, the camera is close enough that each character pixel covers several
screen pixels, so agents look blocky and their faces, outfits and accessories
are hard to tell apart. The style guide section "Town art at every zoom"
(#1534) sets the direction: a close-up shows more detail, not bigger pixels.
This change applies it to agents, everywhere in Town.

## What Changes

- One **close-up agent**: the same character drawn at four art pixels per
  character pixel, with a face (eyes, brows, mouth, cheeks), the hair style,
  outfit details and accessories. It is drawn from the look Town's character
  already shows for the agent. No new appearance field, no new look rule and
  no uploaded art.
- It has every pose Town's character has today (stand, walk, sit, scratch,
  carry, slump), plus three poses for building insides: read, hold a letter
  and sleep. It faces front, back and to the side, like today's character.
- Town switches to it when the camera is close: at the desk level once one
  Town pixel covers two or more screen pixels, inside places that open in
  place, and in agent portraits (peeks, reception entries, the Inspector
  header, profile editors and Apartments resident cards). Farther zooms keep
  today's character.
- At rest, close-ups settle where one art pixel covers a whole number of
  Town's canvas pixels; between levels the art is smoothed as it shrinks.
- Frames are generated in the browser and cached per look, pose, direction,
  frame and blink, within the frame and web asset budgets. Reduced and calm
  motion hold still what they hold still today.
- Building exteriors and today's far-zoom Town art do not change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/appearance`: adds the close-up agent drawn from the
  agent's resolved look.
- `world-surfaces/town`: adds where and when Town uses it.

## Impact

Browser only. Character art in `web/src/world/town/townSprites.ts` (a
close-up painter beside `townCharacter`), the places Town draws agents
(`townRenderer.ts`, `townRendererActors.ts`, `townRendererDrag.ts`,
`TownBusLayer.tsx`), portraits (`townPortrait`, `ProfileSprite.tsx`,
`TownPeek.tsx`, `TownReceptionEntry.tsx`, `WorldInspectorConversation.tsx`,
the Apartments resident card) and building insides as they are built. No
service, RPC, storage or appearance-record change. Design only in this
change; building follows approval.
