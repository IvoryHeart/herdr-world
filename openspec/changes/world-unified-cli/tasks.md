## 0. Design

- [x] 0.1 Write the grammar, tree, steps, wake rule and open questions (this change)
- [ ] 0.2 Owner answers the open questions in design.md; update this change to match

## 1. Agent verbs on every connected runtime

- [ ] 1.1 `server/src/features/agent/` feature folder with its own help; `ls agents` / `agent ls` and `runtime ls` from the published census, incomplete coverage reported
- [ ] 1.2 Address resolution: agent URI, `me`, unique names, typed prefixes; ambiguity and incomplete-listing refusals (reuse #1389's tests)
- [ ] 1.3 `agent read` (visible screen only) and `agent wait` on runtime events with the `--until` words, 180 s default, exit 5; per-harness support marked in the guide
- [ ] 1.4 Exit 7 and `outcome: "uncertain"` in the shared reply shape
- [ ] 1.5 Second PR: `agent send` (history first, one attempt, plain-text prefix, refusals) and `agent start` through `world.launch` with the task in the start arguments, parent recorded
- [ ] 1.6 Every supported harness covered or marked not supported with the reason; tests with fake runtime ports for local, core and SSH connections
- [ ] 1.7 Close #1386, #1387 and #1389, #1507 when their replacements open

## 2. One verb list, new names, short help

- [ ] 2.1 Verb registry fields: group, synopsis, short help, completion values, guide inclusion, owner-grant flag, old names with removal release
- [ ] 2.2 Help, completion, agent guide section and permission check read only the registry; registry reachability test
- [ ] 2.3 New names per the old-to-new map; `set`/`move` through `world.command`; remove `task-summary`, `stamp`, `spawned-by`, `agent-checkout` runtime writes
- [ ] 2.4 Phase-out notices for typed old names; program-called names kept hidden; test collecting names from the installers and updater
- [ ] 2.5 Owner grants recorded as Needs you requests
- [ ] 2.6 World skill, crew program, `docs/agent-development.md` and `docs/DEPLOYMENT.md` switched to the new names in the same PR

## 3. Returns and the wake rule (needs the owner's storage approval, question 4)

- [ ] 3.1 Assignment record in `world.sqlite`, listed in `server/src/storage/catalog.ts`; recorded with the handover history entry
- [ ] 3.2 `result` links to the open assignment; (task, reporter) duplicate rule
- [ ] 3.3 Wake intent in the outbox through answer delivery's checks; one pending wake per seat; acknowledgement after output
- [ ] 3.4 Seat without a live holder: result in Needs you; seat hand-over releases one wake
- [ ] 3.5 Deliver button in Needs you and on the giver's desk, then the tick presses it under the same claim
- [ ] 3.6 Assignments and pending wakes in `world.snapshot` with a case in `server/src/world/world-cross-view.test.ts`; `why` first version
- [ ] 3.7 Extend `quint/effect-recovery.qnt` with the wake intent and seat hand-over
- [ ] 3.8 Pass test: three results while idle, restart loses nothing, click and tick send once, a new holder gets what the old one missed

## Later (own changes)

- [ ] 4 Agents on computers without World (#1647's line), `agent wait --children`, Town master guide
- [ ] 5 Rules, crews and packs: `explain`, `press`, `pause`, `resume`, `crew start`, `agent start --seat`, `pack`
- [ ] 6 World sync, then `ask --to` an agent in another World
