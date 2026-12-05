# World usage projection evidence

Requirement authority: issue #213 and the approved
[current World usage contract](../../openspec/specs/world-usage/spec.md).
This extends Q38's read-only numeric observation consumer; accepted runtime lease
and verb-policy models continue to supply operation authority.

## Properties derived before implementation

- A repeated source response contributes once. Cumulative Codex counts contribute
  only a known nonnegative delta; unknown initial baselines cannot be assigned
  wholesale to the latest model or current day.
- Disjoint input/cache/output counters sum once. Reasoning remains a subset of
  output. Invalid or absent values are unknown coverage, never invented usage.
- Only one current qualified session/file binding can name pane, tab and
  workspace. Unknown/duplicate claims remain host-level; replacement runtimes
  never publish a retired collector's fresh result.
- Source failure preserves explicit stale evidence outside fresh totals; empty
  observations with missing sources do not prove zero spend.
- Host-wide Claude installation chains a previous status line once, preserving
  its input/output and restoring unchanged settings bytes (including absence).
  Reinstallation and removal retain intervening user edits; malformed settings
  and unsafe recovery files cannot overwrite the user's configuration.
- A building total is no greater than the city total for the same observation;
  host totals sum to the city. Unattributed is a subtotal, not an added charge.
  Detail/frame clipping cannot reduce collected balances or erase valid bindings
  solely because log coverage is partial. Activity-title changes without a session identity change do not change claims.
- UTC query boundaries reset today and preserve the bounded seven-day rollups.
  Seven days includes today from the same observation; Town's Economy and city
  Today share this observation and the exact-model local pricing rule.
  Source and response capacity limits disclose truncation and preserve frame
  admission. No raw content, native session IDs, paths or errors enter output.
- Unknown prices preserve tokens and null estimates. OTel comparison data cannot
  change canonical log totals without disjoint-scope/event identity evidence.
- Subscription limits are the newest numeric Codex `rate_limits` observation per
  host: window length, percent used, reset time and observation time only. Plan,
  credits, limit names and other limit IDs never leave the host. A failed read
  keeps the last observation as stale; an observation past a window's reset or
  three hours old is stale; no observation is missing, never zero or full.
  Claude's observation is the newer of World's status line tap reading
  (numbers only, a small regular file below the host user's home) and a
  transcript refusal (`usage_limit_reached` with a reset time), which reads
  "limit reached" without a percent and is stale once its reset passes. The tap
  is added per launch with `--settings`, never written to Claude settings
  files, and passes the user's own status line output through unchanged.
- A pane's context fill is the newest main-thread prompt size of the one
  session uniquely bound to it on a fresh read, with the harness's reported
  window or a model-name table. Numbers, the exact model and digests only
  leave the host; an unknown model, or one whose window the log cannot settle,
  has no window, and duplicate claims, stale
  hosts or retired generations produce no entry rather than zero.
- Closing the service drains its collectors and fences further publication and
  resources before storage closes; reads never allocate durable identity records.

## Direct evidence choice and bounds

Deterministic parser and service matrices exercise the actual numeric adapters
and all relevant lease transitions. A new state machine would duplicate a pure
projection while the existing runtime manager remains the source of lease
authority. Direct evidence is selected for numeric projection. The separately bounded
[Claude tap ownership model](claude-tap-lock.md) covers publication/recovery;
it does not expand the numeric projection or platform claims.

- `server/src/usage/projection.test.ts`: response deduplication, cumulative
  high-water recovery, model/cache conventions, unknown baselines and UTC bounds.
- `collector.test.ts`: synthetic production parsers, copied preambles,
  retryable complete-line offsets, bounded continuity samples/daily rebuilds,
  parser/cursor budget recovery, bounded cache eviction and exact byte
  accounting, newest-first parsing admission, seven-day backfill of 140 logs
  per token harness over three bounded refreshes with no unchanged rereads,
  retained cached runs through interrupted work, append/removal and UTC rebuild,
  a log folder above the former 2,048-entry walk bound listed whole,
  verified-descriptor containment, old-date activity and conservative
  prefix ambiguity across current and older evidence. Generated programs also run
  under Bun/Node and after minified bundling.
- `reader.test.ts`, `host.test.ts`: the persistent local Worker cache, exact
  host selection, incomplete claims, cancellation/deadline termination,
  invalid/idle reply failure teardown and exit ownership.
- `remote-reader.test.ts`: a remote host with only `sh` and the runtime (no
  Bun, Node or Python) read through a Herdr TUI `sh` line and herdr-core
  `machine.exec`/`file.read`, matching the local collector; World's per-reader
  cache across reads; BSD `stat`; a signed-out host; the account request made
  by the host's own `curl` with a synthetic token only in its header input
  (never its arguments, a command or the result), and World's request only
  without `curl`; a transcript swapped for a link after its check is never
  read; a 9 MiB whole-file read in ranges under core's 8 MiB answer cap;
  Windows refused.
- `summary.test.ts`: maximum 16-host/128-pane/seven-day frame clipping preserves
  city, host and today balances, including disjoint cache/reasoning counters.
- `web/src/world/town/townEconomy.test.ts`: shared-window refresh, UTC rollover,
  pricing reasons, building partitions and fixture/board agreement.
- `service.test.ts`: host isolation, rollups, unique complete revalidation, lease
  replacement, stale/missing sources, windows, deterministic IDs without writes,
  estimates, telemetry exclusion, frame limits and shutdown; one refresh's
  backfill passes stop when complete, without progress, at eight passes or on
  close, each under its own collector deadline.
- `limits.test.ts`: Codex limit parsing (null secondary, missing and malformed
  windows, foreign limit IDs, future timestamps), newest-per-host collection
  locally and through the generated host program, reply validation and staleness;
  Claude refusals (cancelled by a later answer, malformed and future-dated
  records, no account fields) and the tap reading versus refusal precedence,
  including rejected and symlinked readings, locally and in the host program; a
remote host never reads the tap's file (`remote-reader.test.ts`);
  `service.test.ts` covers per-host limit states and failed-read retention.
- `context.test.ts`: per-harness prompt sizes (sidechain, API-error, synthetic
  and future records skipped; an older line never wins), the model-window
  table, collection locally and through the generated host program, and reply
  validation; `service.test.ts` covers unique fresh attribution, unknown
  windows, duplicate claims and failed hosts.
- `claude-tap.test.ts`: the tap records only numbers, keeps the highest
  reading per window when sessions write out of order (a later `resets_at`
  starts fresh, an earlier one never replaces it) and serializes
  read-merge-replace under a process-owned nonempty lock directory (an
  interleaved tap cannot lower it; a waiting tap merges with the holder's commit;
  only confirmed-dead processes are recovered and delayed cleanup cannot remove
  a replacement's directory); `quint/claude-tap-lock.test.ts` exercises the
  suspension boundaries, including the final check/rename interval, finds the user's status
  line by Claude Code's precedence without recursing, and as a real program
  passes the same input to it and its output and exit code through unchanged;
  Claude launches retain their per-launch settings, including chaining through an installed host-wide tap.
- `server/src/cli/integration-claude.test.ts`: host-wide installation, update,
  exact restoration, edited/missing/malformed settings, backup and registration
  damage, source-span preservation, real script output/exit/input forwarding,
  per-launch composition and missing-runtime fallback. Direct filesystem and
  subprocess scenarios exercise this local installation contract; it adds no
  runtime ordering or authority transitions to the maintained Quint models.
- `server/src/rpc/usage.test.ts`: real verb admission, window validation, socket
  revocation and absence of default-runtime routing.
- `server/src/terminal/herdr-client.test.ts`: cancellation destroys the owned
  one-shot socket; a pre-aborted read opens none.

Run the complete consumer set with:

```bash
bun run test server/src/cli/integration-claude.test.ts server/src/usage server/src/rpc/usage.test.ts web/src/world/town/townEconomy.test.ts web/src/world/town/townExpenses.test.ts web/src/world/town/townPlaceSummary.test.ts
```

Existing runtime, service shutdown, OTel and verb consumers remain mandatory.
The shared pre-push gate runs the selected non-browser consumers and static
checks; CI retains the required complete behavioral verification selection.
Tests do not establish live SSH fleet availability, arbitrary future harness
schema compatibility, synchronized source clocks, full history beyond budgets,
actual provider charges or performance deadlines on every host.

## November writer assessment

The read-only projection assessment above does not prove the Claude tap writer's
stale-lock commit protocol. [Q55](claude-tap-lock.md) records the model and real
counterexample for #1086; its safety claim stays pending. Immutable launch-settings
preparation is separately assessed in [Q56](launch-preparation.md).
