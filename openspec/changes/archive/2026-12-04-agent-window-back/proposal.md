## Why

In an agent window, Back from Files, Changes, Commits or Terminal skipped Chat:
on a phone it closed the whole window, and on a desktop the browser's Back left
the view. Only the old Details panel had a way back to Chat, so each inner view
behaved differently.

## What Changes

- Every inner view of an agent window (Terminal, Changes, Files, Commits) shows
  one **‹ Back to chat** control at the start of the window's bar, in place of
  the window's Back; the window keeps its Close.
- The browser's Back and a phone's Back return an inner view to Chat first; the
  next Back closes the window, and the view stays where it was.
- On a desktop the browser's Back also closes the newest shown window once it
  is on Chat, instead of leaving the view with the window still open.
- One mechanism serves every inner view: the shared system Back stack
  (`web/src/systemBack.ts`), which a layer may now also use on a desktop.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/inspector`: an agent window's inner views step back to Chat
  before Back closes the window.

## Impact

- `web/src/systemBack.ts` accepts a `desktop` option for a layer.
- `web/src/components/InspectorWindowBack.tsx` (new) holds both Back layers of
  an agent window and its **Back to chat** control;
  `web/src/components/WorkspaceInspectorHost.tsx` uses it in the window's bar.
- Tests: `web/src/systemBack.test.ts`,
  `web/src/world/SharedViewCreation.browser.tsx`.
