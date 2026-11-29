# Cooperative core app document writes (Q52)

Contract: `openspec/changes/core-app-placement-contract/specs/herdr-core-runtime/spec.md`.
Implementation: `server/src/herdr-core/app-layout-edit.ts`,
`server/src/herdr-core/app-layout-migration.ts`, `server/src/herdr-core/town-move.ts`.

Two peers can commit the same opaque document. World captures the original
connection/generation/core epoch and terminal programs, reads raw JSON and version,
sets keep before adoption and writes only the transformed intent at that version.
A definite conflict rereads; an unknown result only observes. Eight attempts and a
five-second injected deadline bound contention. A missing or changed original
source/destination refuses; no stale whole-document rollback is allowed.

The existing runtime-leases, effect-recovery and herdr-core-runtime models retain
the authority and possible-send boundaries. The extra CAS state is checked directly
through the production adapter instead of adding a second design-only model:

- `server/src/herdr-core/app-layout-ordering.test.ts` exhausts the 15 placements of
  two ordered independent editor commits at five awaited cuts: read, inspect,
  keep, set and readback. It exercises real framed doc.get/doc.set conflicts and
  asserts original/foreign data, unique adopted membership, kept programs and
  versions from the corresponding reads. Both commits may share a cut. A cut
  fires once, so a conflict reread cannot manufacture additional editor writes.
- `server/src/herdr-core/app-layout-edit.test.ts` adds changed-name, removed-space,
  moved-tab and changed-membership conflicts; retirement at read/keep/set/readback;
  ambiguous write with and without a committed effect; attempt/deadline exhaustion;
  unknown document/node/float preservation; and migration crash/acknowledgement
  boundaries, including committed-before-ack folder references and a second
  connection after acknowledgement. Storage and committed-ID remap tests cover provenance, pins and
  references. Existing observer tests cover overtaken reads and promise cleanup.
- `server/src/herdr-core/town-moves.test.ts` joins a folder room's desk with no
  document (agent and whole-desk moves): the destination's terminals are kept and
  adopted into the same new space in one write. `server/src/herdr-core/operations.test.ts`
  opens one checkout twice concurrently: the existence check, space write and
  metadata acknowledgement serialize per core, so both reuse one committed space.
- `web/src/world/CoreAppLayout.browser.test.ts` renders committed migration,
  move and rename in production Town and Board from one published snapshot.
- `server/src/herdr-core/app-layout.live.test.ts` checks two launched tabs in a
  space, two adopted Crew tabs, keep and labels, real conflict and restart under
  isolated HOME/XDG directories, with cleanup and no World server.

The schedule bound is two unrelated editor commits in one adoption; target-change,
retirement and uncertain-wire classes are separate direct cases, not an exhaustive
cross product. Core's CAS implementation, arbitrary OS schedules, simultaneous
program replacement inside a core RPC and arbitrary future app schemas remain
external boundaries. Unknown structures needing edits refuse. The existing models
and full verification gate supplement these direct tests; none closes Q8.
Actual desktop/phone rendering and same-machine before/after captures require the
authorized owner/dispatcher try and remain separate acceptance evidence.
