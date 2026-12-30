# Harness usage data

The [World harness skill](harness-integrations.md) teaches agents to ask questions
and report work. Installing the Claude integration also registers a chained
subscription-limits tap for sessions started outside World. It preserves your
existing status line; uninstall restores it. Other integrations install only the skill.

World collects token usage on demand from supported harness session files by
default. The service owns the numeric records; Town and Board can both read
`world.usage.get`. Town's expenses boards read it: the city billboard (today
or 7 days), the expenses on each reception board and the Economy line on room and
table cards and the Town board's **Economy today** line; see [Town expenses boards](#town-expenses-boards). Existing Town
Summary spend controls still use their configured metrics provider.

The [analytics read and CLI](usage-analytics.md) add agent, project, room and daily
grouping, observed status time and known PR creation/merge counts over these same
sources. Both Unix TUI and core hosts use the numeric reader. Known same-host
connections count each session/day/model once across both runtimes; distinct SSH
aliases cannot prove physical-host equality and must be treated as separate
sources. Multiple live claims stay unattributed. Core uses explicit resume/session
arguments and Codex title evidence; missing session evidence never guesses from
cwd. Windows usage tools remain unsupported.

## Sources and inventory

| Harness | Host-local source | Accounting and evidence |
| --- | --- | --- |
| Claude Code | Projects under the Claude configuration directory | Assistant `message.id`, `message.model`, `message.usage` and timestamp; repeated response blocks preserve the highest observed counters once per ID. Existing crew usage tooling provides repository prior art. |
| Codex | `sessions` and `archived_sessions` below the Codex home | `session_meta`, `turn_context.model`, and `event_msg` token counts. Cumulative differences count once; an unknown starting baseline or decrease makes coverage partial. Plain and zstd rollouts are supported. |
| Pi | `sessions` below the Pi agent directory | Session header ID and assistant message entries: `usage.input`, `output`, `cacheRead`, `cacheWrite`. Entry IDs deduplicate responses; all logged branches represent incurred usage. |
| Gemini CLI | Session files under the Gemini temporary project directories | JSON conversations and JSONL records with session metadata and Gemini message `tokens`; message IDs deduplicate updates. Input cache is a subset; output includes thought tokens, while thought totals remain available as a subset. |

Source format references: [Claude hook transcript ownership](https://code.claude.com/docs/en/hooks),
[Codex accounting semantics](https://github.com/openai/symphony/blob/main/elixir/docs/token_accounting.md),
[Pi message types](https://github.com/badlogic/pi-mono/blob/main/packages/ai/src/types.ts),
and [Gemini recording types](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/services/chatRecordingTypes.ts).
These are format references rather than a promise that arbitrary future versions
will retain the same schema. Unsupported or invalid records disclose partial
coverage. Other detected harnesses report `unsupported`.

Local collection runs in a runtime-owned worker. A remote host needs nothing
but `sh` and the runtime: World runs the same collector itself and reads the
host's files through that host's own connection. A herdr-core host answers
`file.read` and `machine.exec` with an argument list (`sh` only for World's
fixed scripts, every path and value a positional argument); a Herdr TUI host
over SSH answers one quoted `sh` command per fact (`printenv`, `uname`, `find`,
`stat`, `realpath` or `readlink -f`, and `dd` for byte ranges). Each read lists
the harness folders once with `find … -exec stat`, then reads only the bytes it
parses: each range (at most 4 MiB) opens the file once on the host and copies
it with `dd` only when that open file is the one the collector verified, so a
link or file swapped in after the check is never read. Parsing happens in World; the parser cache for a remote host is
World's, in memory, and ends with the runtime generation. A core without
`machine.exec` reports usage unavailable; World never falls back to another
connection, and remote failures never select local files. Windows hosts are not
read. Harness roots honor
`CLAUDE_CONFIG_DIR`, `CODEX_HOME` and `PI_CODING_AGENT_DIR` on the transcript host.
Exact runtime-reported files must be inside those roots with a supported extension.
Reads share one descriptor for identity and numeric parsing, checked against
admitted file identity and containment before reading. Opening refuses symlinks
where supported; the descriptor identity check is required on every platform. JSON/compressed input limits
apply while reading that descriptor, including concurrent pathname replacement.

Each reader keeps a private per-file stat/offset and numeric parser cache on its
own host. Unchanged files need no transcript read; append-only JSONL reads resume
at the last complete line. Changed JSONL files check 4 KiB digest samples at the
head and just before the saved offset. A changed sample, shrink, inode change or
backward mtime rebuilds the affected session. Each UTC day also forces a full
rebuild. These bounded checks can miss a pathological same-inode growing rewrite
that preserves both samples until the daily rebuild; token observations and
prices remain estimates. Unchanged files require no transcript reads within that
day. JSON and compressed files are reloaded only when changed or rebuilt.
Canonical identity precedes projection, so preambles and copies share one reader.
Inventory favors bound files, then newest files. Older Codex dated directories
receive a bounded metadata scan: recent file activity is collected even after a
cold restart, while expired bodies stay out of numeric reads. Hitting discovery
capacity reports partial/truncated coverage. A directory date never proves source
absence or a title prefix unique; incomplete identity evidence stays unresolved.
Older metadata outside those trees may disprove uniqueness without adding expired
tokens.

## Read contract

Authenticated browser RPC:

```json
{"id":"usage-example","method":"world.usage.get","params":{"window":"today"}}
```

`window` is `today` (default) or `7d`. Both start at UTC midnight; `7d` includes
today and the preceding six UTC dates. The upper boundary is the observation
time and is exclusive. Midnight changes the query window without modifying
harness logs. A service restart rebuilds observations from available logs.

The response is typed by `shared/usage.ts`:

- `entities`: digest-derived `usage` IDs, connector, harness, exact model, UTC day,
  numeric counters, response count, first/last observation, estimate and source
  health. IDs derive from the qualified connection/generation and session/day/model;
  reads do not allocate durable ID records.
  Optional `reported_cost_usd` contains Pi's numeric `message.usage.cost.total`
  when every response in that row reports it. A missing/invalid cost remains
  unknown; reported cost is not an invoice or subscription charge. Claude and
  Codex token logs used here do not provide a dollar charge.
- Qualified host ownership (`connection_id`, `connection_generation`), plus
  `workspace_id`, `tab_id` and `pane_id` only for a unique current session/file
  match. A title prefix must resolve uniquely in a complete source inventory;
  cwd alone is insufficient. Unknown sessions and duplicate
  claims remain host-level `unattributed` usage. Topology changes invalidate
  cached pane attribution until the connector refreshes. More than 128 supplied
  agents disclose truncation and keep all usage host-level. A complete
  post-collection agent listing must preserve the initial claim set; unrelated
  activity-title changes and partial log coverage do not erase a valid binding. Changed,
  newly added or conflicting claims invalidate pane attribution for that read.
- `total`, `unattributed` and `rollups` for host, workspace, tab and pane. Each
  level projects all collected records before transport detail limits; do not add
  levels together. Host rollups include an `unattributed` subtotal for usage
  without a current room. This subtotal is already included in the host total.
  A seven-day read also supplies `today` (total, unattributed and rollups) from
  the same observation, and `price_table_version` names its table or is null.
  `details_truncated` means detail rows or non-host rollups were omitted to fit
  the frame; city and host totals remain intact.
  Stale entities remain visible but are excluded from current totals.
- `sources`: `available`, `partial`, `missing`, `stale`, `unavailable` or
  `unsupported`, with check/success times and `refreshing`. Missing records
  (`records: 0`, null cost) do not establish measured zero usage. Partial and
  truncated responses are lower-coverage observations, not complete expenses.
- `limits`: subscription limits per host, harness and configuration, independent of `window`.
  see [Subscription limits](#subscription-limits).
- `contexts`: how full each attributed agent pane's context is, independent of
  `window`; see [Context fill](#context-fill).
- `telemetry`: optional configured Prometheus/OTel rolling-24-hour comparison,
  explicitly excluded from the log totals. Its window differs from the UTC
  windows above. No OTel configuration is needed for harness-log collection.

Tokens have disjoint `input` (uncached), `cache_read`, `cache_write` and `output`
categories. `reasoning` is a subset of output and must not be added again.
`total_tokens` sums the four disjoint categories. Gemini tool-prompt tokens
contribute to input. `observation_span_ms` is the span between usage observations,
not CPU time, active working time or a billable duration. Timestamps come from
the source host; no external clock synchronization is claimed.

OTel with a matching harness message/turn identity can replace a missing log
observation, with logs winning on overlap. Scoped OTel totals may count only
where no log connector covers that scope at all. The current configured
Prometheus provider has neither qualified session/event identity nor UTC-window
evidence, so its totals remain comparison data. They cannot safely fill a pane
or host balance. No reported monetary metric is used as the token estimate.

## Subscription limits

With several configurations, `herdr-world usage`, Town and Board show separate
rows labelled by folder. The `folder` field carries the key and label. The host
asks for logins in one scheduled batch per harness. A refusal or sign-in
request affects only its own configuration. On macOS a custom configuration
without readable credentials has an unknown login state. Check the folder
using `herdr-world integration status`.

Each `limits` entry names a host (`connection_id`, `connection_generation`), a
harness and a `state`, with `windows` of `window_minutes`, `used_percent` (0–100)
and `resets_at` (milliseconds, or null), plus `observed_at` and `source`. When
the newest observation is a refusal, `windows` is empty and `reached` holds the
refused window's `window_minutes` (or null when unnamed) and its `resets_at`;
otherwise `reached` is null. `needs_sign_in` is true when the harness's login on
that host must sign in again (below); `reason` then says what to sign in to.

| Harness | Source | What World reads |
| --- | --- | --- |
| Codex | Codex session log (`codex-session-log`) | The `rate_limits` object on rollout `token_count` events: the `primary` and `secondary` windows (`secondary` may be null). Only the account-wide limit (`limit_id` absent or `codex`) counts. The newest observation in each configuration's admitted rollouts wins. |
| Claude Code | World status line tap (`claude-status-line`) | Claude Code passes `rate_limits` (`five_hour` and `seven_day`, each `used_percentage` and `resets_at`) only to its status line, and saves no limit levels to disk. When World starts a Claude agent from its launcher, it adds `--settings` with a status line command for that launch only: the tap. The tap writes the two windows' numbers and the time to `~/.cache/herdr-world/claude-status-line.json` for the default configuration or `claude-status-line-<key>.json` in the same directory for another configuration on that host (every Claude session writes the same file; Claude supplies no per-reading timestamp, so the tap captures its receive time before waiting for the process-owned `claude-status-line.json.lock` directory and compares it under that lock; the newest reading wins, including a lower percentage after a manual reset or credits with the same `resets_at`; an older received reading cannot replace newer values or their observation time, equal millisecond receive times follow lock order, and a later `resets_at` starts fresh while an earlier one never restores an old window), then runs your own status line command, if any, with the same input and prints its output unchanged. It finds yours by Claude Code's precedence below the flag: `.claude/settings.local.json`, then the launch directory's `.claude/settings.json`, then `settings.json` in `CLAUDE_CONFIG_DIR` (default `~/.claude`). Like Claude Code, it reads the local file at the canonical Git root (a linked worktree's main checkout) when you own that root, its `.git` and `.claude` on a host with user IDs, and otherwise in the launch directory. The per-launch tap only reads those files; explicit integration installation changes the user setting as described in the [integration guide](harness-integrations.md#claude-limits-tap). On World's own host the tap runs on World's executable (as Bun), so neither Bun nor Node is needed. On an SSH host World first asks for Bun, then Node; with neither, that launch gets no tap and your status line stays exactly as configured. The runtime starts from the root directory, so a project's `.env` or `bunfig.toml` never loads, and your command runs in the session's directory without the tap's own variables. Claude Code runs status lines with `sh`, or Git Bash on Windows; on Windows the tap runs yours with `bash` too. After `herdr-world integration install claude`, sessions started outside World (including Ranger) also use the tap unless a project or explicit setting overrides it. Without installation, only World-launched sessions have the tap. |
| Codex | Codex account (`codex-account`) | The same request Codex makes for its own status view: `GET https://chatgpt.com/backend-api/wham/usage` with the access token and account ID from Codex's own login (`auth.json` in `CODEX_HOME`, default `~/.codex`). World keeps `used_percent`, `limit_window_seconds` (as minutes) and the reset time of `rate_limit.primary_window` and `secondary_window`. An API-key login has no subscription windows and is skipped. See [Account reads](#account-reads). |
| Claude Code | Claude account (`claude-account`) | The same request Claude Code makes for `/usage`: `GET https://api.anthropic.com/api/oauth/usage` with the access token from Claude Code's own login (`.credentials.json` in `CLAUDE_CONFIG_DIR`, default `~/.claude`; on macOS without `CLAUDE_CONFIG_DIR`, its `Claude Code-credentials` keychain item). World keeps `utilization` and `resets_at` of `five_hour` and `seven_day`. See [Account reads](#account-reads). |
| Claude Code | Claude transcript (`claude-transcript`) | A refusal: an assistant record with `apiError: "usage_limit_reached"`, read from `apiErrorParams.rate_limit_info` (`resetsAt`, and `rateLimitType` as the window). A later answer in the same session cancels it. It reads "limit reached, resets …", never a percent. |

The Claude tap waits at most about half a second for another writer, then skips
that optional reading and runs your status command. An old lock is recovered
only when its owner process is confirmed dead; suspended processes and unknown
liveness retain ownership through publication. A reused process ID may delay
recovery until that process exits. The cache must be local to one host/process
namespace, rather than shared between machines or containers with different PID
views. Unknown legacy lock contents are left in place. Existing Claude sessions
keep their launch-time tap code; restart them to use the repaired protocol.

States: `available` is current. `stale` means the observation is more than three
hours old, a window's reset time has passed, or the latest read failed and the
last numbers were kept. `missing` means a successful read found no observation
on that host. No state is a measured zero or a full tank. For each harness the
newest observation from any of its sources wins (for Claude: account read, tap
reading or refusal); a refusal is stale once its reset passes. When a
harness's login on that host must sign in again (see below), every reading
observed before that answer, from any source, is `stale` with `needs_sign_in`
set and a `reason`; with no reading at all the state is `missing`, with the same
flag and reason. Every view and the CLI decide "Needs a sign-in" from the flag
alone and show it as "Needs a sign-in: <reason>" (`usageLimitReason` in
`shared/usageLimitText.ts`); none reads it from the reason's words. A reading observed after the answer (the harness itself read its
limits since) is current again. Pi and Gemini do not appear.

Limits are per host: each host shows only its own account's limits, read from
its own logs and its own login, because accounts can differ between machines.
Limits come from the same collector and cache as token usage and share their
bounds. Only World's own computer reads the tap's file; a remote host's Claude
limits come from its account read and transcripts. The collector reads the
tap's file only if it is a small
regular file (never a symlink) and validates every number again. Any other file, or
a failed read, marks Claude's source partial, so the last numbers stay as stale. Plan names, credit balances, limit names, account IDs and
other `rate_limits` fields are dropped on the transcript host; malformed or
future-dated windows are ignored. World never types `/usage` into a pane.

### Account reads

So the numbers stay current when no session has drawn a status line or written
a log, World also asks each harness's own account endpoint, through the login
that harness already holds on that host, exactly as the harness does for its
own usage view. Locally it runs in the worker. A remote host makes the request
itself with its own `curl`: a fixed `sh` script there reads the token from the
harness's own login file (on macOS, Claude's keychain item through `security`)
and hands it to `curl` only as header input (`-H @-`), so the token never
leaves that computer and World receives only the answer. That `curl` runs with
`-q`, so the host's own `.curlrc` (a `verbose` or `trace` setting) is ignored,
and its messages are discarded. Only where the host
has no `curl` does World read the login through the host's connection and make
the request, holding the token in memory for that one request. Either way the
token is used only as the request's header and is never logged, stored,
published or put on a command line. A host without the harness's login says so
in plain words ("… is not signed in … on this host"), with no error. Only
numbers are kept.

- When: only while a view or the CLI reads usage (Town's fuel gauge and summary,
  the observatory's Limits, `herdr-world usage`), at most once every 5 minutes
  per host and harness after a reading, and once every 15 minutes after a
  refused, missing or failed one. Connections known to reach the same host
  share one schedule. Nothing runs in the background. Numbers kept from an
  earlier account reading whose latest refresh failed (a rate limit, the
  network, or the whole host read) are `stale` until a newer observation
  replaces them.
- Credential: read from the harness's own file (a small regular file, never a
  link) or macOS keychain item into memory for that one request, sent only in
  its headers to that harness's own endpoint (redirects refused, 8-second
  deadline, 64 KiB answer cap), then dropped. It never appears on a command
  line, in an environment variable, a log, World's stores or its answer.
- Never written: World never writes a harness's login or settings files and
  never refreshes or rotates a token. An expired Claude login is not used. An
  expired or refused login reads "Needs a sign-in"; signing in again, or
  starting the harness once so it renews its own login, brings readings back.
- Kept: only the window lengths, percentages and reset times. Tokens, account
  IDs, emails, plan names, credits and the raw answer stay on the host and are
  dropped there; an unexpected answer is a failed read with no detail.
- A harness not set up on a host, or a host runtime without `fetch`, simply
  has no account reading; the other sources still count. On a remote host the
  endpoint judges an expired Claude login (it refuses it: "Needs a sign-in").
  A remote `curl` older than 7.55 (no `-H @-`) is not supported.
- Codex's credential store: World follows the top-level
  `cli_auth_credentials_store` in Codex's `config.toml` (default `file`). With
  `keyring` or `ephemeral`, or `auto` without an `auth.json` (Codex then keeps
  its login in the system keyring), World does not read the login: the limit
  says so with a fixed reason, never "Needs a sign-in", and its Codex session
  logs still count. With no reading at all its state is `unsupported`.

Separately from these host-level limits, each agent's own session can end
with a usage-limit stop: Codex's `rate_limit_reached_type` or usage-limit
error in its rollout, or Claude Code's limit refusal in its transcript (the
older `Claude AI usage limit reached|<time>` text counts too). The agent read
model (`agent_quest.list` and Chat's conversation) returns it as `usage_stop`
(`harness`, `at`, `resets_at` or null) while its reset is ahead and nothing
newer from the agent follows; Town shows that agent out of fuel (see
[Town usage notes](../openspec/specs/world-surfaces/town/notes.md)).

Town shows these as fuel gauges on the board sign and per host in the Summary;
see [Town usage notes](../openspec/specs/world-surfaces/town/notes.md). The board re-reads them every 30 seconds while it is shown,
so a new reading reaches the sign within about a minute. A harness reported as `unsupported` appears on the sign as
**not available** with its reason, never as an empty or full gauge; a
`missing` harness with agents in Town reads **no reading yet**, and one whose
login needs a sign-in (`needs_sign_in`) reads **needs sign-in** with its
reason. How old a reading looks (dimmed and "as of 09:24" after 30 minutes)
and which windows read "not reported" are decided in the browser.

## Context fill

Each `contexts` entry names one agent pane (`connection_id`,
`connection_generation`, `workspace_id`, `tab_id`, `pane_id`), its `harness` and
exact `model`, `used_tokens`, `window_tokens` and `observed_at`. Only a fresh
read with a unique current-session match produces an entry, under the same
attribution rules as pane usage; when a session has several files, the newest
observation wins. A failed or stale host has none.

`used_tokens` is the prompt of the session's newest response, what it carries
into its next turn:

| Harness | Prompt size |
| --- | --- |
| Claude Code | The newest main-thread assistant record's `input_tokens + cache_read_input_tokens + cache_creation_input_tokens`. Subagent (sidechain), API-error and synthetic records are skipped. |
| Codex | `last_token_usage.input_tokens` of the newest `token_count` event (cached input is part of it), with Codex's own `model_context_window`. |
| Pi | The newest assistant message's `input + cacheRead + cacheWrite`. |
| Gemini CLI | The newest Gemini message's `input + tool` tokens (cached input is part of `input`). |

`window_tokens` is the window the harness reported (Codex), else a small table
by model name: Opus 4 to 4.5, Haiku 4.5 and Claude 3 have 200,000; Opus 4.7
and later, Sonnet 5 and later, Haiku 5.5 and later and Fable have 1,000,000;
Gemini 2.5 and 3 have 1,048,576. Sonnet 4.x and Opus 4.6 also run as an opt-in
one-million variant (`[1m]`) that Claude transcripts do not record, so their
window is unknown and they have `window_tokens: null` rather than a guess. Any
other model has `window_tokens: null` too, and Town shows no bar for it. A
reading never says zero or full on missing evidence.

Town reads `contexts` every 30 seconds while it or an agent window is shown:
the peek and the window bar show the fill, and an agent at 85% or more looks
tired at its desk; see [Town usage notes](../openspec/specs/world-surfaces/town/notes.md).

## Town expenses boards

Town reads `world.usage.get` for its boards (`web/src/world/town/townExpenses.ts`):

Economy amounts use the bundled JetBrains Mono font with tabular digits on the
city, reception, room/table and Town boards, including compact phone signs.

- All Town economy figures share one seven-day service observation, including
  its today projection. The Town board's **Economy today · UTC · harness logs**
  uses exactly the city board's Today total and local price-table rule. The
  metrics provider is not used for this line. Both windows turn at UTC midnight;
  seven days contains today and six previous dates.
- The city billboard shows `total` for the chosen window, plus `unattributed`
  (usage tied to no pane). A building's reception board shows that host's `host` rollup
  and its three costliest `workspace` rollups (by cost when all are priced,
  otherwise by tokens), plus the host's no-workspace subtotal as
  unattributed. Each figure is one rollup level; levels are never added.
  Building totals sum to the city total. Unattributed means no uniquely linked
  current pane/room; it is already included, not another charge to add. Closed
  sessions can legitimately remain unattributed. Stale hosts contribute to neither
  window's current figures. A limited detail list says so without reducing totals.
- A reception's expenses use the connection's newest runtime generation in the read
  and never another connection's numbers.
- **Stale** means old counts were excluded. **Partial** means a source was
  incomplete or a read was cut short. Hover or focus **Hosts**
  on City expenses to see one row per computer for Today or 7 days.
  Each row uses Town's host name and combines usage across its connections.
  Click or tap to keep the panel open. **Updating** means a host read is in
  progress. **Missing** means World has no current data for that computer.
  The total includes tokens **not tied to an agent** or room and entries
  hidden from the detail list.
- With no priced row the cost stays null: "no price table" when no counted
  row has a table version, otherwise "some models unpriced". When only some
  rows are priced, Town, the Board and the usage CLI show the priced rows'
  dollars with the same note, for example "$7.79 est., some models unpriced".
  A phone's folded expenses sign and a room's row, with room for a few
  characters, show "$7.79+"; their label and tooltip say the note in full.
- After collection, a host with no available or partial source reads "no data", and the city
  board counts such hosts. A readable host with no records reads "none
  recorded". Neither is shown as zero.
- A failed re-read keeps the last read for at most five minutes, and never
  past the service's UTC midnight (its `observed_at` day plus the time since
  the read arrived), since both windows turn there. After that the boards
  and room cards read "out of date" and show no figures until a read
  succeeds.
- Boards re-read about once a minute while Town shows them and when the page
  regains focus or becomes visible; the shared store sends at most one read
  per window every 30 seconds.

Tests use the synthetic fixture in `web/src/world/testing/usageFixture.ts`,
which shapes reads like the service with example hosts, models and rates.
With `?scene=town-scale`, all Town economy readers use one synthetic observation
for the scene's Atlas, Nova and Zephyr buildings, including the Town board,
city billboard, reception expenses, room/table cards and Spend lens. The boards
say **TEST DATA**. Atlas and Nova sum to the city; Zephyr deliberately has no
data. Seven days is twice today's usage, and all estimates use the same
synthetic price table. No live usage read supplies these figures. Remove
`scene=town-scale` and reload to return to the connected hosts and their usage.

## Prices

Estimated dollars use one price list, in this order per model:

1. **Your own rates**, set in Settings → Integrations → Usage prices (City
   hall's expenses board links there from its (i) button). Rates are USD per
   million tokens for input, cache read, cache write and output. An older
   `world_usage_prices_v1` entry in the settings `custom` object still works
   until rates are saved in Settings, which then replace it.
2. **The daily price list**, when switched on in the same page: once a day
   World downloads LiteLLM's public price file from GitHub (a fixed address,
   no credentials, nothing about you sent). It is off by default; leave it off
   to stay offline. A download is limited to 16 MiB and 60 seconds and must be
   a price list naming Claude or GPT models. A failed download keeps the last
   good list and says when it failed; it is tried again after an hour. The
   kept list is `usage-prices.json` in the data folder.
3. **The built-in list**, shipped with each release from the same public file,
   so a fresh World shows estimated dollars at once.

A model is looked up as recorded, in lower case, without a provider prefix and
without a trailing release date. Unknown models leave estimated cost null
while retaining tokens. An aggregate's estimated cost sums its priced rows and
is null only when none is priced; `unpriced_records` counts the rows it
leaves out, and every view and the CLI say "some models unpriced" when it is
not zero. Each row reports the
price table version it was estimated with; changing prices reprices the
retained observations. City hall, the usage CLI (`Prices:` line) and Settings
show the same list and its date.

These are estimates at API prices, never a provider's reported cost, and the
two are never added. On a flat plan (Claude Max, ChatGPT Pro) the dollars are
what this use would cost at API prices, not what you pay. Discounts, taxes and
invoices are not included.

## Privacy, limits and lifetime

JSON is decoded transiently on the transcript host. The private cache keeps
file paths/stats/offsets and numeric parser context, with hashed session/response
evidence. No content or unfinished-line text is cached. A remote host's bytes are parsed
in World and dropped; only the projection is kept. The API
returns no paths, native session IDs, prompts, replies, reasoning, tool content
or raw filesystem/SSH errors. The service keeps no usage transcript archive.

Each refresh parses at most 128 exact bound files plus ordinary inventory within
a 384-file numeric work cap, with at most 64 ordinary files requiring parsing
per harness and 32,768 directory entries per harness. Every entry under a
harness's log folder counts, older logs and other files included, so the bound
fits folders that keep months of logs; a walk cut short says not every log was
listed, and the week's days without runs are then unknown. Unchanged cached files
reuse their numeric results without spending parsing slots. Later refreshes
spend those slots on remaining logs in the seven-day window, newest first;
earlier results stay in the shared host observation. A stable discovered week
that fits the remaining bounds is eventually covered across refreshes, rather
than repeatedly reading only its newest logs.
When resolving Codex title prefixes, a separate cap of 64 older identity-only
files keeps metadata discovery from crowding out current numeric observations.
That cap shares the existing read/deadline budgets; exhaustion discloses
truncation and refuses prefix attribution.
Depth is at most eight. Reads have a 10-second work budget, 64 MiB per plain or
decoded file, 16 MiB per compressed/JSON input, 256 MiB plain/input host budget,
500,000 lines and 32,768 response identities per session. Oversized/incomplete
lines, unreadable files and exhausted capacity are disclosed. A line-budget stop
leaves unparsed bytes retryable; retiring parser state also retires its cursors.
Daily rollups retain at most seven UTC dates, 1,024 rows and a 512 KiB numeric host response.

The service refreshes on reads, at most once per 30 seconds per runtime, with
up to four collectors concurrently and a two-second wait before returning the
current observation plus `refreshing`. One refresh runs up to eight collector
passes back to back, each with every bound above, while the window's logs are
left unread and each pass reads more of them than the last; a busy week is
then read in one refresh instead of one parsing allowance per 30-second read.
A pass that reads no further ends the refresh; the next read tries again. It admits 16 connections and returns at
most 128 detail entities, with a 768 KiB response budget below the 1 MiB frame.
Totals and rollups are computed from all admitted hosts' collected rows first.
Response capacity sets `details_truncated` and can omit non-host rollups, while
preserving city/host totals, host unattributed subtotals and both UTC windows.
Collection bounds still set `truncated` and disclose incomplete source coverage.
Fixed counts and deadlines bound work and do not promise full host history.
Each harness's source says how far back its logs were read: logs read, the
window's logs left unread so far (the newest are read first, and later
refreshes read further back), the time before which logs were left unread, and
whether the walk listed every log. Town's observatory names that part of the
week under This week and `herdr-world usage` prints it as "Logs read:".
The private cache admits at most 8,192 files and 32 MiB of encoded state, evicting
oldest session groups when either bound is reached. The same metadata, rewrite,
containment and daily verification rules apply to every retained file. UTC
midnight starts another bounded rebuild and drops expired numeric dates.
Runtime replacement, close or service restart drops the cache; bindings,
observations and progress are rebuilt. Continually changing logs, discovery,
cache pressure or response limits can still leave coverage incomplete; partial
or truncated never means unread logs contained zero usage.

To try a busy week without real transcripts or a running service, run
`bun scripts/preview-usage-week.ts` from the checkout. This testing-only fixture
creates and removes its own scratch harness home and uses the production
collector: 140 logs for each of Claude, Codex, Pi and Gemini, spread over seven
UTC dates. Three refreshes report 64, 128, then all 140 logs per harness;
the last read is complete. It never reads or modifies your harness homes.

One owned 20-second operation deadline covers identity discovery, collection,
decompression and claim revalidation. Runtime retirement, replacement and
service shutdown abort that work. Local workers terminate and report exit even
when a filesystem promise is blocked. A remote read runs each host command
with its own 10-second bound and at most 4 MiB of file bytes per command, inside
the same deadline; cancellation stops before the next command. Its result
passes the same numeric validation as a worker's. A replacement generation starts
independently of its cancelled predecessor; shutdown drains the owned resources before
finishing. A still-current source that times out reports unavailable and retains
its last bounded numbers as stale, outside current totals.

## Testing Town economy in a preview

Open the preview's Town with `?town-economy-preview=busy` appended to its URL.
The parameter is removed immediately and all expense boards say **TEST DATA**;
only this page load uses synthetic usage on the connected buildings. With at
least two connections, City expenses and Economy today show **1.2M tokens**;
the first two buildings show **900k** and **300k**, and seven days shows **1.8M**.
With one connection its building shows the full 1.2M. Hover or tap a board's
caveat line for **180k tokens unattributed**, a subtotal already included,
and a synthetic stale record stays out of totals.
This fixture includes cache tokens and Claude/Codex usage; it does not alter
agents, transcripts, settings or services.

Use `?town-economy-preview=unpriced` for **some models unpriced**, or
`?town-economy-preview=no-table` for **no price table** on both main boards.
Use `?town-economy-preview=midnight` to start just before UTC midnight: within
30 seconds both windows and the Economy line read out of date together.
Reload the URL without the parameter to return to live usage.
