# world-adapters notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- Harness detection, status, transcripts and runtime adapters.

**Code:**

- `server/src/world/agent-commands.ts`
- `server/src/world/agent-commands.test.ts`
- `server/src/world/agent-command-writes.ts`
- `server/src/world/agent-cli-context.ts` (history and shared parent capture)
- `server/src/world/agent-command-writes.test.ts`
- `server/src/adapters/herdr-agent-writes.ts`
- `server/src/adapters/herdr-agent-writes.test.ts`
- `server/src/herdr-core/agent-writes.ts` (native writes/subscriptions and injected wait deadlines)
- `server/src/herdr-core/agent-writes.test.ts`
- `server/src/world/world-cli.ts` (existing ledger and Board spawn records)
- `server/src/storage/catalog.ts`
- `server/src/cli/world-agents.ts`
- `server/src/cli/world-agents.test.ts`
- `server/src/world/world-cli-service.ts`
- `server/src/service/world-service.ts`
- `server/src/service/agent-commands.ts` (runtime agent ports and CLI composition)
- `server/src/herdr-core/host-runtime.ts`
- `server/src/herdr-core/agent-cli.test.ts`
- `server/src/adapters/runtime-ports.ts`
- `server/src/adapters/herdr.ts`
- `server/src/adapters/registry.ts`
- `server/src/adapters/conformance.test.ts`
- `server/src/agent/`
- `server/src/herdr/`

**Pitfalls:**

- Unsupported or missing observations stay explicit rather than guessed.

## Usage reference

### Runtime-neutral agent commands

With the local World service running, `herdr-world runtime ls [--json]` lists
connections per host with runtime kind, version (unknown when unavailable), state,
actionability, supported agent verbs and a native manual pointer. These commands
reach local and SSH runtimes through World without requiring their native CLI.

`herdr-world agent ls [--connection ID] [--json]` returns current agents and status.
Use its percent-encoded `CONNECTION/ADDRESS` target with
`herdr-world agent read TARGET [--lines N] [--json]`. Any verified local agent can
read another connection's screen. Reads print plain text even when piped;
`--lines` keeps the last 1–10000 screen lines without scrolling the native terminal.
A bare address is accepted only when unique across actionable connections.
Ambiguity names the qualified candidates. Unknown targets, non-actionable connections
and unsupported runtime verbs have explicit reasons; refresh the listing after a
reconnect. World never substitutes another connection or a retired reply.
Group `agent://` names retain their separate group-target meaning.

The [active contract](../../changes/world-agent-cli/specs/world-agent-cli/spec.md)
includes `agent send TARGET "TEXT"`, `agent wait TARGET [--until idle|done|output TEXT]
[--timeout S]` and `agent start --room ROOM [--name NAME] [--cwd DIR] HARNESS "TASK"`.
Any verified local agent may use them; unverified callers are refused. Send refuses
one's own pane, blocked/permission prompts (read it and ask the owner; no override)
and stale targets. The recipient sees a JSON-escaped World agent sender marker;
it is display data, not provenance or authority. Exactly one native send is attempted.

Send/start are opaque and never automatically repeated after uncertainty. World records
the caller and attempt/outcome in its existing history before dispatch; interruption can
leave a pending outcome which must be read before repeating. Message text is not logged.
Start uses an unfocused interactive Claude/Codex with the task in argv at launch; other
harnesses are refused. Room targets are percent-encoded CONNECTION/ROOM_ID from `ls --json`,
or a unique room ID/name. `--cwd` is absolute; names match `[a-z][a-z0-9_-]{0,31}`.
World records the verified parent in its existing spawn store, shared by Town and Board,
also across connections; this grants no native parent or kill authority.

Wait uses native TUI `agent.wait` / `pane.wait_for_output`, core's ordered status subscription
or typed `terminal.wait` for output. Default `idle` matches TUI idle/done/blocked and core
idle/done/blocked/error; `done` matches only native done. Blocked results need the owner.
Output is literal (core: new output; blocked/error/exit can end early with a reason).
Timeout defaults to 180 seconds, accepts positive fractions through 86400, exits 5 like
`ask --wait`. Retirement refuses without following a new connection generation.

### Session task summaries

Agent harnesses can use `herdr-world task-summary` to publish a short, expiring,
session-qualified description of current work for an exact local or fixed-policy SSH
Herdr pane. The Inspector shows it only while the current
agent session matches the report. Herdr owns expiry; the command does not infer work,
assign tasks, or provide a Clear operation.

## Latest upstream additions

- Read local Oh My Pi transcripts, Pi directory-inferred history in read-only mode,
  Claude continuation transcripts and queued-message state. SSH transcript reads
  reuse cached bytes and fetch appended text while keeping World's history bounds.

- Ranger workspace/agent mentions, quick model and thinking controls, task-management
  previews, guarded close actions, and clearer settings/chat history.
- Windows Herdr 0.9.1+ hosts over SSH from Linux/macOS World, with native terminal
  and workspace actions. Unix-only remote file and Git tools remain unavailable.
- Optional private-network PIN login with independent session signing and recovery.
