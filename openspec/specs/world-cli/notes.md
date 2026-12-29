# World CLI notes

Contract: the active [world-unified-cli](../../changes/world-unified-cli/specs/world-cli/spec.md) delta (design only; nothing built yet). Design, tree, old-to-new map and open questions: [design.md](../../changes/world-unified-cli/design.md). Navigation guidance only; OpenSpec ignores this file.

**Surfaces:**

- CLI: `herdr-world VERB THING [facts]` with four groups (Talk, Any thing, Kinds, This computer). Names are `kind:name[@host]` or `@me`; `@host` is World's connection label, never a hostname; World stores the canonical `agent://w-<world>.world.internal/a-<id>` (other kinds: proposed `world://…/<kind>/<id>`). `help VERB` / `help TOPIC` explain each verb and flag in plain words, from the verb list. Step 1 adds `ls agents`, `runtime ls`, `agent read|wait|send|start`; step 2 renames to the one verb list with short help; step 3 adds `--task`, `ls assignments`, `why`. Exit codes 0/1/2/3/5/6/7, 7 = uncertain.
- Browser (Town, Desk, Board, Spaces, Needs you): step 2 owner-grant requests appear in Needs you; step 3 shows assignments and late marks on the giver's and taker's desks, results for a seat without a live holder in Needs you, and the Deliver button. All read from `world.snapshot`.
- herdr-app view (Herdr desktop app over a core's `herdr-app` document): `agent start` in a core room places the desk in that document like the browser's Start; `set`/`move` use the same versioned intents. Assignments are not shown there; a wake is visible as terminal input.
- Skills: the World skill for every harness (`herdr-world --skill`) is generated from the verb list in step 2 and teaches Talk, `ls`, `show`, `set` and `agent`; the Town master guide follows in step 4; step 5 adds the crew handover commands (`crew start`, `agent start --seat`, `crew queue`).
- Crew loop (step 5): the queue, who is owed what, retries, pacing and the wake rule run in World's one tick (injected scheduler, outbox effects), replacing the terminal-run crew loop. Packs carry rules and seats only; `pack check` refuses loops, timers and scripts.
- Harness adapters (step 5): a three-part adapter per supported harness beside the skill, installed by `harness connect`/`sync`, chained with the user's hooks: wake in (the harness's inbox, hook or notify; typed delivery with the occupant check as fallback), report out (stop hook asks World; otherwise `result` through the skill), launch guard (refuses launches around World from a crew seat; fails closed when World is unreachable). `harness ls` shows each part's state per harness; a seat needs a current launch guard.
- Old names and old address forms (`pane:`, bare names, plain `me`): notice in the rename release R, exit 2 naming the new command in R+1, gone in R+2; the updater, install script and Homebrew scripts switch to the new names in the same PR.

**Code:**

- `server/src/verbs/` (registry: declaration, policy, CLI verbs in `server/src/verbs/cli.ts`); the one verb list grows here.
- `server/src/cli/world.ts`, `server/src/cli/index.ts`, `server/src/cli/completion.ts`, `server/src/cli/world-skill.ts` (today's flat command list, completion and guide).
- `server/src/features/cli-catalog.ts`, `server/src/features/cli-contract.ts` (feature CLI folders; `agent` becomes one in step 1).
- `server/src/world/world-cli.ts`, `server/src/world/world-cli-ls.ts` (service side of `ls`, `history`, `undo`).
- `server/src/rpc/world.ts` (`world.launch`, used by `agent start`).
- `shared/worldNames.ts`, `shared/groups.ts` (published names; today's old Pod `agent://CONNECTION/NAME` form, rewritten by #1647), `server/src/world/world-cli-groups.ts` (today's target parsing).
- `server/src/cli/update-finish.ts`, `scripts/install-herdr-world.sh`, `scripts/homebrew-herdr-bootstrap.sh`, `scripts/homebrew-launcher.sh` (callers of `herdr status|upgrade` and `integration sync`; switched in step 2).
- `server/src/agent/chat-harnesses.ts` (every supported harness the agent verbs must cover).
- `shared/harnessRegistry.ts`, `server/src/cli/integration-sync.ts` (step 5: per-harness, per-part adapter support and its install, beside the skill and status-line tap).
- `server/src/world/attention-dispatch.ts` and the outbox (`server/src/storage/world-schema.ts`): where step 3's wake and step 5's tick actions run as recorded effects.
- `server/src/storage/world-schema.ts`, `server/src/storage/catalog.ts` (`results`, `outbox`; step 3's assignment record, pending owner approval).

**Tests:**

- `server/src/verbs/cli-entry.test.ts`, `server/src/verbs/policy.test.ts` (registry and permissions).
- `server/src/cli/completion.test.ts`, `server/src/cli/index.test.ts`, `server/src/cli/world.test.ts`.
- `server/src/rpc/world-launch.test.ts` (launcher).
- `server/src/world/world-cross-view.test.ts` (step 3 publishes assignments here).

**Pitfalls:**

- Never fall back to another connection; a changed generation refuses.
- Never guess a name: several matches exit 3 listing each; an incomplete listing never proves uniqueness. Records keep canonical URIs, never short names or host labels.
- Exit 7 is not exit 1: a caller must read before repeating; World never repeats a possible send or launch.
- No aliases beyond the phase-out; verb names in history, permissions and coverage stay unchanged.
- No view-side copy of assignments; `set` goes through `world.command`, never straight to the runtime.
- A wake is news only for a new result occurrence; lateness is shown, not typed.
- Acknowledgement is per occurrence: reading `blocked` never acknowledges a later `done`; the assignment state (`uncertain`/`open`/`closed`/`withdrawn`) is separate from reading.
- Adapters hold no rules, state or loop; World decides. Crew seats fail closed when World is unreachable, and a seat on a harness without a current launch guard is refused.
- A harness adapter part is `supported` only after its isolated check with the real harness; until then the typed wake and `result` through the skill are the fallbacks.
