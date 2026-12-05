# Proposal for Herdr: a session-bound agent summary

Status: proposed outgoing contribution, not yet posted upstream. Checked against
Herdr 0.9.5 and the upstream `master` source on 4 December 2026.

## Summary

Herdr panes already carry a lot about their agent: its kind, its state and its
native session (`agent_session`). They do not carry a short line about *what the
agent is doing now* that every Herdr client can show and that ends with the
session it describes.

This proposal asks for two small additions to `pane.report_metadata`:

1. **A session guard.** A new optional `applies_to_session` parameter. Herdr
   accepts the report only while the pane's current agent session matches it. It
   drops what that report set as soon as the session changes. A clear sent with
   the guard is then safe: it can never remove a newer session's value.
2. **A well-known summary key.** Herdr documents one token key, `agent_summary`,
   as "what this agent session is doing now, in one line". Every client may show
   it, and the built-in sidebar can show it on agent rows.

Both additions fit the existing model. The guard works like the
`agent` and `applies_to_source` guards that presentation metadata already has.
The key is an ordinary metadata token with a documented meaning. Neither adds a
new verb.

## What Herdr has today

From the 0.9.5 schema (`PaneReportMetadataParams`) and `src/terminal/metadata.rs`:

- **Presentation fields:** `title`, `display_agent` and `state_labels`.
  - They are stored per `source`.
  - Two guards hide them: `agent` must equal the pane's effective agent label,
    and `applies_to_source` must hold the pane's hook authority.
  - They take an optional `ttl_ms` (1 ms to 24 h) and can be cleared with
    `clear_title`, `clear_display_agent` and `clear_state_labels`.
  - Herdr drops them when the terminal respawns, but not when a new session of
    the same agent starts in the same pane.
- **Metadata tokens:** `tokens` is one flat key/value map per terminal.
  - `null` or an empty value clears a key.
  - A terminal holds at most 32 keys, and a request sets at most 16.
  - Keys use `[A-Za-z0-9_-]` and are at most 32 characters long.
  - Values are trimmed, stripped of control characters and silently cut at
    80 characters.
  - `source` only orders reports by `seq`; it does not own a key.
  - Tokens end with the terminal, and a restored session keeps none.
- **Pane info:** `pane.get` and the pane events expose `title`,
  `display_agent`, `tokens` and `agent_session` to every client.

A summary can already be written as `title` or as a token. What is missing is a
binding to the **agent session**. The agent guard matches the agent *kind*, so a
summary written for one Claude Code session is still shown after `/clear`, after a
resume of another conversation, or after a new `claude` process starts in the same
pane. A TTL only bounds how long the wrong line stays.

## How one client works around it today

Herdr World, a browser client for Herdr, lets an agent publish its own summary:

```sh
herdr-world task-summary "Reviewing the parser change"
```

The command (`server/src/herdr/task-summary.ts` in Herdr World):

1. Reads the calling pane with `pane.get` and requires a complete `agent_session`.
2. Normalizes the text: whitespace is collapsed, control characters removed,
   credential-shaped values redacted, and the result cut at 80 code points
   with `…`.
3. Calls `pane.report_metadata` once, with source `herdr-world:task-summary` and
   two tokens:
   - `task_summary`: the text;
   - `task_summary_session`: a SHA-256 fingerprint of the pane's
     `agent_session` (`source`, `agent`, `kind`, `value`).
4. Sets `ttl_ms` to 15 minutes by default and at most 24 hours.

When World reads a pane (`shared/worldFacts.ts`), it shows the summary only if the
stored fingerprint equals the fingerprint of the pane's *current* `agent_session`.

This works for World, but it has three costs:

- **Only World can read it.** Any other Herdr client — the TUI sidebar, a
  plugin, another tool — sees a `task_summary` token, but cannot tell whether it
  belongs to the session in the pane now. It has to re-implement World's
  fingerprint or show a stale line.
- **It cannot be cleared safely.** The session check and the write are two
  socket calls. If the agent exits and another session starts in between, a
  clear (`task_summary: null`) would remove the *new* session's summary,
  because tokens are one flat map per terminal. World therefore refuses
  `--clear` and relies on the TTL.
- **The race also affects writes.** A summary computed for one session can land
  after a new one has started. World's fingerprint hides it, but other clients
  do not have that check.

## Proposal

### 1. `applies_to_session` on `pane.report_metadata`

An optional parameter, `applies_to_session`, holding an agent session id as Herdr
reports it in `agent_session`. On the CLI it is `--applies-to-session ID`.

Herdr checks the guard in the same server step as the write:

- If the pane has no agent session, or its session id differs, Herdr rejects the
  whole report with a distinct error, for example `agent_session_mismatch`, and
  includes the observed session id. It changes nothing.
- If the session matches, Herdr applies the report as it does today. Everything
  the report set — tokens, `title`, `display_agent`, `state_labels` — is
  remembered as bound to that session.
- When the pane's agent session changes or is released, Herdr drops every value
  bound to the old session and emits the normal `pane.updated` event.

Clears need no new verb. A clear sent with the guard (`--clear-token
agent_summary --applies-to-session S1`, or `--clear-title --applies-to-session
S1`) only takes effect while S1 is still the pane's session, so it cannot remove
a value written for S2.

Herdr has declined several compare-and-act requests (`pane close` and
`agent stop` with a session or PID precondition, `hc send --if-session`). This
proposal is narrower. It changes only presentation metadata, which is already
guarded and already expires. It never closes, stops or types into anything.

### 2. A documented `agent_summary` key

Herdr documents one well-known token key:

- `agent_summary`: what this agent session is doing now, in one line. Plain text,
  at most 80 characters (the existing token limit), with no secrets.

The rules are deliberately small:

- Herdr does not write it or change the token limits.
- A reporter **should** send it with `applies_to_session` and a `ttl_ms`, so it
  ends with the session and does not outlive the work it describes.
- Clients **may** show it wherever they show the agent. The built-in sidebar may
  offer it as a row token for agent rows.

A token is preferred over `title` because `title` already means "what to call
this pane" and users set it for their own reasons. A summary changes every few
minutes and should not replace a name the user chose.

### Synthetic example

`$PANE` is a pane holding a Claude Code session with id `sess-a1` (all ids here
are made up).

```sh
# The agent reports what it is doing, bound to its own session.
herdr pane report-metadata "$PANE" --source example-reporter \
  --applies-to-session sess-a1 --ttl-ms 900000 \
  --token agent_summary="Reviewing the parser change"

# Any client reads it back with the session it belongs to.
herdr pane get "$PANE"
#   "agent_session": { "agent": "claude", "value": "sess-a1", ... },
#   "tokens": { "agent_summary": "Reviewing the parser change" }

# The user runs /clear; Claude reports session sess-b7.
# Herdr drops the summary bound to sess-a1 and emits pane.updated.

# A late clear for the old session changes nothing.
herdr pane report-metadata "$PANE" --source example-reporter \
  --applies-to-session sess-a1 --clear-token agent_summary
#   error: agent_session_mismatch (observed: sess-b7)
```

## What World would do once this exists

- `herdr-world task-summary` writes `agent_summary` with `applies_to_session` and
  keeps its TTL. It drops the separate fingerprint token.
- World offers `task-summary --clear`, sent with the guard.
- World keeps reading its old `task_summary` / `task_summary_session` tokens for
  older Herdr versions until those versions leave its supported range.
- The Herdr TUI and other clients can show the same line without knowing about
  World.

## Open questions for maintainers

- Should the guard match only the session id (`agent_session.value`), or also the
  agent kind and session source, as World's fingerprint does today? Matching the
  id alone is simpler; matching all three protects against two agents that
  happen to reuse an id.
- Should session-bound values also be dropped when the agent is released but the
  session stays recorded for resume?
- Is `agent_summary` the right name, or should well-known keys share a prefix
  (for example `herdr_`) so they cannot collide with user tokens?
