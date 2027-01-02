## Design

World owns the result's single `owed` field: receiver agent ID, decision (`named` or `started-by`), captured recipient, batch identity and received time. Runtime/harness observations own occupant identity, current program, busy state and input admission. Existing spawn stamps own the default receiver evidence; World resolves them once when recording the result. Views display World publication only.

An existing outbox row of kind `wake` represents one receiver/batch. A new result joins its receiver's pending batch; once dispatch begins, later results form another batch. Receipt updates only results actually returned to the verified receiver. Read creates no wake. No unread owed result is removed to maintain the 1,000-result retention bound; excess protected records remain until received.

Wake states use the shared opaque effects runner: pending, claimed, dispatching, delivered, refused, uncertain and cancelled. A claim is not a send. Persist dispatching before native input. On restart release claims but preserve possible sends as uncertain, never replaying them automatically. A stale runtime incarnation cannot regain delivery authority. Unavailable, replaced or unsupported receivers retain results and publish their reason in Needs you. Busy agents and typed input defer safe dispatch. No connection fallback.

Reuse the answer dispatcher's checked native input path with a distinct wake driver and a constant prompt formatter reading only the unread count. Require the captured original agent and session as well as connection, generation and foreground checks; terminal address alone does not establish the receiver. Harness support follows existing adapters, with unavailable safe input reported explicitly. Herdr-core uses native idle/draft admission. Herdr TUI cannot establish draft preservation through its existing adapter, so its wakes are refused with that reason in Needs you; no screen heuristic invents authority.

## Verification assessment

This changes ordering, authority and recovery. Extend real SQLite and actual checked-delivery consumer tests to cover batches, receipt/read races, retention, restart in claimed/dispatching states, no replay, stale recipient/connection, busy/typing admission, both runtime paths and every registry harness. Extend World cross-view publication evidence for Needs you. These finite production-boundary tests complement existing effect-recovery and recipient models; an abstract model alone cannot establish native input or SQLite atomicity. Full verification acceptance remains PR CI and independent review; no expanded exactly-once or native execution claim.

## Scope

Only a new result creates a wake. No automatic choices, evaluation, launches or agent-to-agent message text. Named receivers require verified local callers; computers World cannot verify cannot claim that authority. Existing unaddressed results remain unchanged and historical results are never backfilled.
