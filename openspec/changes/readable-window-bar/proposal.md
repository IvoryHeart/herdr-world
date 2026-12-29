## Why

A wide agent window squeezed its agent's name to one letter: the view labels
showed beside the name, and the bar kept only a fixed 120px for an identity
that now also holds the pane switcher glyph (#1846). A Back to chat that had
moved to ⋯ could stay there beside labelled tabs. Town's City expenses
billboard wrapped and spilled its text past its frame at real lengths, and
when the top bar floated over Town its title and toggle opened under it.

## What Changes

- An agent window's name comes first in its bar: the view labels, then the
  tabs, Back to chat and Maximize give way before it shows less than its
  first ten characters and an ellipsis, or all of it when shorter.
- The views give way to Back to chat, never the reverse; on a phone's
  Terminal the pane switcher glyph gives way to it first.
- The City expenses billboard is as wide as its text, each line on one
  line, within the height the camera keeps for it.
- When the top bar floats over Town, the camera keeps its height clear at
  the top, so the billboard opens below it.

## Impact

- Code: `web/src/components/useInspectorBarFit.ts`,
  `WorkspaceInspectorHost.tsx`, `InspectorPaneMap.css`;
  `web/src/world/town/townExpenses.css`, `townHostRect.ts`,
  `TownCanvas.tsx`, `scene/townSceneCamera.ts`.
- Tests: `InspectorBarFit.browser.tsx` (window widths, skins, views, names,
  widening, narrowing and jumps, phone),
  `TownCityBillboard.browser.tsx` (real-length figures and every caveat),
  `townSceneCamera.test.ts` (a top bar over Town).
