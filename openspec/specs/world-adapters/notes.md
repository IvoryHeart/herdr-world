# world-adapters notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- Harness detection, status, transcripts and runtime adapters.

**Code:**

- `server/src/adapters/registry.ts`
- `server/src/adapters/conformance.test.ts`
- `server/src/agent/`
- `server/src/herdr/`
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

## Latest upstream additions

- Read local Oh My Pi transcripts, Pi directory-inferred history in read-only mode,
  Claude continuation transcripts and queued-message state. SSH transcript reads
  reuse cached bytes and fetch appended text while keeping World's history bounds.

- Ranger workspace/agent mentions, quick model and thinking controls, task-management
  previews, guarded close actions, and clearer settings/chat history.
- Windows Herdr 0.9.1+ hosts over SSH from Linux/macOS World, with native terminal
  and workspace actions. Unix-only remote file and Git tools remain unavailable.
- Optional private-network PIN login with independent session signing and recovery.
