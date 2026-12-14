# Questions for the owner

## Answered

1. Keep `--connection` and separate `--project` and `--cwd` flags. Use
   the copyable canonical URI as the default target in human and JSON output.
2. Return from `agent start` after confirmed launch. Use `agent wait` for
   readiness and task progress.
3. Design a verified World parent-report operation within existing runtime
   reach before shipping. See the [feasibility study](design.md#verified-parent-reports-over-existing-runtime-reach).
4. Build and use single-target waits across linked runtimes first. Build
   and use `agent wait --children` after that. Both need hands-on testing
   before release.
5. `ask --to` addresses an agent in any World. An explicit World address
   resolves to its Town master, or to Reception when the seat is vacant.
   `--owner-only` goes to the owner. An agent may answer another agent's
   ask and may never answer its own.

## Release gate

Release the CLI, the Town master skill and `ask --to` together after World
sync exists and the team has used and tested the integrated features.
Until then they are internal or for hands-on testing.
