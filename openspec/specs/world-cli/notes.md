# World CLI notes

Contract: the active [world-unified-cli](../../changes/world-unified-cli/specs/world-cli/spec.md) delta (design only; nothing built yet). Design, tree, old-to-new map, locator table and owner decisions (12-29): [design.md](../../changes/world-unified-cli/design.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- CLI: `herdr-world VERB THING [facts]` with four groups (Talk, Any thing, Kinds, This computer). Names are `kind:name[@host]` or `@me`; `@host` is World's connection label, never a hostname; records keep each kind's canonical locator: `agent://w-<world>.world.internal/a-<id>` for agents, otherwise the locator the source of record gives (forge URL, remote URL, SSH target, path, the runtime's own ID, World's own IDs); no `world://`. Locators holding private hosts, user names or paths are shown only to the local caller, never published, logged to shared files or sent out. `help VERB` / `help TOPIC` explain each verb and flag in plain words, from the verb list. Step 1 adds `ls agents`, `runtime ls`, `agent read|wait|send|start` and `ask --to AGENT` (any host World is connected to over SSH connect as today); step 2 renames to the one verb list (23 words) with short help. `ask` and `result` work as today apart from `--to`. Exit codes 0/1/2/3/5/6/7, 7 = uncertain.
- Browser (Town, Desk, Board, Spaces, Needs you): no new controls; `set`, `move` and `agent start` from the CLI reach every view from the next `world.snapshot` revision, like browser edits. An `ask --to` question shows in Needs you naming the agent it was put to; the owner may answer it there.
- herdr-app view (Herdr desktop app over a core's `herdr-app` document): `agent start` in a core room places the desk in that document like the browser's Start; `set`/`move` use the same versioned intents.
- Skills: the World skill for every harness (`herdr-world --skill`) is generated from the verb list in step 2 and teaches Talk, `ls`, `show`, `set` and `agent`.
- Old names and old address forms (`pane:`, bare names, plain `me`): notice in the rename release R, exit 2 naming the new command in R+1, gone in R+2; the updater, install script and Homebrew scripts switch to the new names in the same PR.
- Later extensions (own changes, not in this contract): returns and the wake rule, crews and seats, owner grants, packs and rules, harness adapters, agents on computers without World, World sync (deferred; only unconnected Worlds wait for it). design.md's "Later: extensions" says what the CLI leaves room for.

**Code:**

- `server/src/verbs/` (registry: declaration, policy, CLI verbs in `server/src/verbs/cli.ts`); the one verb list grows here.
- `server/src/cli/world.ts`, `server/src/cli/index.ts`, `server/src/cli/completion.ts`, `server/src/cli/world-skill.ts` (today's flat command list, completion and guide).
- `server/src/features/cli-catalog.ts`, `server/src/features/cli-contract.ts` (feature CLI folders; `agent` becomes one in step 1).
- `server/src/world/world-cli.ts`, `server/src/world/world-cli-ls.ts` (service side of `ls`, `history`, `undo`).
- `server/src/rpc/world.ts` (`world.launch`, used by `agent start`).
- `shared/worldNames.ts`, `shared/groups.ts` (published names; today's old Pod `agent://CONNECTION/NAME` form, rewritten by #1647), `server/src/world/world-cli-groups.ts` (today's target parsing).
- `server/src/cli/update-finish.ts`, `scripts/install-herdr-world.sh`, `scripts/homebrew-herdr-bootstrap.sh`, `scripts/homebrew-launcher.sh` (callers of `herdr status|upgrade` and `integration sync`; switched in step 2).
- `server/src/agent/chat-harnesses.ts` (every supported harness the agent verbs must cover).
- `server/src/world/ask-recipient.ts` (ask delivery and answer checks that `ask --to` reuses; contract: ask-answer-delivery).
- `server/src/world/world-cli-groups.ts` (today's `group` commands; step 2 merges `pod`/`team` into `group`).

**Tests:**

- `server/src/verbs/cli-entry.test.ts`, `server/src/verbs/policy.test.ts` (registry and permissions).
- `server/src/cli/completion.test.ts`, `server/src/cli/index.test.ts`, `server/src/cli/world.test.ts`.
- `server/src/rpc/world-launch.test.ts` (launcher).
- `server/src/world/world-cross-view.test.ts` (`set`/`move` facts from the CLI agree with every view).

**Pitfalls:**

- Never fall back to another connection; a changed generation refuses.
- Never guess a name: several matches exit 3 listing each; an incomplete listing never proves uniqueness. Records keep canonical locators, never short names or host labels.
- Never print a host's SSH target, a path or a remote URL in anything that leaves World (PR bodies, shared logs, other services); use the short name.
- Exit 7 is not exit 1: a caller must read before repeating; World never repeats a possible send or launch.
- No aliases beyond the phase-out; verb names in history, permissions and coverage stay unchanged.
- `set` goes through `world.command`, never straight to the runtime.
- Don't add extension verbs, flags or kinds (`--task`, `crew`, `seat`, `why`) here; each extension is its own change.
