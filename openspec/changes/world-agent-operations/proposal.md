# World CLI agent operations

## Why

The World CLI is all an agent needs to know to operate an agentic world.
Today the installed guide teaches runtime CLIs for agent operations, bypassing
World's snapshot, command history and retirement lifecycle. This principle
applies to every World user's agents on every supported harness.

## What Changes

- Read anything World knows through one query path: `herdr-world get agents`,
  `get agent builder`, `get questions --agent builder`. Queries read the World
  object; they do not require a new command for each fact.
- Give each thing its own actions. Keep `ls`, `show`, `rm` and `restore`
  consistent where applicable; `ls` and `show` use the same query path.
  Agents afford `send`, `wait`, `start`, `move`, `rename` and `close`.
- Use `agent rm TARGET` for soft removal to the Bin and `agent restore TARGET`
  for return. These replace the original proposed bin/unbin spellings.
  `room rm` removes a room, never an agent.
- Treat questions as World things, readable independently and from their
  asking agent; `question answer` is an action under existing answer authority.
- Resolve targets from World's snapshot, retaining connection ID, runtime
  generation and entity identity through command admission and dispatch.
  Mutations use `world.command` and its history and observation rules.
- Put native operations behind each runtime's adapter. Herdr TUI and herdr-core
  are integrations, not names or routing choices agents must learn.
- Teach agents to prefer World's installed skill for agents, panes, tabs,
  rooms and runtimes. Give top-level CLI help an AI-agent skill pointer.
- Make the Town master and FirstMate guides use World verbs; any temporary
  runtime CLI fallback must name the missing operation and a tracking issue.
- Check guide-operation coverage and agreement between CLI, Town, Board and
  Desk from one published snapshot, including Bin retirement.

## Capabilities

### New Capabilities

None. The pending `world-agent-cli` capability in PR #1389 supplies the
lower-level discovery/read and steering contracts; its refresh must reconcile
them with these system-wide requirements rather than create another API.

### Modified Capabilities

- `world-model`: the CLI as the agent operation surface, snapshot-qualified
  targeting, the common query path, thing actions, history and cross-view agreement.
- `ask-answer-delivery`: questions as queryable World things, stable asker
  association and the question action boundary without changing answer authority.
- `world-adapters`: runtime-neutral agent verbs with native translation and
  explicit per-runtime support at the adapter boundary.
- `world-harness-integration`: skill wording, operation discovery, help pointer
  and versioned delivery across the supported harness registry.
- `world-surfaces/town-master`: World-only operational guidance and an
  exhaustive guide coverage check with issue-backed exceptions.

## Impact

CLI parsing/help, World CLI admission and dispatch, runtime adapter ports,
World command composition, the existing ledger and Bin lifecycle, installed
World/Town master skills, FirstMate guidance and cross-view tests.
No new store or browser-local World state is proposed. Questions retain the
existing World-owned asks store; the new read path publishes its retained facts.

Delivery follows the owner's sequence: this OpenSpec change first; refresh
PRs #1389, #1507 and #1508; #1970 Bin verbs; skill/help discovery; coverage
check. Each stage reaches `next` for owner testing. Implementation tasks stay
open until those dependencies and their acceptance evidence are available.
