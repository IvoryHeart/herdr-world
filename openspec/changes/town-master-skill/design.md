## Context

The installer and local Settings already share one integration owner. Codex, Pi
and Kimi share paths and an opt-out. Town master assignment is resolved by
World's terminal settings service from runtime metadata.

## Decisions

- Add a small skill catalog with independent versions. Retain the existing
  harness summary and add per-skill state, version and path. A partial install
  is outdated; only both current skills and the existing Claude tap make it current.
- Preflight both managed files before changing either or the Claude tap.
  Use the existing atomic replacement for each file. A crash between replacements
  leaves observable partial state; the next install repairs it. No bundle
  transaction or new store is needed for independently replaceable guides.
- Read the winning Town master reference through the existing terminal settings
  owner. Compare only a verified caller's exact connection and terminal; return
  false for unverified or unmatched callers. Do not persist this derived boolean
  or give it authority.
- Keep coordination instructions in one generated `town-master/SKILL.md`, with
  no helper scripts or cached runtime capability list.

## Verification assessment

No new ordering, assignment or recovery protocol is introduced. Existing atomic
file publication and caller verification remain the boundaries. Exhaust the
two-skill presence/version combinations and preflight refusal positions using
real temporary files; test interrupted partial-install repair, shared removal
and Settings/CLI agreement. Exhaust verified/unverified and matching/foreign
connection/terminal combinations for the seat read, plus core caller fixtures.
Existing runtime generation and terminal claim arbitration evidence remains
required; this change does not alter those algorithms. A new Quint model would
restate these finite reads and replacements without adding state exploration.

## Risks / Trade-offs

- A write failure can leave one managed guide refreshed: status exposes it and
  reinstall is idempotent; unmanaged content is refused before any write.
- The role read reflects the current observation, like the browser's resolved
  seat. It grants no permissions and is never used for operation admission.

## Migration

Existing one-skill installations become outdated until Install/Update or the
existing sync path installs the sibling. Removal preferences continue to apply
to the harness group and both guides.
