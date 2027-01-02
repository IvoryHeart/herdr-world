# World command grammar and agent operations tasks

## 1. Record the owner principle first

- [x] 1.1 Record the principle, shared kind-first grammar/query/property path,
  pane/agent distinction, channel authority, recoverable rm/restore, runtime
  adapters, palette, skill wording, guide coverage and cross-view scenarios;
  verify strict OpenSpec validation and feature-map tests.
- [ ] 1.2 Deliver the spec-first change for review and owner testing in `next`;
  verify the reviewed integration base before dependent implementation.

## 2. Refresh discovery, steering and Town master prerequisites

- [ ] 2.1 Refresh #1389: one service parser/executor and published kind/action/
  property catalog, kind-first queries, source-qualified targets, pane output,
  runtime capabilities, generic properties and refusals. Verify quoting,
  duplicate names, stale/offline targets, empty panes, headless/foreign actors
  and new-kind help/completion; update model/adapter/CLI notes with actual paths.
- [ ] 2.2 Refresh #1507: send/wait/start through World, typed pane operations,
  registry-driven harness support, caller-parent grouping and history. Verify
  unsupported/no-fallback, uncertain/no-replay, injected waits and cross-view
  launch with both runtime adapters; update the affected notes.
- [ ] 2.3 Refresh #1508's managed Town master skill in harness integration;
  verify install/update/removal and verified-seat tests. Keep the scripted
  greeting separate; update integration and Town master navigation notes.
- [ ] 2.4 Implement move, generic property set (including name and appearance),
  agent work close and pane close through World. Refuse nonempty room removal
  before native dispatch. Verify property schemas, target qualification,
  occupant retirement, history and cross-view name/placement; update notes.
- [ ] 2.5 Publish retained questions and stable asker links from the asks store;
  query independently and through their agent. Reuse answer/withdraw/acknowledge
  handlers under question actions. Verify move/Bin/address reuse, saved answers,
  query-only reads, self-answer refusal and original-recipient guards; update
  ask-answer-delivery and World model notes with actual paths.
- [ ] 2.6 Derive caller evidence from transport: verified pane/process, signed-in
  owner device or unverified. Require exact-command device approval for owner-only
  terminal actions. Verify spoofed from/role/locator, pane-less unverified callers,
  stale approval and direct owner palette authority; update authority docs/models
  and verification consumers where new states require them.
- [ ] 2.7 Wire Cmd+K to the same service text command call without a browser
  parser. Render catalog completion/help, clickable list/entity/file results
  (#1988) and plain text. Verify non-kind search, invalid known-kind verbs,
  typing without effects, quoted text, stale result navigation and transport
  equivalence; update shell-navigation notes and focused browser acceptance.
- [ ] 2.8 Inventory and migrate all released grammar consumers in one breaking
  release, including ask actions, root get, feature/property commands and old
  agent spellings. Centralize the executable constant and exit mapping. Verify
  migration examples, no legacy advertisements, every exit outcome and stored
  question/history continuity; update CLI and harness guidance together.
- [ ] 2.9 Reconcile verification owners and consumer mappings; run changed model
  cases locally and require full PR CI verification for changed owners/adapters.
  Verify each reviewed prerequisite stage reaches `next` before dependent work.

## 3. Deliver remove and restore through World (#1970)

- [ ] 3.1 Implement rm/restore using the browser World Bin path and both runtime
  adapters. Permit any verified agent to Bin any agent, including self and
  open-question askers, without role/owner/force gates. Verify unverified refusal,
  retained questions/residents, qualification and batch Done / Not done;
  update Bin/CLI notes and authority/recovery model cases as needed.
- [ ] 3.2 Extend CLI cross-view acceptance for rm/restore: one revision, identical
  resident membership in Town/Board/Desk/CLI, history and published bus transition.
  Verify this reviewed stage reaches `next` for the owner's test.

## 4. Make World the first skill agents discover

- [ ] 4.1 Update World skill body/description for kind-first operations, generic
  properties, questions, separate panes/agents and channel authority; prefer
  World over runtime CLIs and bump the managed version. Verify all supported
  harness/shared-folder lifecycle tests; update integration notes.
- [ ] 4.2 Add the top-level AI-agent pointer and --skill without a service; derive
  connected help from the same World catalog as palette completion. Verify
  offline and connected help fixtures; update CLI/integration notes.
- [ ] 4.3 Migrate Town master and public FirstMate guides to implemented World
  grammar. Record each remaining exact gap with an issue/reason; verify examples,
  published capabilities and channel/role policy; document public source paths.

## 5. Check guide coverage and complete acceptance

- [ ] 5.1 Check actual guide operations against catalog/service handlers and
  exact recorded gaps. Verify negative controls for native close, omitted
  operations, missing handlers and superseded grammar/identity claims; update
  harness integration notes with the check path and invocation.
- [ ] 5.2 Run focused CLI cross-view set-name and rm/restore acceptance using
  synthetic runtimes; prove history/epoch fencing and shared palette/service
  outcomes. Require mapped broader verification in PR CI.
- [ ] 5.3 Complete scoped checks, deliver ready PRs and record owner acceptance
  honestly. Verify each ordered stage is available in `next`; keep unfinished
  implementation and acceptance explicit.

## Workflow follow-up

- Synchronize/archive only delivered requirements through reviewed archive PRs;
  unfinished requirements remain active. Only maintainers merge stages to `next`.
