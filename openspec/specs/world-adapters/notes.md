# world-adapters notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- Harness detection, status, transcripts and runtime adapters.
- [Runtime support design](../../changes/world-runtime-support/design.md):
  a desk/occupant with optional terminal, room and host-folder resources, eight
  Watch needs and separate Read/Talk/Drive abilities. tmux is an opt-in read-only provider; the seven-state migration remains future work. [Evidence](../../changes/world-runtime-support/runtime-evidence.md)
  and [conformance obligations](../../changes/world-runtime-support/conformance.md)
  distinguish documented APIs from admitted support. Runtime federation's notes
  name connections, CLI, Town, Board, Desk, Chat, Needs you and the Herdr app.

**Code:**

- `shared/harnessRegistry.ts` (World's one harness registry; see
  [Adding a harness](#adding-a-harness))
- `server/src/agent/harness-registry.test.ts` (the registry's flags agree with
  World's transcript readers and memory adapters)
- `server/src/adapters/registry.ts`
- `server/src/adapters/conformance.test.ts`
- `server/src/adapters/runtime-ports.ts`, `shared/runtimeDesks.ts` (independent desk reader with optional native terminal topology, plus the compatible four-list reader)
- `server/src/adapters/testing/conformance.ts`,
  `server/src/adapters/runtime-consumers.test.ts` (existing shared admission tests;
  new providers need actual fixtures and the linked ability-specific cases)
- `server/src/world/runtime-registry.ts`,
  `server/src/world/world-cross-view.test.ts` (provider-list read registry and one
  World publication, including tmux screen resources and exact nested source links)
- `server/src/agent/`
- `server/src/herdr/`
- `server/src/tmux/adapter.ts`, `server/src/tmux/testing/conformance.ts`, `server/src/tmux/runtime.ts`, `server/src/tmux/native.test.ts`, `server/src/tmux/source-matching.test.ts`: shared conformance, native size/restart and finite exact-ID evidence.
- `scripts/check-runtime-kinds.ts`, `shared/runtimeAbilities.ts`: runtime names are descriptive; abilities decide behaviour.
- `scripts/check-harness-names.ts`, `scripts/harness-names-baseline.json`

**Pitfalls:**

- Unsupported or missing observations stay explicit rather than guessed.

## Usage reference

### Session task summaries

Agent harnesses can use `herdr-world task-summary` to publish a short, expiring,
session-qualified description of current work for an exact local or fixed-policy SSH
Herdr pane. The Inspector shows it only while the current
agent session matches the report. Herdr owns expiry; the command does not infer work,
assign tasks, or provide a Clear operation.

### Harness names in shared code

Harness specifics (paths, environment variables, file layouts, launch flags, usage
readers, display names) live in that harness's adapter or the registry; shared code
asks for them. `bun run check:harness-names` counts every line under `server/src`,
`web/src` and `shared` that names a harness or provider. Its `EXEMPT` list (tests and
test data, the registry, the composition root, and service modules named after their
harness such as `usage/claude-tap.ts` or `harnesses/<id>/…`) gives each exemption's
reason; browser code is never exempt, since a view uses one control fed by World's
published harnesses. Other names are allowed only by `scripts/harness-names-baseline.json`,
which records each file's line count and where its names move. A new name fails;
after moving one, run `bun run check:harness-names --prune`. A name counts as a whole
word (`OpenAI`), an identifier component (`claudeCommands`) or adjacent components
joined (`openCodeRunner`). Ids that are everyday words (`cursor`, `amp`) count only
as a whole string literal (`"cursor"`, `installed["cursor"]`, `data-agent="cursor"`),
in any list or comparison. Only the everyday uses pinned to their file and context in
`ORDINARY_LITERAL`, each with its reason, are exempt. `--list` prints every counted line.

### Adding a harness

A harness is its adapter plus one entry in `shared/harnessRegistry.ts`; no view
or list elsewhere names it.

1. Add the entry: Herdr's agent id (`id`) and any other spellings Herdr or a
   transcript uses (`aliases`), its display `name` and `colour`, whether Herdr
   lists it in `integration.list` (`integration`), the install and login
   `probe` (binary, other paths, and the `status`/`login` commands if it has
   them), and what World supports for it: `transcript` (the reader's name),
   `usage`, `memory`, `skills` (`attach` and the user `folder`, or `path: null`
   with the reason), `mcp` (`attach`, `where` it keeps servers, and `add`: its
   own command and docs URL, or the reason there is none), `launch` (models,
   efforts and permission modes World passes, or `null` when it keeps its own
   settings), `plugins` and `install` (a command or a URL). Anything World
   cannot do yet is `planned` or `not-built` with a one-line reason.
2. Add the adapter for each capability you marked: a transcript reader in
   `server/src/agent/` (listed in `chat-harnesses.ts`), a memory adapter in
   `server/src/memory/adapters.ts`, per-launch options in
   `server/src/agent/launch.ts`. `harness-registry.test.ts` fails while a flag
   and its adapter disagree.
3. Nothing else: World publishes the harness on every host in `harnesses`
   (`world.snapshot`), and the University, the saved agent's editor, the New
   agent dialog and `herdr-world harnesses` list it. A harness a runtime
   reports before it has an entry is already listed, by its id, with no
   capabilities.

## Latest upstream additions

- Read local Oh My Pi transcripts, Pi directory-inferred history in read-only mode,
  Claude continuation transcripts and queued-message state. SSH transcript reads
  reuse cached bytes and fetch appended text while keeping World's history bounds.

- Ranger workspace/agent mentions, quick model and thinking controls, task-management
  previews, guarded close actions, and clearer settings/chat history.
- Windows Herdr 0.9.1+ hosts over SSH from Linux/macOS World, with native terminal
  and workspace actions. Unix-only remote file and Git tools remain unavailable.
- Optional private-network PIN login with independent session signing and recovery.
