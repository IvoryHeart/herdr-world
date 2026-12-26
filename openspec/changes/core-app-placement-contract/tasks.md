## 1. Design PR (#1436)

- [x] 1.1 Verify pinned app skill/schema/adoption/naming and core document RPC/event sources; cite them in capability design and notes.
- [x] 1.2 Reconcile the owner decision, conflict/migration design and pending delta; remove superseded implementation from this candidate and preserve the stacked base.
- [x] 1.3 Validate OpenSpec/docs and quick typecheck, and prepare the design-only candidate; record exact PR-body, stacked size and privacy handoff checks in the PR.

## 2. Read path PR (after design)

- [x] 2.1 Observe herdr-app on the original connection/generation; test local doc events (including the promise-finalization boundary), missed cuts, overtaken replies, reconnects and unavailable layouts, including explicit null known fields after a good read.
- [x] 2.2 Project real document spaces/tabs/names into the shared World object with folder fallback, never where; test nested/floating/unknown content, linked references and native Windows drive/UNC folder identity across consumers, saved rooms and launch folders.
- [x] 2.3 Correct label-room fixtures and stage unsupported edits honestly; run affected units, typecheck and the required coverage gate.
- [ ] 2.4 Capture Town/Board before/after and compare actual phone Spaces for this machine; record rendering limits and keep Q8 open until observed.

## 3. Write path PR (after reads)

- [x] 3.1 Implement raw-JSON create/adopt/move/rename intents with keep:true and versioned doc.set; test unknown-field preservation and foreign space/tab protection.
- [x] 3.2 Reapply only definite conflicts after rereading; test changed targets, concurrent editors, deadline exhaustion, retired leases and ambiguous writes without replay.
- [x] 3.3 Migrate legacy rooms and the Crew bootstrap idempotently, preserving app membership; update existing storage schema/catalog and test crash/reconnect and reference remapping.
- [x] 3.4 On an isolated core, launch/adopt two tabs in one space and read back document, labels and keep; test external edits without World HTTP servers or owner-runtime mutation.
- [x] 3.5 Update Q52 consumers/assessment and model or adapter as warranted; pass the full verification gate and affected units/typecheck.
- [x] 3.6 Provide conflict/migration preview fixtures and exact owner clicks (capability notes).
- [x] 3.8 Never write on connect or read: migration is an explicit per-core owner action; captions only on adopted terminals, never replacing `where` or writing a placeholder name; unnamed spaces keep their folder. Test a real-core connect and an app-owned layout with no write.
- [x] 3.9 Keep the document current on observed terminal changes only: remove removed terminals' panes and emptied tabs, adopt a new terminal labelled for a missing space; explain an empty desk tap. Test removal, a `herdr.space=crew` arrival and the tap.
- [x] 3.10 A desk started in a core room joins it (#1841): a view's **Terminal** is placed and kept; a launch into a folder or unplaced room makes one space with its residents. Test both through the snapshot into Town, and an editor placing a resident meanwhile.
- [ ] 3.7 Authorized owner/dispatcher: capture same-machine Town/Board/actual-phone before/after, closing Q8 only with desktop/phone agreement. Crew cannot perform this acceptance.
