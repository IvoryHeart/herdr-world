@AGENTS.md

During build and fix rounds, use focused affected tests, `bun run typecheck:quick`
and `bun run check:changed`; retain the pre-push formatting/privacy hook. PR CI
is the full gate. Do not run full delivery, browser or verification suites locally
unless the owner asks or CI cannot run the required check. Repeat full timing
evidence only when fixing timing, with mandated broader measurements once at
the end. All supported harnesses follow the shared `AGENTS.md` work loop.
