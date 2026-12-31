# World CLI agent operations tasks

## 1. Record the owner principle first

- [x] 1.1 Record the principle, common query path, thing actions, first-class
  questions, rm/restore lifecycle, runtime adapter boundary, skill wording,
  guide coverage and cross-view scenarios; verify strict OpenSpec validation
  and feature-map tests against the owner's revised CLI shape.
- [ ] 1.2 Deliver the spec-first change for review and owner testing in `next`;
  verify the reviewed integration base before refreshing dependent code.

## 2. Refresh the discovery, steering and Town master prerequisites

- [ ] 2.1 Refresh #1389 against this contract and the integration base: common
  `get` queries with `ls`/`show` conveniences, snapshot census and output reads,
  connection/generation-qualified targets, runtime capabilities
  and explicit refusals; verify focused CLI/resolver/adapter tests and update
  adapter and CLI capability notes with actual code paths.
- [ ] 2.2 Refresh #1507: send/wait/start through World's admitted command/read
  boundaries, no raw native mutation dispatch, registry-driven harness support,
  caller-parent grouping and history; verify policy, retirement, uncertainty,
  clock-driven wait and cross-view launch cases and update affected notes.
- [ ] 2.3 Refresh #1508's managed Town master skill without changing role
  authority; verify bundle install/update/removal and verified-seat tests and
  update integration and Town master notes.
- [ ] 2.4 Complete agent move/rename/close on existing World lifecycle commands;
  verify focused parser, stale-target, history and cross-view rename/placement
  cases and document the command forms and affected paths in capability notes.
- [ ] 2.5 Publish retained questions and their captured asker association from
  the existing asks store; implement independent queries and agent question
  references, plus `question answer` through existing World authority. Verify
  query/alias equivalence, answered/unplaced questions, move/removal/address
  reuse, no acknowledgement on read, self-answer refusal and cross-view
  publication; update ask-answer-delivery and World model notes with code paths.
- [ ] 2.6 Reconcile verification owners and consumer mappings for these refreshed
  boundaries; run changed model cases locally and require full PR CI verification
  where adapters, models or coverage owners change. Verify each stage is available
  in `next` for owner testing before dependent work proceeds.

## 3. Deliver remove and restore through World (#1970)

- [ ] 3.1 Build `agent rm`/`agent restore` on the refreshed verbs and browser World Bin path;
  verify both runtime adapters, batch Done / Not done results, self/open-question
  guards and force behavior, room-versus-agent action targeting, and update
  Bin/CLI capability notes. Replace the pending bin/unbin spellings together.
- [ ] 3.2 Extend the CLI-driven cross-view test for rm/restore: one revision,
  identical agent/resident membership in Town, Board, Desk and CLI, history and
  the published transition driving the existing bus journey. Verify `next`
  contains this stage for the owner's test.

## 4. Make World the first skill agents discover

- [ ] 4.1 Change World skill body and installed description to prefer World for
  the common query path, questions, thing actions and rm/restore, including
  panes, tabs, rooms and runtimes; bump its managed version
  and verify supported-harness and shared-folder integration tests.
- [ ] 4.2 Add the top-level AI-agent pointer to the installed skill and `--skill`;
  verify help/skill snapshots without a service and update CLI/integration notes.
- [ ] 4.3 Replace routine native operations in Town master and public FirstMate
  guidance with tested World commands. For each remaining gap record the exact
  operation, issue and reason; verify every example against the implemented CLI
  contract and preserve existing role/owner restrictions.

## 5. Check guide coverage and complete acceptance

- [ ] 5.1 Add the guide operation coverage check against actual CLI/service
  handlers and operation-specific gaps. Verify negative controls for an
  unrecorded native close, an uncovered operation, a missing World handler
  and superseded read/bin/unbin guidance;
  update capability notes with the check's actual path and invocation.
- [ ] 5.2 Run the focused cross-view acceptance through the actual CLI for
  rename and rm/restore on synthetic runtime fixtures, proving one revision and
  epoch fencing; require the mapped broader verification in PR CI.
- [ ] 5.3 Complete scoped tests and mandatory quick/static/privacy checks, deliver
  ready PRs and record remaining owner acceptance honestly. Verify each ordered
  stage is available in `next`; report outstanding implementation and acceptance.

## Workflow follow-up

- Synchronize and archive only the delivered requirements through reviewed
  archive PRs after implementation and acceptance; unfinished tasks remain active.
