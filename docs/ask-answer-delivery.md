# Delivering saved ask answers

A new `herdr-world ask` from a verified local Linux caller can receive its saved
answer in the original supported Chat session or herdr-core terminal even
without `--wait`. The binding
is captured when the ask is created; legacy and unverified records are never
backfilled. `herdr-world ask get ID` remains the retrieval path on every platform.

Recording an answer commits its immutable occurrence and one reference-only
`world.ask.deliver-answer` intent together. The dispatcher waits three seconds,
then uses Chat's existing guarded input path for TUI agents. For a verified
core caller, it uses core's own `terminal.send`: no forced input, caller
parameter or harness side channel. A fresh native terminal read checks the
original program and foreground immediately before sending. Foreground
changes refuse delivery; a lost reply remains uncertain and never replays.
Core's queued-send window after World's check remains upstream Q3.
Core asker bindings include the mirror's program occupancy: even identical
PID/argv fields cannot make a restarted program the original asker. A core
connection reconnect also retires automatic input and CLI-ack authority;
`ask get` still reads the saved answer without rebinding the replacement. An offline original host stays
pending; a changed or ended session records not sent. A definite refusal before
input may wait and retry. Once a send might have happened, recovery is opaque:
uncertain remains visible and is never automatically repeated.

World restart ends the original recipient's dispatch authority. Current Herdr
cannot prove native runtime continuity across that restart, even when connection,
generation, pane, terminal and session values match. Unsent delivery records not
sent; a possible send remains uncertain. The saved answer and history survive;
retrieve it with `herdr-world ask get ID`. **Send again…** still requires a current
eligible original recipient and cannot authorize a replacement runtime.

Town Summary’s **Outbox** keeps recovery reachable without
reopening the question or inflating Needs you. Reception has one compact Outbox
row for unconfirmed/not-sent answers to check; waiting-only deliveries stay in
Summary and the original host's `✉N` letter tag. Full cards live in Summary.
An exact status read can show a temporary **Sent** receipt after resend, or
**Received by CLI** for that distinct proof, without implying agent reading.
**Send again…** requires explicit
possible-duplicate confirmation and always rechecks the original recipient.
**Dismiss** or **Cancel send** stops delivery while preserving the answer. Neither action
can change an active send or apply to a stale answer/attempt.

The verified original asker acknowledges the exact observed answer and attempt
only after successful stdout output. Broken pipes send no acknowledgement. Lost
acknowledgements and read/send races can duplicate output. Chat's native receipt
proves queuing to its reported session, not execution or model reading. Current
Herdr has no operation key or atomic expected-session prompt; no downstream
deduplication is assumed. Dismissals send no pane text. Ordinary Chat and terminal
sends remain direct and nonqueueable.

See the [deployment and backup guidance](DEPLOYMENT.md#durable-questions-results-and-backups),
[change design](../openspec/changes/ask-answer-delivery/design.md), and
[verification contract](../verification/contracts/ask-answer-delivery.md).

## Results owed to agents

Use `herdr-world result --task TASK-42 "Finished and verified" --to AGENT`, where
AGENT is the receiver's World agent ID or unique name from `herdr-world ls --json`.
Omit `--to` to use the sender's existing started-by stamp. Only verified local
callers can name receivers. A self-receiver is refused; an unaddressed result is
kept without input. `herdr-world result ls --owed` reads your unread results and
marks just the successfully printed records received. General listing does not
consume anyone's results. A lost receipt leaves them retrievable.

World wakes with only a fixed count and that command. New reports join one
waiting batch, regardless of their summary text. Herdr-core uses its native
idle/draft admission. The Herdr TUI adapter cannot safely preserve typed drafts
for automatic wakes, so it retains results in Needs you with that reason. This
limit applies to every harness; a transcript reader alone grants no input
authority. Needs you also shows gone, replaced, offline and uncertain receivers.
No uncertain wake automatically replays. World starts and chooses no work.

Results and wake entries use the existing SQLite stores. Unread owed results,
including a batch's anchor, never leave to make room at the 1,000-result limit.
Receiving a result creates no wake. Restart preserves results and possible-send
uncertainty; native runtime continuity after restart is not assumed.
