## Context

The existing Bin owns reversible in-memory holding and a scheduled bus; its closer records durable, generation-fenced intents before runtime closes. Browser holding still used separate bin reads and legacy add/restore RPCs. The CLI has a common World transport, but no agent bin verbs.

## Decisions

- Add `binned` to pane World commands, using boolean strings for compare-and-set. The existing bin admission rechecks exact terminal, tab, room, generation, pins and core confirmation. Legacy add/restore endpoints delegate to the same command for compatibility.
- Keep the existing registry and closer. Holding is committed in memory and settles as stored; history goes into the existing ledger_changes table. Restart semantics and eventual Apartments retirement do not change.
- Publish bin state beside topology. The browser Bin's presentation adapter reads the shared replica; its read time is only animation presentation. No view derives holding or writes a runtime.
- Resolve each CLI target from a fresh World publication, check caller/open-question safeguards, then submit through the existing caller-attributed command history entry point. Continue per target and return a structured result for JSON callers.
- Preserve core cascade authority: automatically confirm only the named root when no descendants end with it. Otherwise require the web Bin's existing explicit confirmation. Force overrides only caller/open-question safeguards.

## Verification

Focused command tests cover guards, stale/unknown identities, exact runtime admission, all registered harnesses and an unknown harness, per-target output and history. The cross-view test exercises service publication, browser replicas and CLI listing. Existing bus/closer tests retain journey, durable close, recovery and Apartments behavior; no state transition in that closer changes, so a new Quint model adds no evidence. Full verification remains in PR CI.
