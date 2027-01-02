# Tasks

Design only in this PR. Implementation follows after the owner answers
[questions.md](questions.md). It builds on `world-agent-cli` (#1389, #1507,
#1508) and `world-agent-identity`.

## 1. Design

- [x] 1.1 Check hc 0.1.21 and 0.1.23 behavior with two isolated linked cores (parents, sends, reverse reach, exec, events, documents).
- [x] 1.2 Align names with draft-narvaneni-agent-uri-04 and list lessons for the draft.
- [x] 1.3 Write proposal, design, questions and spec deltas; `openspec validate --strict`.
- [x] 1.4 Owner answers Q1–Q13; record them and update this change (auto machine add, attachments, URI form).
- [x] 1.5 Revise for the data decision: step 1 stores nothing remotely (doorbell and collect); design full sync as step 2.
- [x] 1.6 Owner answers Q14–Q20; record them and update this change (draft text after implementation, no secret sync, configurable hold).

## 2. Names

- [ ] 2.1 World node ID (`w-`) as one fact; catalog entry.
- [ ] 2.2 URI parser, normalizer and equivalence per -04, with its examples as tests.
- [ ] 2.3 Pod address migration (unique → rewrite; otherwise keep, away).
- [ ] 2.4 CLI and snapshot accept and publish URIs; views show names only.

## 3. Route and launch

- [ ] 3.1 Capability record per core generation (`hello`, `rpc.discover`, `machine.list`); tested range `>=0.1.23 <0.2` in the adapter descriptor; `runtime ls` and Settings show it.
- [ ] 3.2 Relay selection by machine `id`; bound route on the agent record; refusals.
- [ ] 3.3 `herdr-world line` kept terminal `hwline-<node>` per relay core; recreated when missing; opening the line on each machine.
- [ ] 3.4 Adding a core connection links machines (`machine.add`), reuses an existing link, keeps failures visible with Link again; removal runs `machine.rm` only for machines World added.
- [ ] 3.5 `world.agent.start` with `--connection`, `--project`/`--cwd`, `--reason`; browser Start agent uses it; history pending → outcome; launch-label reconciliation.
- [ ] 3.6 Agent starts run as the caller's terminal; per-connection "Agents may start agents here" setting in `connections.json` (catalog).

## 4. Line

- [ ] 4.1 Line secret in the Vault; launch key derivation; never logged or shown.
- [ ] 4.2 CLI: `ask`/`result` on a remote agent hold signed entries in memory on a 0700 runtime socket, ring `HERDR_WORLD_LINE`, wait 5 s, then detach for the hold time from `HERDR_WORLD_LINE_HOLD`; nothing written to disk.
- [ ] 4.3 Line program: no echo, forwards doorbells (launch IDs, at most 64 held) to the World service.
- [ ] 4.4 `herdr-world line collect | ack | deliver | open`; peer-credential process ancestry on Linux and macOS.
- [ ] 4.5 World: coalesced collects per machine, five-check verification, record with acknowledged `seq` in one transaction, acknowledge.
- [ ] 4.6 Answers: deliver to the waiting command (exit 0/3), typed otherwise; attachments with `terminal.put`; pending on definite refusal; uncertain never replayed.
- [ ] 4.7 Collect triggers (doorbell, machine event, `missed`, reconnect, World start, owner opens); no timers.
- [ ] 4.8 Origin node on every new history entry and record (step 2 readiness).
- [ ] 4.9 Hold time setting `line.holdSeconds` (default 1 h, 5 min–24 h) in `settings.json` with a catalog entry, published in `world.snapshot`, changed through `world.command`, shown in Settings → Connections, passed to each launch as `HERDR_WORLD_LINE_HOLD`.

## 5. Projects

- [ ] 5.1 `prj` entities with `name`, `identity`, `location` facts; catalog entries and limits.
- [ ] 5.2 Discovery through guarded host helpers; remote normalization without credentials.
- [ ] 5.3 Resolution and its refusals for `--project`/`--cwd`.

## 6. Steering

- [ ] 6.1 `agent ls/read/send/wait` over bound routes; URI, home and project in `ls`.
- [ ] 6.2 World skill and Town master skill updates; deployment CLI table; capability notes.

## 7. Verification and try

- [ ] 7.1 Units listed in design section 13.
- [ ] 7.2 Native two-core suite in the herdr-core smoke (latest release).
- [ ] 7.3 Coverage mapping and model assessment; full verification gate in PR CI.
- [ ] 7.4 Owner try plan on a preview with Linux and Mac on the latest hc.
- [ ] 7.5 `UPSTREAM.md`: herdr-core compatible-with line for the tested range.
- [ ] 7.6 File upstream asks U1–U4 (Q12: yes).
- [ ] 7.7 After implementation: revisit the section 11 lessons and decide which become draft text (Q14).

## 8. Step 2: full sync (its own change)

- [ ] 8.1 New OpenSpec change `world-node-sync` from design section 9 and the answers to Q15–Q19 (secrets stay local).
- [ ] 8.2 Ledger entries with origin, sequence, HLC and signature; cursors per origin; catalog update.
- [ ] 8.3 Pairing in Add connection and Settings → Worlds; node keys in the Vault; `w-` node entities.
- [ ] 8.4 `herdr-world sync exchange` over `machine.exec`; doorbell from the peer; bounded batches.
- [ ] 8.5 Conflict rules, tombstones, merges and aliases; intents to the home for home-only facts.
- [ ] 8.6 Convergence property tests and a Quint model; full verification gate.
