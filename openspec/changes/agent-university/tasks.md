## 1. Design (this change)

- [x] 1.1 Proposal, design, requirement deltas, screens and prototype in `openspec/changes/agent-university/`.
- [x] 1.2 Open questions answered: teaching a skill ships (D12); profiles name only servers the harness already has (D5).
- [ ] 1.3 Design approved.

## 2. Discovery and launch (after approval and the World storage design)

- [ ] 2.1 Confirm each harness's per-launch MCP options against its pinned version and record them in `world-harness-integration`.
- [ ] 2.2 MCP discovery per harness and host beside `server/src/agent/skills.ts`: names, scope, transport and status only; verify that no command, argument, environment value or header leaves the host.
- [ ] 2.3 `mcp_servers` in the profile body with its bound and validation in `shared/agentProfile.ts`; list it in `server/src/storage/catalog.ts`.
- [ ] 2.4 Launch attachment in `server/src/agent/profile-launch.ts` and refusal of missing skills and servers; verify with fake harness binaries that only the chosen servers are enabled and the user's configuration files are unchanged.
- [ ] 2.5 Show what an agent was given on its window and in the Inspector.
- [ ] 2.6 Teach a skill at another college as a World command; verify no overwrite, no link escape, refusal for a harness without a user skills folder, and the history entry.

## 3. Town

- [ ] 3.1 The University building and its place on the town-center street, sized with the other civic buildings; sign and keyboard target.
- [ ] 3.2 Hiring hall: agents, name-tag actions, hire card, **+ New agent**, paging, the walk out; verify that a failed or uncertain start leaves everyone in the hall.
- [ ] 3.3 Colleges: growing the building, floors per harness and host, Library, Laboratory, Lecture hall, missing, logged-out and building-site floors.
- [ ] 3.4 The diploma as the profile editor; Settings, launcher and Board open it; remove profile editing from the town center.
- [ ] 3.5 Phone layout, reduced motion, frame budget and web asset budget.

## 4. Docs

- [ ] 4.1 `creation-profiles` and `town` notes: code paths, controls and edge cases.
- [ ] 4.2 Help entry for the University with pictures.
