# ask-answer-delivery notes

[Contract](spec.md). Navigation and usage guidance; contracts live in OpenSpec.

**Surfaces:**

- Needs you, agent ask/get and Chat answer delivery.
- Agent `ask ls [--json]` lists retained questions for the verified calling
  terminal, newest first, including closed questions. It follows `result ls`'s
  JSON line/envelope style; `age_ms` is time since creation. An owner dismissal
  remains `dismissed`, and a later withdrawal supersedes an answer or dismissal.
- Use `ask ls`, not `ask list`. Command-word-only questions fail quietly with a
  usage hint, including when supplied after flags or sent directly to World.
- Refused asks keep the service's reason, exit 3 and send no fallback alert.
  Unsupported platforms say "caller verification is unavailable on this platform".
  Ask JSON uses `recorded: true` for saved questions, `false` for confirmed
  rejection, and `null` when a lost or unreadable reply leaves recording unknown.
  Service/transport failures retain one Herdr fallback alert and exit 1; a
  recorded ask never falls back. There are no new browser controls.

- Answer attachments and Chat's shared files (#1837) use one upload store
  (`server/src/http/terminal-upload.ts`: `localUploadRoot`,
  `openPrivateUploadRoot`, the size limit and retention); shares copy into it
  through `server/src/features/shares/store.ts`.

## Result wakes

`herdr-world result --task ID "SUMMARY" --to AGENT` names a World agent ID or
unique name. Without `--to`, the existing started-by stamp supplies the receiver;
without either, the result stays an ordinary report. Only verified local callers
can name receivers, and no agent can owe itself. `result ls --owed` retrieves only
your unread results and marks exactly those received after successful stdout.
Another reader or a broken pipe consumes nothing.

World sends a fixed count and retrieval command, never the summary. Waiting new
results share a batch. Herdr-core uses native idle and draft admission for every
harness. Herdr TUI lacks checked draft preservation for this automatic input, so
it uses Needs you with that reason. A gone, replaced, unavailable or uncertain
receiver also retains its results there. If a receiver leaves after a wake was
delivered, its unread result also reaches Needs you, preserving the native receipt.
Possible sends never replay themselves;
receiving results makes no wake. On World restart unsent authority is retired;
possible sends stay uncertain and all unread results remain retrievable.

Needs you shows the result, receiver, state and reason in Town, Desk and Board;
`ls --json` carries the same published results. World owns the owed field and
outbox; runtime observations own original occupancy and native input admission.

**Code:**

- `server/src/world/answer-foreground.test.ts`
- `server/src/world/answer-dispatch.ts`
- `server/src/world/result-delivery.ts`, `server/src/world/world-cli-results.ts`
- `server/src/world/result-delivery.test.ts` (batching, receipt and admission), `server/src/world/result-recovery.test.ts` (restart and retention), `server/src/world/result-harnesses.test.ts` (every harness on both adapters), `server/src/world/testing/result-delivery-fixture.ts` (isolated storage and native runtime)
- `shared/worldResults.ts`, `shared/needsYou.ts`, `web/src/world/worldNeedsYou.ts`
- `server/src/storage/world-storage.ts`, `server/src/storage/world-writer.ts`, `server/src/storage/catalog.ts`
- `server/src/service/world-commands.ts`, `server/src/world/world-cross-view.test.ts`
- `web/src/world/NeedsYouItem.tsx`, `web/src/world/NeedsYouTab.tsx`
- `server/src/adapters/agent-input.ts`
- `server/src/adapters/agent-input.test.ts`
- `server/src/adapters/herdr-runtime.ts`, `server/src/connections/runtime.ts`
- `server/src/herdr-core/harness.ts`, `server/src/herdr-core/harness.test.ts`
- `server/src/herdr-core/ask-caller.ts`
- `web/src/world/town/AnswerDeliveries.tsx`, `web/src/world/town/AnswerDeliveries.test.ts`
- `web/src/world/town/answerOutbox.ts`, `web/src/world/town/answerOutbox.test.ts`
- `web/src/world/town/TownSummaryPanel.tsx`
- `web/src/world/terminalComposerRequest.ts`, `web/src/world/terminalComposerRequest.test.ts`
- `web/src/world/CoreTerminalComposer.tsx`, `web/src/components/TerminalView.tsx` (composer send in `web/src/components/useTerminalViewAttach.tsx`)
- `web/src/components/TerminalComposer.css` (shared editor styles for explicit desktop recovery)
- `web/src/world/AnswerDeliveries.browser.tsx`, `web/src/world/AnswerDeliveries.quick.browser.test.ts`
- `server/src/herdr-core/runtime.ts`
- `server/src/herdr-core/connections.ts`, `server/src/herdr-core/testing/core-world.ts`
- `server/src/herdr-core/recipient.ts`
- `server/src/herdr-core/native-send.test.ts`
- `server/src/herdr-core/process-group.ts`

- `shared/askCommands.ts`
- `shared/questionAsker.ts`
- `server/src/cli/world.ts`, `server/src/cli/world.test.ts`
- `server/src/cli/world-skill.ts`, `server/src/cli/integration.ts`, `server/src/cli/integration.test.ts`
- `server/src/world/world-cli.ts`, `server/src/world/world-cli-protocol.ts`
- `server/src/http/world-cli-endpoint.ts`, `server/src/http/world-cli-endpoint.test.ts` (platform refusal reasons and injected caller lookup)
- `server/src/world/caller-identity-darwin.ts`, `server/src/world/caller-identity-darwin.test.ts` (macOS caller inspection)
- `server/src/world/world-cli.test.ts`, `server/src/world/world-question-ownership.test.ts`
- `server/src/verbs/cli.ts`, `server/src/verbs/policy-baseline.json`
- `server/src/verbs/policy.test.ts`
- `server/src/config/data-paths.ts`
- `server/src/config/data-paths.test.ts`
- `server/src/world/ask-peers.ts`
  HTTPS siblings publish their public leaf in the private expiring report. Missing or mismatched trust prevents forwarding. See `server/src/http/local-world.ts`.
- `web/src/world/NeedsYouItem.tsx`
- `server/src/service/world-ask-peers.test.ts`
- `server/src/world/ask-peers.test.ts`
- `web/src/world/NeedsYouSiblingQuestions.dom.test.ts`
- `server/src/world/ask-recipient.ts`
- `server/src/world/ask-delivery-types.ts` (stable self-answer ownership and exact original-recipient checks)
- `server/src/world/answer-record.ts`, `server/src/world/answer-dispatch.ts`
- `server/src/world/answer-dispatch.test.ts`, `server/src/world/world-cli-location.test.ts` (self-answer refusal after moves)
- `server/src/storage/answer-delivery-crash.test.ts`
- `server/src/agent/answer*`
- `server/src/world/owner-alert-connection.ts` (which Herdr connection alerts for a herdr-core or unplaced asker)
- `server/src/world/owner-alert-connection.test.ts`
- `server/src/world/world-cli-asks.ts`, `server/src/world/attention-dispatch.ts`
- `server/src/herdr-core/ask-caller.test.ts`

**Pitfalls:**

- Saved answers and delivery acknowledgements retain their exact asker.
- A moved terminal still cannot answer its own question. Self-answer refusal
  follows its verified connection and terminal; delivery and acknowledgement
  retain the stricter captured recipient checks.
- A herdr-core default host makes the Herdr connection manager report the core
  ID as its default; never use `defaultId()` as an alert target (#1156).

## Foreground admission

Right before World types answers, Chat messages, notifications or prompts, it checks only the foreground process group's leader reported by the runtime. It uses the executable basename and ignores arguments. Shells, REPL interpreters, editors/pagers, ssh, sudo/su, database clients, tmux/screen/zellij and docker stop input. This includes shell scripts, bash --rcfile/--init-file/-o, node/python scripts and docker exec: arguments do not change the classification. Other executable names are allowed without matching the original agent session.

Children and MCP helpers are ignored. A shell started inside a live harness is a known limit: the harness leader still passes this check. World does no tty or /proc inspection for input admission. When the runtime provides no foreground information (including macOS, remote cores and a Herdr TUI without process info), this check preserves behavior before this PR. Existing connection, generation, terminal and delivery qualification still apply; missing foreground information does not override them.

In Reception > Outbox, **Not sent** names the refused program category in plain words. **Copy answer** copies the saved owner answer; the full `herdr-world ask get <id>` command reads it later. **Put in Terminal composer** opens that terminal's draft on desktop or phone and preserves existing text. It sends nothing; the owner reviews and sends explicitly. Refused deliveries and possible sends are never automatically replayed. Neither runtime makes the final OS foreground check and typing one indivisible operation.

The phone core Terminal keeps its Send controls open; desktop draft recovery opens them on request.
