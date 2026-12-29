# World CLI notes

Contract: the active [world-unified-cli](../../changes/world-unified-cli/specs/world-cli/spec.md) delta (design only; nothing built yet). Design, tree, old-to-new map and open questions: [design.md](../../changes/world-unified-cli/design.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- CLI: `herdr-world` with four groups (Talk, Any thing, Kinds, This computer). Step 1 adds `ls agents`, `runtime ls`, `agent read|wait|send|start`; step 2 renames to the one verb list with short help; step 3 adds `--task`, `ls assignments`, `why`. Exit codes 0/1/2/3/5/6/7, 7 = uncertain.
- Browser (Town, Desk, Board, Spaces, Needs you): step 2 owner-grant requests appear in Needs you; step 3 shows assignments and late marks on the giver's and taker's desks, results for a seat without a live holder in Needs you, and the Deliver button. All read from `world.snapshot`.
- herdr-app view (Herdr desktop app over a core's `herdr-app` document): `agent start` in a core room places the desk in that document like the browser's Start; `set`/`move` use the same versioned intents. Assignments are not shown there; a wake is visible as terminal input.
- Skills: the World skill for every harness (`herdr-world --skill`) is generated from the verb list in step 2 and teaches Talk, `ls`, `show`, `set` and `agent`; the Town master guide follows in step 4.
- Old names: one minor release with a "use X instead" stderr line, then exit 2; names the installers and updater call stay hidden.

**Code:**

- `server/src/verbs/` (registry: declaration, policy, CLI verbs in `server/src/verbs/cli.ts`); the one verb list grows here.
- `server/src/cli/world.ts`, `server/src/cli/index.ts`, `server/src/cli/completion.ts`, `server/src/cli/world-skill.ts` (today's flat command list, completion and guide).
- `server/src/features/cli-catalog.ts`, `server/src/features/cli-contract.ts` (feature CLI folders; `agent` becomes one in step 1).
- `server/src/world/world-cli.ts`, `server/src/world/world-cli-ls.ts` (service side of `ls`, `history`, `undo`).
- `server/src/rpc/world.ts` (`world.launch`, used by `agent start`).
- `server/src/cli/update-finish.ts` (program-called old names: `herdr upgrade`, `integration sync`).
- `server/src/agent/chat-harnesses.ts` (every supported harness the agent verbs must cover).
- `server/src/storage/world-schema.ts`, `server/src/storage/catalog.ts` (`results`, `outbox`; step 3's assignment record, pending owner approval).

**Tests:**

- `server/src/verbs/cli-entry.test.ts`, `server/src/verbs/policy.test.ts` (registry and permissions).
- `server/src/cli/completion.test.ts`, `server/src/cli/index.test.ts`, `server/src/cli/world.test.ts`.
- `server/src/rpc/world-launch.test.ts` (launcher).
- `server/src/world/world-cross-view.test.ts` (step 3 publishes assignments here).

**Pitfalls:**

- Never fall back to another connection; a changed generation refuses.
- Exit 7 is not exit 1: a caller must read before repeating; World never repeats a possible send or launch.
- No aliases beyond the phase-out; verb names in history, permissions and coverage stay unchanged.
- No view-side copy of assignments; `set` goes through `world.command`, never straight to the runtime.
- A wake is news only for a new result occurrence; lateness is shown, not typed.
