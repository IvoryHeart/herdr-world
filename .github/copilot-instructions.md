# Copilot Instructions

Follow the shared repository instructions in `AGENTS.md`. For agent-workflow
changes or process investigations, use `docs/agent-development.md`. For
multi-step handoffs and review repairs, use the repo-local
`.agents/skills/candidate-delivery/SKILL.md`. The general
`docs/agent-task-prompt.md` is a reusable task starter, not a separate policy.

During build and fix rounds, use focused affected tests, `bun run typecheck:quick`
and `bun run check:changed`; retain the pre-push formatting/privacy hook. PR CI
is the full gate. Do not run full delivery, browser or verification suites locally
unless the owner asks or CI cannot run the required check. Repeat full timing
evidence only when fixing timing, with mandated broader measurements once at
the end. All supported harnesses follow the shared `AGENTS.md` work loop.
