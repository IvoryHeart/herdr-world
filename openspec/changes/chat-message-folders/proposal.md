## Why

Older conversation messages lose the folder in which the harness wrote them.
Relative file links therefore open from the selected worktree root after an
agent changes folders or worktrees (#1565).

## What Changes

- Retain native transcript folder evidence on individual messages, including older pages.
- Resolve relative references to the exact recorded host path, even when the current selected worktree differs.
- Explain missing folder evidence without a misleading chooser, and never infer another host or checkout.

## Capabilities

### Modified Capabilities

- `world-surfaces/chat`: historical source references use their message's folder.

## Impact

Shared harness projection, History/conversation message fields, shared Markdown
navigation and message renderers. No new store, dependency or runtime write.
