## Decisions

Feature `cli.ts` modules export typed declaration arrays through `cli.gen.ts`.
Client commands retain their own parsers, output and exit codes. Explicit anchors
preserve help, completion and endpoint ordering; collisions and unresolved anchors fail.
The CLI index is separate from server registration, avoiding eager service creation.

Endpoint handlers receive the admitted actor, parameters, a typed lazy API getter
and the request's recheck. Verb declarations still belong to the feature registry;
the slot grants no policy bypass. API lookup rechecks admission, and handlers pass
the same recheck to feature APIs before new effects. Startup and stop order stay intact.

## Evidence

Pre-change help/inventory snapshots, generated-index source-free compilation,
router stream/exit checks and admission/revocation controls cover the finite wiring
rules. Existing policy consumers remain authoritative; CI runs the full verification
gate. No runtime or storage state machine changes require a new Quint model.
