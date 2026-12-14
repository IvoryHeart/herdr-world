# Questions for the owner

## Answered

1. Keep `--connection` and separate `--project` and `--cwd` flags. Use
   the copyable canonical URI as the default target in human and JSON output.
2. Return from `agent start` after confirmed launch. Use `agent wait` for
   readiness and task progress.
3. Design a verified World parent-report operation within existing runtime
   reach before shipping. See the [feasibility study](design.md#verified-parent-reports-over-existing-runtime-reach).

## Pending owner confirmation

4. Should `agent wait --children` ship with this CLI or follow once
   single-target waits are proven across linked runtimes?
5. With World sync, should `ask --to` address an agent or a World node?
   Proposed first release keeps the launch-home destination and internal
   `line`/`sync` commands.
