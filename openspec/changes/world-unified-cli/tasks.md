## 0. Design

- [x] 0.1 Write the grammar, names, tree, steps 1 and 2, later extensions and open questions (this change)
- [x] 0.2 Owner answers the open questions (12-29); this change updated to match

## 1. Agent verbs on every connected runtime

- [ ] 1.1 `server/src/features/agent/` feature folder with its own help; `ls agents` / `agent ls` and `runtime ls` from the published census, incomplete coverage reported
- [ ] 1.2 Name resolution: `kind:name[@host]` and `@me` to each kind's canonical locator and back (agent URI for agents, the source's own locator otherwise; host = connection label, never a hostname); locators accepted as input; ambiguity listing every match, incomplete-listing and renamed-name refusals (reuse #1389's tests); test that local-only locators never reach published snapshots, shared logs or outgoing payloads
- [ ] 1.3 `agent read` (visible screen only) and `agent wait` on runtime events with the `--until` words, 180 s default, exit 5; per-harness support marked in the guide
- [ ] 1.4 Exit 7 and `outcome: "uncertain"` in the shared reply shape
- [ ] 1.5 Second PR: `agent send` (history first, one attempt, plain-text prefix, refusals) and `agent start` through `world.launch` with the task in the start arguments, parent recorded
- [ ] 1.6 Same PR: `ask --to AGENT` on any connected host: ask recorded as today, question delivered once through `agent send`'s checked delivery, only that agent or the owner may answer, exit 6 when undeliverable, exit 7 on a lost reply, exit 3 for an unconnected host; Needs you names the agent; ask-answer-delivery notes updated
- [ ] 1.7 Every supported harness covered or marked not supported with the reason; tests with fake runtime ports for local, core and SSH connections
- [ ] 1.8 Close #1386, #1387 and #1389, #1507 when their replacements open

## 2. One verb list, new names, short help

- [ ] 2.1 Verb registry fields: group, synopsis, help text (`does`, `when`, example, one meaning line per flag and argument, replies), completion values, guide inclusion, old names with removal release
- [ ] 2.2 Help (`help`, `help VERB` = `VERB --help`, `help names|replies|kinds`), completion, agent guide section and permission check read only the registry; registry test for reachability and missing meaning lines or examples
- [ ] 2.3 New names per the old-to-new map; `set`/`move` through `world.command`; remove `task-summary`, `stamp`, `spawned-by`, `agent-checkout` runtime writes; `ask` and `result` behaviour unchanged
- [ ] 2.4 Phase-out for every old name and old address form (notice in R, exit 2 with the new command in R+1, gone in R+2); updater, install script and Homebrew scripts switched to the new names; test collecting their commands fails on an old name; `doctor` reports an out-of-date runtime or harness integration
- [ ] 2.5 World skill, crew dispatcher scripts, `docs/agent-development.md` and `docs/DEPLOYMENT.md` switched to the new names in the same PR

## Later: extensions (own changes, after the CLI)

- [ ] Agents on computers without World (#1647's line), `agent wait --children`, Town master guide
- [ ] Returns and the wake rule
- [ ] Crews, seats and owner grants
- [ ] Packs and rules
- [ ] Harness adapters (wake in, report out, launch guard)
- [ ] World sync (deferred, owner 12-29), then `ask --to` an agent in a World this one is not connected to
