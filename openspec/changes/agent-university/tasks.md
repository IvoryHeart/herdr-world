## 1. Design (this change)

- [x] 1.1 Proposal, design, requirement deltas and screens in `openspec/changes/agent-university/`.
- [x] 1.2 Open questions answered on 2026-11-29: teaching a skill ships (D12); profiles name only servers the harness already has (D6, Security).
- [x] 1.3 Design approved.

## 2. Colleges and launch (after approval and the World storage design)

- [x] 2.1 Check each supported cell of the D6 table with that harness's pinned version in isolation, and record the result in `world-harness-integration`; a failed check makes the cell planned.
- [x] 2.2 Per-harness skill readers replacing the flat `discoverSkills` list (D5); verify shared folders appear in each college that reads them.
- [x] 2.3 MCP readers for Claude (its files read through the host's runtime: herdr-core's `file.read`, or plain commands over a Herdr TUI connection's SSH; parsed by World) and Codex (`codex mcp list --json`); verify that no command, argument, environment value, header or URL is published, and that a host with neither Bun nor Node is read.
- [x] 2.4 `mcp_servers` in the profile body with its bound and validation in `shared/agentProfile.ts`; list it in `server/src/storage/catalog.ts`.
- [x] 2.5 Claude attachment: skills in the inline definition, servers through the host-side per-launch file (D7) with its modes, deletion and sweep; verify with a fake harness that only the named servers are given and the user's files are unchanged.
- [x] 2.6 Codex attachment: `skills.config` and `mcp_servers` overrides; verify with a fake harness.
- [x] 2.7 Pi and omp skills-only launch mappings; remove "Use these skills when they apply" for every harness.
- [x] 2.8 Refusal before start for missing items, sign-in, approval and unattachable names, with next steps.
- [x] 2.9 Each host's harnesses in `world.snapshot` and `herdr-world harnesses`; add them to the cross-view test. Service, CLI and messages say harness; the University names them colleges.
- [ ] 2.10 Launch receipt, once the storage design approves it; until then the "may have changed" note on the window and Inspector. (The note ships; the receipt waits for storage approval.)
- [x] 2.11 Teach a skill as a World command recorded in `ledger_changes`; verify no overwrite, no link copied, no offer between shared folders, and planned for omp and muse. Since 2026-12-05 the Library manages a college's skills and servers per agent (D4) and offers one **Copy to…** chooser on each skill (every other published harness, choosable only where World would copy it), refusing a skill that is or holds a link, through each host's runtime (D12).
- [x] 2.12 A start never fails because a host's harness files cannot be read: it starts without the profile's skills and servers, with a note; the ordinary New agent start never reads them.

## 3. Town

- [x] 3.0 Shared *Places that open in place* mechanics, built once for every place.
- [x] 3.0a An open place stays open until closed (#1665): no fold on zoom, no close on pan or a press around it; Close (×) in the path for every place.
- [x] 3.1 The University lot in the civic row between the town center and the library, wide and narrow (D2), with its sign and keyboard target; verify nothing but the library and observatory moves.
- [x] 3.2 The Hiring hall and hire card: agents, name-tag actions, warnings, refusal, paging, empty hall and the 64-profile limit.
- [x] 3.3 The walk out from the hall to the room, and its reduced-motion form.
- [x] 3.4 The building growing and folding, and floor states: logged out, not installed, stale, planned.
- [x] 3.5 Library, Laboratory and Lecture hall in each floor, with their DOM controls.
- [x] 3.6 The diploma as the profile editor from every entry point (D8); remove profile editing from the town center.
- [x] 3.7 Phone layout, keyboard order, frame budget and web asset budget.

## 4. Docs

- [x] 4.1 `creation-profiles` and `town` notes: code paths, controls and edge cases.
- [x] 4.2 Help entry for the University with pictures.

## 5. One harness list (redo of the owner's points on #1654)

- [x] 5.1 One harness registry, `shared/harnessRegistry.ts`, for identity and capabilities as data; `ATTACH_HARNESSES`/`HARNESS_ATTACH` and the readiness `HARNESS_SPECS` folded into it; labels, launch choices, skill folders and the readiness probe read it.
- [x] 5.2 Publish per host every registry harness and every runtime-reported kind with `supports`; installed without a sign-in check is ready; Herdr's `integration.list` only fills what the probe could not tell; the New agent dialog reads the same published read (`fresh`).
- [x] 5.3 University floors from the published list; one harness panel (Skills with sources and Copy to…, MCP servers with Add server…, Saved agents); Copy to… lists installed harnesses, disabled with reasons, the rest collapsed.
- [x] 5.4 Hire and start; the saved agent's editor with Harness from the published list, Skills and MCP servers checklists with sources, Remove asked in view.
- [x] 5.5 Tests with five installed harnesses, one made up, and profiles saved before `mcp_servers`; World model and world-adapters notes (how to add a harness).
