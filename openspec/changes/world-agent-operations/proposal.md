# World CLI agent operations

## Why

The World CLI is all an agent needs to know to operate an agentic world.
Today the installed guide teaches runtime CLIs for agent operations, bypassing
World's snapshot, command history and retirement lifecycle. This principle
applies to every World user's agents on every supported harness.

## What Changes

- Keep `herdr-world` as the executable behind one command-name constant.
  Use `<kind> <verb> [target]`: `agent ls`, `agent show builder`,
  `question ls --where asker=AGENT_ID`. All reads query one World object.
  Kinds, properties and extra actions come from World, not source-specific
  command families. Shared `get`/`set` access properties uniformly; renaming
  uses `agent set builder name NAME`, not a separate property grammar.
- Separate work agents from optional terminal panes. Empty panes, headless
  agents and foreign actors retain their own identities and capabilities.
  Agent messages target agents; terminal reads/input/close target panes.
- Use `agent rm TARGET` for soft removal to the Bin and `agent restore TARGET`
  for return. These replace the original proposed bin/unbin spellings.
  Any verified agent may remove any agent; residents remain recoverable.
  `room rm` refuses a nonempty room, never implicitly removes its agents.
- Treat questions as World things, readable independently and from their
  asking agent; `question answer` requires channel-derived owner authority.
- Resolve targets from World's snapshot, retaining connection ID, runtime
  generation and entity identity where runtime-backed, or the real source
  binding for actors without panes, through command admission and dispatch.
  Mutations use `world.command` and its history and observation rules.
- Derive caller identity from the channel: signed-in owner device, verified
  pane/process, or unverified. Terminal requests for owner-only actions need
  approval on a signed-in device; a supplied `from` never confers authority.
- Make Cmd+K a first consumer of the same service grammar and execution call.
  Completion and help read World's published command catalog; results open as
  clickable World things, including files through #1988. Non-kind text searches.
- Ship grammar and exit-code changes in one breaking release, migrating guides
  and consumers together; drop `memory`, `@me`, feature-specific property
  switches and runtime/source/view-based command alternatives. No exec passthrough.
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
  association, channel-derived answer authority and guarded delivery.
- `world-adapters`: runtime-neutral agent verbs with native translation and
  explicit per-runtime support at the adapter boundary.
- `world-harness-integration`: skill wording, operation discovery, help pointer,
  versioned delivery, Town master/FirstMate guides and exhaustive guide coverage.
- `world-surfaces/shell-navigation`: shared palette grammar, completion,
  structured result navigation, owner channel authority and preserved search.

## Impact

CLI parsing/help, World CLI admission and dispatch, runtime adapter ports,
World command composition, the existing ledger and Bin lifecycle, Cmd+K,
installed World/Town master skills, FirstMate guidance and cross-view tests.
No new store or browser-local World state is proposed. Questions retain the
existing World-owned asks store; the new read path publishes its retained facts.

Delivery follows the owner's sequence: this OpenSpec change first; refresh
PRs #1389, #1507 and #1508; #1970 Bin verbs; skill/help discovery; coverage
check. Each stage reaches `next` for owner testing. Implementation tasks stay
open until those dependencies and their acceptance evidence are available.
