# Questions for the owner

1. Should we keep `--connection` and separate `--project`/`--cwd` flags,
   with a copyable URI as the default target in human and JSON output?
2. Should `agent start` return after confirmed launch, with `agent wait`
   handling readiness or task progress separately?
3. When the reporting line is unavailable, should #1647's native parent
   fallback ship initially, or should we first design a verified
   `herdr-world` parent-report operation within the runtime's existing reach?
4. Should `agent wait --children` ship with this CLI or follow once
   single-target waits are proven across linked runtimes?
5. With World sync, should `ask --to` address an agent or a World node?
   Proposed first release keeps the launch-home destination and internal
   `line`/`sync` commands.
