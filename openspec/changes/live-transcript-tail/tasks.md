## 1. Live transcript reads

- [x] 1.1 Append-aware reads of local JSONL transcripts with head and read-end probes, chunked parsing with yields, and reset on a new identity or a smaller file.
- [x] 1.2 Bounded kept window with a folded summary for quest, artefacts, usage-limit stop, title, commands, statistics and tokens.
- [x] 1.3 Live tails in a memory budget; a tail being read is never evicted by another session's read.
- [x] 1.4 One desk reader per page; a pane's transition is asked about even when it returns to its last-read state within the gap.

## 2. Evidence

- [x] 2.1 Unit tests in `server/src/agent/session-tail.test.ts` and `web/src/world/agentQuests.test.ts`.
- [x] 2.2 Capability notes for Chat, artefacts and storage.
