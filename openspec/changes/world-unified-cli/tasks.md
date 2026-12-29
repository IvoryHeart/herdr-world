## 0. Design

- [x] 0.1 Write the grammar, tree, steps, wake rule and open questions (this change)
- [ ] 0.2 Owner answers the open questions in design.md; update this change to match

## 1. Agent verbs on every connected runtime

- [ ] 1.1 `server/src/features/agent/` feature folder with its own help; `ls agents` / `agent ls` and `runtime ls` from the published census, incomplete coverage reported
- [ ] 1.2 Name resolution: `kind:name[@host]` and `@me` to the canonical URI and back (host = connection label, never a hostname); ambiguity listing every match, incomplete-listing and renamed-name refusals (reuse #1389's tests)
- [ ] 1.3 `agent read` (visible screen only) and `agent wait` on runtime events with the `--until` words, 180 s default, exit 5; per-harness support marked in the guide
- [ ] 1.4 Exit 7 and `outcome: "uncertain"` in the shared reply shape
- [ ] 1.5 Second PR: `agent send` (history first, one attempt, plain-text prefix, refusals) and `agent start` through `world.launch` with the task in the start arguments, parent recorded
- [ ] 1.6 Every supported harness covered or marked not supported with the reason; tests with fake runtime ports for local, core and SSH connections
- [ ] 1.7 Close #1386, #1387 and #1389, #1507 when their replacements open

## 2. One verb list, new names, short help

- [ ] 2.1 Verb registry fields: group, synopsis, help text (`does`, `when`, example, one meaning line per flag and argument, replies), completion values, guide inclusion, owner-grant flag, old names with removal release
- [ ] 2.2 Help (`help`, `help VERB` = `VERB --help`, `help names|replies|grants|kinds`), completion, agent guide section and permission check read only the registry; registry test for reachability and missing meaning lines or examples
- [ ] 2.3 New names per the old-to-new map; `set`/`move` through `world.command`; remove `task-summary`, `stamp`, `spawned-by`, `agent-checkout` runtime writes
- [ ] 2.4 Phase-out for every old name and old address form (notice in R, exit 2 with the new command in R+1, gone in R+2); updater, install script and Homebrew scripts switched to the new names; test collecting their commands fails on an old name; `doctor` reports an out-of-date runtime or harness integration
- [ ] 2.5 Owner grants recorded as Needs you requests
- [ ] 2.6 World skill, crew program, `docs/agent-development.md` and `docs/DEPLOYMENT.md` switched to the new names in the same PR

## 3. Returns and the wake rule (needs the owner's storage approval, question 4)

- [ ] 3.1 Assignment record in `world.sqlite`, listed in `server/src/storage/catalog.ts`; recorded with the handover history entry
- [ ] 3.2 `result` matching (task, taker or observed launch of an uncertain start, not withdrawn); (task, reporter, status) repeat rule; each new occurrence its own ID, `unread` until acknowledged on its own; assignment state `uncertain`/`open`/`closed`/`withdrawn`
- [ ] 3.3 Wake intent in the outbox through answer delivery's checks; one pending wake per seat, settled when every covered occurrence is acknowledged, then the next wake for later occurrences; acknowledgement after output
- [ ] 3.4 Seat without a live holder: result in Needs you; seat hand-over releases one wake
- [ ] 3.5 Deliver button in Needs you and on the giver's desk, then the tick presses it under the same claim
- [ ] 3.6 Assignments and pending wakes in `world.snapshot` with a case in `server/src/world/world-cross-view.test.ts`; `why` first version
- [ ] 3.7 Extend `quint/effect-recovery.qnt` with the wake intent and seat hand-over
- [ ] 3.8 Pass test: three results while idle, `blocked` read then `done` wakes again, restart loses nothing, click and tick send once, a new holder gets what the old one missed

## Later (own changes)

- [ ] 4 Agents on computers without World (#1647's line), `agent wait --children`, Town master guide
- [ ] 5 Rules, crews and packs: `explain`, `press`, `pause`, `resume`, `pack`; crews as designed here: `crew start`, `agent start --seat`, `seat:CREW/SEAT` names and the refusals; the crew queue, retries, pacing and wake rule in World's tick, retiring the terminal-run crew loop; packs with rules and seats only (`pack check` refuses loops, timers and scripts); the three-part harness adapter (wake in, report out, launch guard) for every supported harness, each part's support in `shared/harnessRegistry.ts` and marked supported only after its isolated check, installed by `harness connect` (with a `world-harness-integration` delta)
- [ ] 6 World sync, then `ask --to` an agent in another World
