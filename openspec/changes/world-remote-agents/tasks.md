# Tasks

Design only in this PR. Implementation follows after the owner answers
[questions.md](questions.md). It builds on `world-agent-cli` (#1389, #1507,
#1508) and `world-agent-identity`.

## 1. Design

- [x] 1.1 Check hc 0.1.21 and 0.1.23 behavior with two isolated linked cores (parents, sends, events, documents).
- [x] 1.2 Align names with draft-narvaneni-agent-uri-04 and list lessons for the draft.
- [x] 1.3 Write proposal, design, questions and spec deltas; `openspec validate --strict`.
- [ ] 1.4 Owner answers Q1–Q14; update this change where they differ.

## 2. Names

- [ ] 2.1 World node ID (`w-`) as one fact; catalog entry.
- [ ] 2.2 URI parser, normalizer and equivalence per -04, with its examples as tests.
- [ ] 2.3 Pod address migration (unique → rewrite; otherwise keep, away).
- [ ] 2.4 CLI and snapshot accept and publish URIs; views show names only.

## 3. Route and launch

- [ ] 3.1 Capability record per core generation (`hello`, `rpc.discover`, `machine.list`); tested range in the adapter descriptor; `runtime ls` and Settings show it.
- [ ] 3.2 Relay selection by machine `id`; bound route on the agent record; refusals.
- [ ] 3.3 `herdr-world line` kept terminal per relay core; recreated when missing.
- [ ] 3.4 `world.agent.start` with `--connection`, `--project`/`--cwd`, `--reason`; browser Start agent uses it; history pending → outcome; launch-label reconciliation.
- [ ] 3.5 Agent starts run as the caller's terminal; per-connection "Agents may start agents here" setting in `connections.json` (catalog).

## 4. Line

- [ ] 4.1 Line secret in the Vault; launch key derivation; never logged or shown.
- [ ] 4.2 CLI: `ask`/`result` on a remote agent write `out` entries (CAS, bounds) and wait for `in` acknowledgement locally.
- [ ] 4.3 World: document subscription on each relay, five-check verification, record, acknowledge.
- [ ] 4.4 Answers: `in` for waiting asks, typed send otherwise; pending on definite refusal; uncertain never replayed; attachments refused.
- [ ] 4.5 Recovery triggers (machine event, `missed`, reconnect, owner opens); no timers.
- [ ] 4.6 Delete both documents when a launch closes; catalog entries for both.

## 5. Projects

- [ ] 5.1 `prj` entities with `name`, `identity`, `location` facts; catalog entries and limits.
- [ ] 5.2 Discovery through guarded host helpers; remote normalization without credentials.
- [ ] 5.3 Resolution and its refusals for `--project`/`--cwd`.

## 6. Steering

- [ ] 6.1 `agent ls/read/send/wait` over bound routes; URI, home and project in `ls`.
- [ ] 6.2 World skill and Town master skill updates; deployment CLI table; capability notes.

## 7. Verification and try

- [ ] 7.1 Units listed in design section 12.
- [ ] 7.2 Native two-core suite in the herdr-core smoke (latest release).
- [ ] 7.3 Coverage mapping and model assessment; full verification gate in PR CI.
- [ ] 7.4 Owner try plan on a preview with Linux and Mac on the latest hc.
- [ ] 7.5 `UPSTREAM.md`: herdr-core compatible-with line for the tested range.
- [ ] 7.6 File upstream asks U1–U3 if the owner agrees (Q12).
