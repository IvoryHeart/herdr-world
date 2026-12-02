# History synchronization

`createAgentSessionHandlers` shares a per-connection projection cache across
History, summary, transcript preview, and ATIF export. Concurrent requests share
in-flight reads/projection; raw preview prefix reads/downloads stay separate.

## Pane-scoped Codex launches

The mobile agent launcher defaults to `codex --no-daemon` (Codex 0.163.0+).
Install or update the Herdr Codex integration on the agent's host; starting,
resuming or forking a conversation in this mode lets its hooks inherit the
selected pane's environment. Custom launch commands must keep the flag.
Already-running shared-daemon sessions should be closed normally and resumed
with `codex --no-daemon resume <session-id>`; their transcripts stay in place.
World does not start, stop or upgrade the external Herdr runtime during a source sync.

For Bash or Zsh, optionally source the attributed `scripts/codex-herdr.sh` from a
stable checkout or copy in the shell's startup file. Inside Herdr it applies the
same flag to commands typed directly, including resume/fork. It preserves
arguments and existing aliases, explicit remote connections and shared-server
management commands; outside Herdr it delegates unchanged. World does not edit
shell configuration automatically.

World retains its explicit session-link compatibility path, thread-title
precedence and read-only daemon inference described below. A pane-scoped launch
improves hook association; it does not bypass conversation fingerprint checks.

## History terminal input

The Details drawer's Chat view adds `AgentHistoryComposer`, sharing the runtime-
qualified in-memory Message draft and single-submission lock with the terminal.
It types into the captured pane through the connection client; a retired client
refuses sending and restores the draft. Image uploads use the same-origin,
connection/generation-qualified route. Late successful paths remain in the
original draft. Working, blocked or unknown agent states require a separate
**Send anyway** activation; repeated Enter cannot confirm. Codex also requires
confirmation when its status is unknown, absent or unrecognized. The primary AgentChat
continues to require session-fingerprint authority and supplies its own receipts.

## Cache and consistency

The cache retains at most 16 sessions, four recent History revisions per session,
and an estimated 32 MiB of values. Admission counts UTF-16 strings and structural
overhead without serialization, conservatively recounting shared values.
Oversized/deep projections are served but not retained; transient parsing memory
is not included in the estimate.

Refresh resolves/stats the session. Path, provider, session, file identity,
size/mtime, change metadata, and provider descriptors invalidate projections.
For local JSONL transcripts (including compressed rollouts), refresh also reads
the content and compares its SHA-256 digest. Same-size rewrites with identical
timestamps therefore update Chat, quests and usage stops. Unchanged content reuses
the parsed projection; changed content is parsed from that same read. Only the
digest is retained, not another transcript copy. Content read once its change
and modification times are two seconds old vouches for that exact stat: until
the stat changes, refresh is one stat call, so reading every agent's desk on a
status change does not reread every transcript. Any later write gives a later
change time. SSH reads continue to use the
remote file metadata to validate cached projections.
A post-read stat triggers up to three retries on change. Errors invalidate data;
incomplete JSONL records wait for later changes. This is not a filesystem
transaction: later writes appear on the next refresh. Coarse remote metadata may
still miss same-size in-place rewrites over SSH.

To try the local rewrite case without a real usage limit, run
`bun server/src/agent/testing/usage-stop-preview.ts` and open its printed URL.
Click **Read Chat**, **Rewrite with expired reset**, **Read quests**, then
**Read Chat**. Both final reads show `usage_stop: null`. This testing-only preview
uses an in-memory transcript with fixed metadata and no Herdr connection.

## Codex rollout storage

History, Chat, transcript previews and ATIF exports read both Codex JSONL
rollouts and cold rollouts compressed as `.jsonl.zst`, including archived
sessions. ID and title discovery treat both forms as one transcript and prefer
plain JSONL when both exist. Reads follow compression and later materialization
without changing Codex's files. Original-file downloads retain compressed bytes
and the `.jsonl.zst` filename; previews and conversation entries are decoded.
For SSH connections, the World service decodes the selected host's bytes; the
remote host needs no Python or zstd command. Connection, generation and session
identity rules remain the same.
Compressed SSH prefix reads transfer at most 1 MiB. If the requested decoded
prefix cannot be obtained within that budget, the read fails instead of
fetching the rest of the rollout; full conversation reads remain separate.

## Version 2 protocol

Send `history_version: 2` to `agent_history.get`, optionally with the last accepted
`cursor: { epoch, revision }`. Legacy callers receive conversation-only `messages`.

| Mode | Response |
| --- | --- |
| `snapshot` | `entries` replaces the window. Missing files/sessions yield empty snapshots. Invalid/expired cursors, connection replacement, eviction, file replacement, or truncation reset this way. |
| `delta` | `base_revision`, `upserts`, `removed`, plus complete ID `order` only when membership/order changes. No `messages`, `entries`, or trajectory. No-change replies keep revision with empty changes. |

The window holds the latest **200 conversation entries**, including errors;
associated tools do not count toward the limit. Eviction emits removals; raw/ATIF
exports remain complete. IDs identify projected occurrences/tool calls, **not
durable source records or ATIF step numbers**. Full-window comparisons handle
provider representation changes; synthetic timestamps remain stable within a
cached file generation. Clients accept replies only against the request cursor
and current pane/connection lease.

`agent_history.get` with `before` (an entry ID) and an optional `limit` (1–200
conversation entries, default 200) reads older entries instead. It returns the
page just before that entry, cut like the window and redacted like it:
`{ epoch, entries, has_more }`. Clients keep a page only while `epoch` matches
their cursor's. An entry that is gone is an error; refresh and try again.
`agent_history.entry` reads entries older than the window too.

History refreshes every four seconds only while open and visible, without
overlapping requests. Cards cap default DOM content at 4,000 characters; full
tool details open as escaped text. Names/call IDs associate results without
moving them from their transcript positions.

## Chat and Codex session binding

<a id="chat-and-explicit-codex-links"></a>

Codex title IDs remain the strongest evidence: add **Thread ID** with `/title`
to identify the conversation even when shared-daemon hooks report the wrong
pane. A title never falls back to an older report while its ID is unresolved.
Conflicting reports from multiple panes are withheld.

Without a title or reported session, World queries the selected runtime's
existing Codex app-server through `codex app-server proxy`. It never starts a
daemon, resumes a thread or changes a session. It reads active thread metadata
from `thread/list` with state-store-only lookup and complete bounded pagination.
The directory must match exactly, with just one Codex pane in that directory
and one loaded interactive thread. The thread's creation/update times must be
valid, its activity must be within ten minutes, and its runtime status must
agree with the pane. Changed pane evidence, another claimant, incomplete results,
unavailable daemons and ambiguous matches show no inferred conversation.
Unknown source or parent metadata makes discovery unavailable; only validated
noninteractive or child threads are excluded. Pagination completes only at a
null cursor, including when an opaque cursor is an empty string.
Recently updated unloaded interactive threads also count as competitors. An old
unloaded thread is excluded only when its timestamps are valid.

World sees panes in the selected Herdr connection. Other Herdr sessions or
terminals outside Herdr can share the daemon and its Codex home, so an unseen
client can still make a guess name the wrong conversation. Use **Thread ID** in
`/title` or an explicit session link when identity matters.

Each quest snapshot shares one proxy with bounded per-directory listings and
checks the pane set again after those listings. Thread and page budgets apply
separately to each directory, so unrelated saved history cannot exhaust them.
The proxy's shared deadline retains completed directory listings; unfinished
directories remain unavailable. A malformed transport invalidates the batch.
Successful evidence lasts only for that
snapshot; concurrent identical reads may share a request. Unavailable discovery
backs off for 60 seconds per directory within that connection and runtime
generation, showing no guess during the backoff. Quest polling and single-pane
Chat/History reads have separate backoff state, so a failed snapshot cannot
suppress an interactive lookup. A new generation starts with empty discovery state.

This evidence is a **guess**, never proof of client identity. History records
`session.source: codex-daemon`; Chat records its confidence as
`session_binding: guessed`, with no session fingerprint, composer or answer
buttons. Every snapshot recomputes the inference, and World never persists it
as a link. To reply, use the Terminal, add the thread ID to the title, or make
an explicit link below. Local and Unix SSH discovery use only their captured
runtime; a failed remote lookup never searches this machine's daemon or files.
Older Codex versions without `proxy` retain title and explicit-link support.

For Claude Code on Unix SSH hosts, the Herdr-reported session UUID is looked up
in the selected host's `~/.claude/projects/`. Exactly one top-level project
transcript must match. The existing SSH adapter reads its contents for both
History and Chat; lookup errors or ambiguous matches never search local files.

Chat presents conversations with paired tool calls/results and the same minimap
as Ranger. Timeline retains individual records and filters. Both use the bounded
History window; Chat loads older pages as you scroll back, while the minimap
and Timeline do not fetch older records. Inspector navigation
closes before Composer panels and terminal screens, while transient menus close
before navigation.

**Link Codex session** accepts a full UUID, resolves its readable metadata on the
selected runtime, and previews directory, path and update time before confirmation.
Local and Unix SSH lookup searches active and archived Codex sessions using that
runtime's Codex home using shell/file utilities, without requiring Python 3;
remote lookup never falls back to a local transcript.
Windows SSH History remains unsupported. Preview tokens expire after five minutes,
are single-use, and bind the pane's terminal, foreground process/group, existing
session and transcript identity. Confirmation rechecks these witnesses and the
captured runtime before reporting the link, then verifies Herdr retained it.
The external runtime has no atomic process-and-link guard: a process change during
the final RPC cannot be excluded. Keep the intended Codex conversation open and
refresh/re-preview after a change; linking replaces the association for all viewers.

## Message filters

The Session header offers counts, details, transcript preview, raw export, and
refresh. Info toggles metadata/messages in wide and compact layouts, preserving
filters/selection; session changes return to messages.

User/Agent start enabled; Tool starts disabled. Agent includes assistant errors;
Tool includes calls, outputs, and errors. Button counts reflect the unfiltered
window; the header shows visible/total when filtered. Minimap/numbering follow
visible entries, but hidden entries still update and exports remain complete.
Type filters survive pane switches/reopening while mounted, not reloads;
**Show all types** restores all message types.

Search combines type filters with case-insensitive literal matching across full
loaded text, not just card previews. Redacted tools become searchable only after
explicit loading; search never fetches older messages or tool payloads. **Reset
filters** clears search and enables all types. Search resets on pane/connection changes.

Click a card's header/text/background for details; Copy stays separate. Timestamps
use local `MM-DD HH:mm`, prefixed with `YYYY-` outside the current year.

![History filtered to tool calls and outputs using synthetic data](screenshots/history-tool-filter.png)

## Consistency and resource limits

Changed files still require **full JSONL reads and provider projection**: no
incremental parser, byte cursor, database, or new transport. Raw previews/full
ATIF exports can remain large; cache limits are not exact JavaScript heap bounds.

## Claude continuations, Pi and Oh My Pi

On SSH hosts, Claude UUID lookup uses `CLAUDE_CONFIG_DIR/projects` when
configured, otherwise `~/.claude/projects`, and requires a unique match under that
host's project root. Local lookup retains its existing `~/.claude/projects`
behavior and chooses the newest matching file; local UUID discovery does not
use `CLAUDE_CONFIG_DIR`.
Project-directory symlinks are followed on the selected host. When Claude writes a
continuation beside the reported session, History follows only unambiguous
top-level session metadata within a bounded prefix. Nested tool arguments and
malformed records do not establish a continuation. Queued messages are
shown separately until they are consumed, alongside World's compaction and task
notices. Remote reads retain their owning connection and never search local files.

Pi sessions can be inferred from their working directory when native session
metadata is absent. These are read-only guesses: they do not establish a session
fingerprint, composer or permission to send. Local Oh My Pi (OMP) transcripts are
also supported; this does not add SSH discovery for OMP. Replies and answers still
require World's current native session binding.

Long transcripts keep World's existing bounded projections and lazy older-history
pages. SSH reads reuse verified cached bytes and retrieve appended text; file
replacement, changed prefixes or compression require a fresh read. This changes
transfer behavior without changing the browser's history/frame limits.
