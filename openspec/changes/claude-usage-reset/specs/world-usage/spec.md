## MODIFIED Requirements

### Requirement: Subscription limit observations

The usage read SHALL report, per qualified host, the newest subscription-limit observation each supported harness persists on that host: each window's length, percent used and reset time, and the observation time.

#### Scenario: Limit data privacy and freshness

- **WHEN** World reads subscription-limit observations
- **THEN** It SHALL carry no account IDs, plan names, credit balances, credentials, prompts, paths or raw provider errors. An observation older than three hours or past any window's reset SHALL be stale; a host with no observation SHALL be missing; a harness that persists no usable limits record SHALL be unsupported with a fixed reason. None of these SHALL be presented as zero or full.

#### Scenario: Codex reports limit windows
- **WHEN** a Codex rollout on a host records token counts with primary and secondary rate-limit windows
- **THEN** that host's limits list both windows from its newest such record, attributed to the Codex session log

#### Scenario: Multiple Claude sessions report one reset window

- **WHEN** Claude taps report comparable percentages with the same reset time
- **THEN** the host observation retains the newest received reading, including
  a lower percentage after a manual reset or credits with the same reset time;
  a later reset replaces an earlier window and an older reset cannot restore it
- **AND** the tap captures its receive time before waiting for the file lock
  because Claude supplies no per-reading timestamp; an older received reading
  cannot replace newer values or their observation time, equal receive times
  follow lock order, and contention may skip an optional reading
- **AND** absent reset evidence remains incomparable rather than an invented
  window

[Q55](../../../verification/contracts/claude-tap-lock.md) checks the repaired
publication protocol with positive model and real-filesystem conformance; the
original issue #1086 counterexample remains a rejected fault control.

#### Scenario: Unix TUI Claude launch prepares settings

- **WHEN** World launches Claude through a Unix TUI shell
- **THEN** it prepares only its generated tap settings as a private,
  content-addressed file on the selected local or SSH host over a non-PTY
  process and passes a short `--settings` path; user settings stay unchanged
- **AND** preparation or path validation failure prevents tab creation and
  agent launch; retry can reuse a complete prepared file, while concurrent
  equal-content preparations publish the same complete content atomically
- **AND** Windows retains inline settings and core retains its native argv path

#### Scenario: Usage-limit stop and stale fuel display

- **WHEN** a current transcript reports a usage-limit refusal or a limit reading ages
- **THEN** a stopped agent's out-of-fuel explanation derives from that current
  refusal, and a gauge older than fifteen minutes shows its age; past its
  source's short age (thirty minutes) its levels dim, it reads "as of" its
  observation time and it never raises the low indicator alone; the existing
  three-hour and reset rules still determine staleness, and missing is never full

#### Scenario: Fuel names what it cannot show
- **WHEN** a current reading lacks one of its harness's windows, or a harness
  has agents in Town and no reading from any host
- **THEN** the gauge names the absent window as not reported, and Town names
  the harness as having no reading yet, each with what refreshes it, rather
  than leaving either out

#### Scenario: Claude sessions outside World report through the installed tap
- **WHEN** the user explicitly installs the Claude World integration and starts a new Claude session without a project status line override
- **THEN** the chained status line records the same numeric limits as the per-launch tap and preserves the previous command's input and output; uninstall restores unchanged settings byte for byte, including absence, while preserving intervening user edits

#### Scenario: Claude reports limit windows through World's status line tap
- **WHEN** World starts a Claude agent and Claude Code passes rate limits to that agent's status line
- **THEN** a per-launch status line command records the five-hour and weekly windows on that host and runs the user's own status line command with its output unchanged, without writing the user's Claude settings files, and that host's limits list both windows attributed to the Claude status line

#### Scenario: Claude refuses work at its limit
- **WHEN** the newest Claude limit record on a host is a usage-limit refusal whose reset is in the future
- **THEN** that host's Claude limit reports the limit reached until that reset, attributed to the Claude transcript, with no percent, and becomes stale once the reset passes

#### Scenario: Concurrent Claude taps retain comparable maxima through publication
- **WHEN** Claude sessions publish readings that rise in receive-time order with the same reset time, including a writer suspended immediately before replacing the limits file
- **THEN** committed comparable readings never decrease; a later reset starts fresh and an earlier reset never replaces a later one

#### Scenario: Concurrent Claude taps accept a newer same-window reset
- **WHEN** Claude sessions publish readings with the same reset time and a newer received reading has a lower percentage
- **THEN** committed observation times never decrease, the newer reading replaces
  the old maximum, and an older received reading cannot overwrite it, including
  a writer suspended immediately before replacing the limits file

#### Scenario: A Claude tap owner is suspended or dies
- **WHEN** another tap encounters an owned limits transaction
- **THEN** elapsed age alone never authorizes reclamation; a live or unverifiable owner retains ownership through file publication, a confirmed-dead owner can be recovered without removing a replacement owner's lock, and contention skips the optional reading after a bounded half-second wait while preserving the user's status command

#### Scenario: Limits age or disappear
- **WHEN** the newest observation passes a window's reset, grows old, cannot be refreshed, or its logs are removed
- **THEN** it is reported stale, or missing once a successful read finds none, and Town shows stale or no gauge rather than a level
