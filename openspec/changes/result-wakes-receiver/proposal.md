## Why

Results arriving after their requesting agent goes idle are retained but never wake it. World should wake only the agent owed a new result, without choosing or starting work.

## What Changes

- Bind results to an optional named receiver, otherwise the sender's existing started-by stamp; refuse self-receivers and unverified named senders.
- Coalesce unread results into a durable, reference-only wake in the existing outbox, using checked answer delivery and a fixed World-authored line.
- Add verified `result ls --owed` receipt and protect unread owed results from retention.
- Publish result delivery failures in Needs you on every surface, and document CLI and installed skill usage.

## Capabilities

### Modified Capabilities

- `ask-answer-delivery`: result receiver ownership, guarded wakes, receipt and recovery.

## Impact

Existing results JSON and outbox only; storage catalog, agent CLI, answer delivery adapters, World publication and Needs you consumers. No new data table/file, task scheduling, agent messages or remote caller authority. Assess ordering/recovery against ask-answer-delivery and effect-recovery verification contracts with real SQLite and adapter consumers.
