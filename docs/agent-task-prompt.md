# General task delivery prompt

Use this for implementation or documentation tasks with a concrete outcome and
acceptance criteria. Replace the placeholders. The repo-local
`candidate-delivery` skill owns the delivery procedure; the Codex wait rule is
repeated here so a copied task prompt can apply it directly.

> Deliver [outcome] on a branch worktree from [parent ref]. Acceptance criteria:
> [criteria]. Follow `AGENTS.md` and invoke the repo-local `candidate-delivery`
> skill for the candidate, verification and handoff. State whether this is PR
> delivery or an explicitly local-only handoff.
> During build and fix rounds, run focused affected tests, `bun run typecheck:quick`
> and `bun run check:changed`; retain the pre-push formatting/privacy hook.
> PR CI is the full gate. Do not run full delivery, browser or verification suites
> locally unless the owner asks or CI cannot run the needed check. Reproduce only
> a failing CI test during repairs. Repeat full timing evidence only when fixing
> timing; mandated broader local measurements run once at the end.
>
> Do not regenerate Help pictures unless adding or changing a help entry;
> then use `HELP_PICTURES_IDS="<id>" bun run help:pictures` and commit only
> that entry's pictures and manifest record. Stale fingerprints only warn;
> no bot refreshes them, so capture changed entries explicitly.
>
> In Codex, when a command returns a running session, call `write_stdin` on
> that session with empty `chars` and `yield_time_ms: 300000`; wait again only
> if it actually times out and remains running. Apply the same rule to
> `gh run watch`. Do not issue 30-second status loops or separate
> `ps`/`gh pr checks` probes while the
> blocking command is running. Do not add a Codex lifecycle hook for polling;
> it cannot intercept `write_stdin`.
>
> Report the commands tested, check wall time and any unresolved limits.
