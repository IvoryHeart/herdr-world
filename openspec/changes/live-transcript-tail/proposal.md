## Why

A busy agent's transcript grows past 100 MB. Reading, hashing and projecting the
whole file on every Chat, desk and quest read blocked the World service for
seconds, so browsers reconnected and Herdr dropped World's requests (#1668).

## What Changes

- A local plain JSONL transcript is read as it grows: an append reads only the
  new bytes, and a reset (new identity or a smaller file) reads it again.
- A long transcript keeps a bounded recent window parsed. Older records fold
  into a small summary that keeps the quest, artefacts, usage-limit stop,
  title, commands, statistics and token totals for the whole session.
- Chat's older-history loading ends at the start of that kept window. The raw
  export and the ATIF download still cover the whole session.
- Parsing yields to the event loop between chunks. A file that grows during a
  read is read up to its stat'ed size; the rest waits for the next read.
- One desk reader per page serves every view's quests, stops and artefacts.

No new persisted data: in-memory caches only.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `world-surfaces/chat`: older history of a long live transcript is bounded
  by the kept window.

## Impact

`server/src/agent/session-projection-cache.ts`, `session-tail.ts`, the resumable
quest, artefact, token and usage-stop folds, and `web/src/world/agentQuests.ts`.
Remote, `.zst` and Antigravity transcripts keep the whole-file read.
