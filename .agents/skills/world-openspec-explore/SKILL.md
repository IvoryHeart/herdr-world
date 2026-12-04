---
name: world-openspec-explore
description: Investigate a Herdr World design or OpenSpec change before deciding its implementation.
license: MIT
metadata:
  upstream: Fission-AI/OpenSpec
  generatedBy: "1.12.0"
  adaptation: Herdr World authorization and delivery policy
---

Read source, tests and relevant current specs. Explain findings, options and the
decisions that need user input. A discussion alone does not authorize
implementation. When the user has authorized saving artifacts, create a change
through the pinned CLI and write the requested artifacts within that scope.
If the user authorizes implementation, use the selected development workflow and apply;
do not require them to invoke another command solely to leave exploration.
Before finishing, check that no view derives or stores a World fact (a name, colour,
room, grouping, count or status), and that a new fact is published by World, listed
in `server/src/storage/catalog.ts` if stored, and covered by
`server/src/world/world-cross-view.test.ts` ([How World works](../../../AGENTS.md#how-world-works)).
