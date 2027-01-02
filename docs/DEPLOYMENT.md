# Installation and deployment

Herdr World is one Bun-compiled service and same-origin Web/PWA application. It
connects to one or more separately running Herdr servers through local sockets or
OpenSSH. Users do not install Roamgate or a remote World bridge.

Session cookies use a private random signing key kept in
[World's vault](#worlds-vault) in the World data directory. It persists across restarts and rotates when the
configured credentials change, invalidating existing sessions. Management
commands do not create or rotate signing keys.

One running World owns its data directory. A second World started on the same
directory stops with `the data folder … is in use by World (pid …, port …)`
instead of overwriting the first one's files. To run another instance, such as
a development or preview World, give it its own directory with
`HERDR_WORLD_DATA_DIR=/path/to/folder`. Every World data file then lives there
unless a per-file override below names another path. Copy `connections.json`
and `settings.json` into the new folder if the instance should reach the same
Herdr hosts; never share the vault (`vault.json`, `vault.key`), `session-standin.json`, `web-push.json`, Board or
ledger between running instances. Set it in the service's environment file to
move the managed service: `herdr-world auth`, `url` and `service install` then
use the login token in that folder. The lock is `instance.lock` in the data
directory; a lock left by a World that is no longer running is taken over.

### Durable questions, results and backups

`world.sqlite` in that instance's data directory holds agent questions, answers,
task-result notices, undo history, the attention outbox, agent profiles, chimes,
auto-sync runtime status and Board state. One in-process worker
owns it; SQLite uses WAL and `synchronous=FULL`. Responses acknowledge a durable
commit. Grouping up to 32 operations or 5 ms reduces synchronization frequency;
these settings do not promise a particular response latency on every platform.
Configuration, connections and secrets remain private files. The version-3
`connections.json` stores hosts with runtime discovery records alongside the
existing runtime profiles. Local profiles and identical SSH destinations group
without renaming runtime IDs. See [host discovery and API](host-connections.md)
for CLI use, migration and rollback constraints.

Usage analytics saves bounded numeric daily status history in private
`usage-activity.json` beside `world.sqlite`. Include it in an instance backup to
retain observed time; token history rebuilds from the harness logs. Open status
intervals never resume after restart, and unobserved time stays unknown. See
[usage coverage](usage-analytics.md#meaning-gaps-and-limits).

At startup, World checks `boards/world-ledger.json` (or the configured
`HERDR_WORLD_LEDGER_PATH`). Before importing a changed file, it makes a private,
byte-identical `<ledger>.<content-hash>.sqlite-import.bak` beside it. An unchanged
file causes no import writes. Changed legacy files contribute only missing IDs;
existing SQLite records take precedence. Historical imports create no alerts or answer sends.
The original remains untouched. An unreadable legacy file is reported in the
local service log and left alone; World uses its current store, and checks again
after the file is repaired.
New questions from a verified local Linux CLI caller capture the original
connection, terminal and supported Chat session. Recording an answer atomically
adds a reference-only `world.ask.deliver-answer` intent; it stores no second copy
of the text. After a short grace period for CLI retrieval, World uses Chat's
current lease, session and input checks to submit the saved answer. An offline
host stays pending and is rechecked on return. A changed, ended or unverified
asking session records not sent, leaving `ask get` available. Existing questions
are not backfilled, and dismissals send no pane input. CLI callers on other
platforms, SSH callers and asks without a supported verified binding remain
retrieval-only.

After World restarts, existing alert and answer intents cannot submit to Herdr:
the current protocol supplies no native boot witness, and a recycled generation
or matching session label does not establish runtime continuity. Provably unsent
intents record not sent; possible sends stay uncertain for manual resolution.
Missing legacy authority also refuses dispatch. Questions, answers and receipts
are retained, with `herdr-world ask get ID` available for retrieval. New alerts
and newly captured recipients have authority for the current World run only.

A possible pane send is **opaque**: after a crash or lost receipt World records
uncertain and never automatically repeats it. Town Summary’s Outbox exposes
those deliveries
separately from unanswered questions. A compact Reception row counts only
unconfirmed and not-sent answers to check; waiting-only deliveries leave the
rail hidden. Each original host’s reception sign also shows its saved-answer
letter count. Only you can authorize **Send again…**,
with an explicit possible-duplicate confirmation and the same original recipient,
or **Dismiss** or **Cancel send**, preserving the answer. Old decisions and acknowledgements
cannot settle a newer attempt. A successful `ask`/`ask get` writes its answer to
stdout before acknowledging receipt as the verified original asker. A failed
stdout write sends no acknowledgement; a lost acknowledgement can leave a pane
delivery pending or uncertain, so duplicate output remains possible. Herdr
provides no operation-key deduplication or atomic expected-session prompt. A
queued receipt proves submission to that reported session, not agent execution,
model reading or exactly-once delivery. Alerts to you remain harmless-repeatable
and may retry independently.

Both paths now use the same versioned, fenced outbox. Each attempt gets the
current service incarnation and a new attempt number, and re-resolves the
captured connection/session before dispatch. Unsupported operation versions
remain blocked for an explicit recorded migration; upgrading preserves receipts
and external handles. The [effects guide](world-effects.md) describes recovery
and the internal read contracts. No new browser control or workflow authoring
API is introduced.

The database location always follows the instance data directory; the legacy
ledger override selects the import source.

For a consistent backup, stop this World service, then copy its entire private
data directory, including any SQLite WAL files and the configuration/secrets it
needs. Back up an overridden legacy import source separately while migrating.
Never copy only a live `world.sqlite`: committed data can still be in its WAL.
Restore into a private directory with the service stopped. Before a future
schema upgrade, World makes a private `world.sqlite.v<old-version>.<8-random-base32>.bak` snapshot. Each upgrade
keeps a new snapshot, so restoring and upgrading again preserves earlier copies.
An older binary refuses an unsupported newer schema. Restore that matching
snapshot with the service stopped, after preserving the current whole-directory
backup. Never overwrite a live database or mix WAL files from different copies.

A binary predating SQLite uses the retained JSON and cannot see newer SQLite
answers. On upgrading again, World merges missing legacy IDs; it never overwrites
an existing SQLite record. Conflicting edits to the same record require explicit
reconciliation from the preserved backups. Keep the JSON, content-hash import
backups, schema snapshots and your backups private. Remove migration backups
only after verifying the upgrade and deciding that their rollback/reconciliation
history is no longer needed.

The change log retains at most 10,000 change references and expires them after
24 hours on writes; an expired cursor or one from a previous service start must reset. It records IDs
and tombstones, rather than another copy of question text. Open questions and
unresolved attention intents survive independently. Finished attention entries
are removed with their retained domain records.

The service commits a dispatch claim before showing an alert for you on its
captured connection's current runtime. No alternate connection is selected.
`shown: true` finishes delivery. Definite `disabled`, `no_foreground_client` or
unknown refusals finish without retry. `busy`, `rate_limited` and a missing
current lease defer the alert with backoff from 30 seconds to 30 minutes. Each wait is armed for at most 60 seconds
and rechecks wall time on wake, including after sleep. A removed connection is refused. Closing an ask cancels its pending alert.
Timeouts and interrupted dispatch become visible `uncertain`; alerts for you may
retry under the same backoff because duplicates are harmless. Reception shows
failed/uncertain delivery on the saved question; `ask get ID --json` includes its
evidence. Alert updates refresh that evidence without announcing the question
again or changing its attention count.

An answer is stored before acknowledgement and remains retrievable with
`herdr-world ask get ID`; use `--wait` to wait for it. No pane-answer sends are queued by this foundation. Pane delivery without `--wait`, including visible uncertainty and your
resend/close decisions, is the [planned PR 2](ask-answer-delivery.md). An uncertain
pane-answer attempt must never automatically replay.

Optionally set `HERDR_WORLD_PIN` to 6–12 ASCII digits for convenience login on a
trusted private network or VPN. Keep password/token recovery available. PIN login
has separate per-client throttling and a global cooldown after ten failures;
that cooldown does not block password/token login.

### Board storage

Board notes, strings, appearance, layout preferences, interest and relations live
in separate `world.sqlite` tables. The Board, Town, Spaces and CLI keep their
existing controls and document/revision protocol. Saved strings, appearance,
qualified tab colours and terminal interest use the existing identity bindings;
layout positions, pins, folds and workspace/host colours remain native-keyed
preferences. Runtime claims remain in memory.

Before the first Board import, World preserves exact `boards/board.json` bytes
(or `HERDR_WORLD_BOARD_PATH`) beside the source as
`<source>.<sha256>.sqlite-import.bak`, private to the service user. Rows, bindings
and the completion marker commit together before the listener starts. A missing
source initializes an empty Board once. The override selects the legacy import
source; new Board writes go only to the instance database. Later starts ignore
all retained JSON versions, including malformed ones, and never restore deleted
notes or overwrite SQLite edits.

Malformed initial input or an unsafe/conflicting backup stops startup without
partial Board data. Preserve the source and backup, repair the source or safely
move a conflicting backup aside, then restart. World never overwrites a
conflicting backup. Recover the migrated Board from a stopped, consistent
whole-directory backup as described above. A binary predating this migration
sees only retained JSON; its edits are not reimported when upgrading again.
Reconcile such edits explicitly from preserved copies. Do not delete SQLite
import records to force a replay.

### Agent profile storage

Agent profiles, chimes, pending legacy terminal settings, their per-connection
import flags and the Town master revision watermark live in `world.sqlite`.
The profile editor and launcher use the same controls as before. Live terminal
profile choices and master tokens remain in Herdr; restoring a World backup
never makes its old settings authoritative over an already imported connection.

On the first start using this store, World reads `agent-profiles.json` (or
`HERDR_WORLD_AGENT_PROFILES_PATH`) and preserves exact bytes beside it as
`<source>.<sha256>.sqlite-import.bak`, private to the service user. The rows and
completion marker commit together before startup exposes profiles. A missing
source seeds the starter profiles once. Later starts ignore the retained source,
even if it changes; edits go only to SQLite and deleted starters stay deleted.
The override now selects an import source, not a second writable store.

Malformed initial input or an unsafe/conflicting backup stops startup without
partial profile data. Preserve the source and backup, repair the initial source
or move a conflicting backup safely aside, then restart. World never overwrites
a conflicting backup. After successful import, recover profiles from a stopped,
consistent whole-directory backup using the procedure above. A binary predating
this profile migration sees only the retained JSON; its edits are not reimported
after returning to the newer binary. Reconcile such edits explicitly from the
preserved copies rather than deleting SQLite import records.

### Auto-sync runtime status

Auto-sync schedules, enabled switches, intervals, checkout paths and host
configuration remain in `settings.json`. Last-run time, outcome, message and
branch live in `world.sqlite`, keyed by the existing connection-qualified
settings key. The settings RPC combines configuration with committed status, so
the existing auto-sync controls and last-run display work as before. A background
run never rewrites configuration, and a configuration change cannot overwrite
its recorded result. Git operations keep their existing runtime and dirty-tree
checks.

At the first start using this store, World preserves exact settings bytes as a
private `<settings>.<sha256>.runtime-status-import.bak`, then imports only the
four status fields and its completion marker in one transaction. Configuration,
`custom` values and secrets are not copied into SQLite. The original file stays
untouched. After import, service configuration writes remove historical status
fields from the JSON. Pre-start CLI edits retain legacy fields until the service
can import them. A missing source initializes an empty status store once; later
JSON edits never restore or replace SQLite status.

Malformed initial settings or an unsafe/conflicting import backup stops startup
without partial runtime rows. Preserve the source and backups, repair the initial
settings or safely move a conflicting backup aside, then restart. After import,
use the stopped whole-directory backup procedure above for recovery. An older
binary sees retained JSON status; edits or results it records are not reimported
when returning to this store. Runtime status is local history, not proof that a
Git effect and its record committed together: a crash between them can leave the
previous result and a later scheduled run. Runtime field claims remain in memory.

## Requirements

- A supported Linux, macOS or Windows release, or Bun 1.4.4+ for a source build.
- A running **Herdr TUI**, **herdr-core**, or both. See the
  [runtime support table](../openspec/specs/herdr-core-runtime/notes.md#runtime-support) for versions and limits.
- OpenSSH on the World service's Linux/macOS host for SSH connections.

Runtimes remain external. Disconnecting or removing a profile leaves their
agents running.

## Herdr compatibility

The [runtime table](../openspec/specs/herdr-core-runtime/notes.md#runtime-versions) names the verified Herdr TUI
range, legacy protocols and herdr-core baseline. Herdr TUI setup verifies the
pinned platform checksum before installation. After a TUI upgrade, run
`herdr integration install codex` on that host to refresh older Codex hooks.

In **Manage connections**, each host has its own running Herdr version and
protocol check. **Check version again** reads that exact connected host; the
result expires after one minute. Disconnected, unreadable or malformed results
stay **unknown**. A timeout does not mean Herdr is too old. An unavailable or
expired identity cannot establish compatibility, and a running server's version
does not identify the installed executable.

This connection view explicitly leaves upgrades **unavailable**: it has not
verified the installed binary, a strictly newer compatible update target or safe
handoff/supervision. It offers no remote update command and performs no update.
An exact socket or session scope alone does not establish update safety. Herdr
0.9.5's [native updater](https://github.com/herdrdev/herdr/blob/v0.9.5/src/update.rs)
has no pinned-target/dry-run command and stable/preview selection is not a
strictly-newer guarantee. Existing local installation controls
below retain their separate verified-target and supervision checks. Never use the
local updater as a fallback for a remote host or downgrade a newer running server.
See the [synthetic reference views](images/herdr-compatibility.md) at five sizes.

Herdr 0.9.0 provides **Local navigation** per browser and connection. Older
connections use **Shared navigation**. Pane topology, terminal sizes, and
same-tab pane focus remain shared even with Local navigation. Workspace/tab
creation needs a connected source terminal, except that an empty session can
create its first workspace.

OSC 52 clipboard writes on Herdr 0.9.0 follow the foreground recipient, which
cannot prove the originating pane. Browser clipboard permission and the active
terminal context still apply; do not treat clipboard delivery as pane isolation.

## Install a release

On Linux or macOS:

The documented installation commands register World's systemd user service or
macOS LaunchAgent, start World now and enable it at login. The standalone
installer then runs `herdr-world open`: it opens your browser signed in, or with
no screen prints World's address and a 6-digit code. Run `herdr-world open` again
any time; `herdr-world pair` adds a phone. Existing service config, tokens and data
are preserved. An installed but stopped service stays stopped; automatic setup
refuses a service belonging to another installation or a user-written definition.

Set `HERDR_WORLD_NO_SERVICE=1` in the installing terminal to keep service setup
and handoff manual. It is independent of `HERDR_WORLD_SKIP_HERDR=1` and
`HERDR_WORLD_SKIP_INTEGRATIONS=1`. With the Homebrew command below, export the
variable before the whole command. Run `herdr-world` yourself after opting out.
If the user manager is unavailable, installation keeps the package and reports
the failure with `herdr-world service install` as the retry command.

A fresh standalone install keeps an installed Herdr TUI or herdr-core. With
neither installed, it installs herdr-core, starts it now and at login, and saves
its connection. With only core already installed, run `hc server start`; World's
first run discovers it, saves `core-local` as its default and shows its agents
without adding a connection by hand. Discovery uses core's standard state directory
and `HC_SESSION` (otherwise `default`), honors `XDG_STATE_HOME`, and never starts
core or changes its login item. Saved connections/defaults and explicit Herdr
socket, session or SSH settings take precedence. With the Herdr TUI installed,
World keeps its existing local discovery; add core through **Hosts → Manage
connections → Add herdr-core** if wanted.

Rerun the installer to upgrade: like `herdr-world update`, it upgrades the Herdr TUI,
refreshes its harness integrations and installed World plugin, then restarts the
running World service using that executable (systemd on Linux, launchd on macOS).
Output reports updated or current components and whether the service restarted,
or why it did not. Restart an unmanaged World process yourself.

Put `HERDR_WORLD_SKIP_HERDR=1` before `sh` to leave Herdr and its integrations/plugin
alone while still restarting World. To undo the World replacement, run
`herdr-world rollback`; this leaves Herdr and integrations as they are. Once
the new World has started, its data may be too new for the previous version:
rollback then refuses and changes nothing. See
[Roll back an update](#roll-back-an-update).

Every standalone installer run and `herdr-world update` also discovers supported
harness configuration folders and installs or refreshes World's skill for each
one, including Claude's chained limits tap. Output names each harness and its
removal command. Set `HERDR_WORLD_SKIP_INTEGRATIONS=1` before `sh` below (or
before `herdr-world update`) to keep World's integrations manual. This is
independent of `HERDR_WORLD_SKIP_HERDR`: neither option implies the other.
`herdr-world integration uninstall <harness>` keeps an integration removed on
later installs and updates, until you explicitly install it again. User-owned
skills are refused and Claude's previous status line is chained and restored on
uninstall. See [integration paths, shared skills and isolated checks](harness-integrations.md).

```bash
curl -fsSL \
  https://github.com/IvoryHeart/herdr-world/releases/latest/download/install-herdr-world.sh \
  | HERDR_WORLD_VERSION= sh
```

Set `HERDR_WORLD_VERSION=X.Y.Z` to install a specific release, or
`HERDR_WORLD_INSTALL_DIR=/usr/local/bin` to choose another directory. Windows users
download the matching x64 or ARM64 archive and checksum from the release, extract it,
and run `herdr-world.exe`.

World is already running on Linux/macOS. The default is <http://127.0.0.1:8787>.
Open it directly or install it as a PWA. PWA mode removes browser chrome; it is not
offline mode and the World process must remain reachable.

For 0.2.0 and newer releases, install the same version through Homebrew on macOS
or Linux, or npm on any supported desktop platform:

```bash
brew trust --formula IvoryHeart/tap/herdr-world IvoryHeart/tap/herdr-world-rc
brew install IvoryHeart/tap/herdr-world
```

Homebrew formula definitions execute Ruby with your user privileges. Run the trust
step only if you accept both IvoryHeart formulas, including their future updates.
Homebrew loads the RC formula for stable's conflict check; it does not install RC.
This grants formula trust rather than whole-tap trust. See
[Homebrew's trust policy](https://docs.brew.sh/Tap-Trust). Run `brew update` if
`brew trust` is unavailable. Choose standalone or npm if you decline this trust.

Finish Homebrew setup in the same terminal:

```bash
herdr-world service install --automatic
```

For npm instead:

```bash
npm install --global --foreground-scripts @ivoryheart/herdr-world
```

Choose one channel. Homebrew uses the published platform archive; npm installs a
small launcher and the matching platform binary. npm needs Node.js 22.14.0 or newer
and optional dependencies enabled. Homebrew installs only World into its keg,
without a mandatory `herdr` formula dependency. On a normal World launch, the
launcher reuses an installed herdr-core or Herdr; while neither is installed, it
installs herdr-core from its checksum-verified official release into
`~/.local/bin` and starts it now and at each login. Installed runtimes are never
replaced. `HERDR_WORLD_SKIP_HERDR=1` skips this. This applies to Apple Silicon,
Intel and Linux. No Intel source build is needed. Add `~/.local/bin` to `PATH`
for direct `hc` use. The Homebrew service command runs outside the formula's
sandbox. A plain `brew install` prints that setup command in its caveats; do
not add `brew services` alongside World's service. After the formula trust step,
`brew update && brew upgrade IvoryHeart/tap/herdr-world` hands off an existing
running service without this wrapper, preserving settings and data. To keep
the service running its current version during a Homebrew upgrade, use:

```bash
HOMEBREW_HERDR_WORLD_NO_SERVICE=1 brew upgrade IvoryHeart/tap/herdr-world
```

Homebrew filters unprefixed environment variables before evaluating the formula,
so `HERDR_WORLD_NO_SERVICE=1` alone cannot opt out of its upgrade handoff. The
prefixed option leaves the service definition, configuration, token and data
unchanged. Run `herdr-world service install` when ready to serve the installed
version; this also refreshes older definitions that pin a previous Homebrew keg.
Then verify the served version as described below. Stop a manually started World process
before upgrading, then start it again. npm starts World
on Linux/macOS but leaves external runtime setup to you (see
[Herdr installation and upgrades](#herdr-installation-and-upgrades)). Windows
and local npm dependency installs keep explicit startup. npm's
`--foreground-scripts` displays the service login information in the installing
terminal. If npm scripts are disabled, use `herdr-world service install` for
fresh setup and the recovery command below after upgrading a running service.

For a release candidate, request its exact version. The standalone installer
accepts `HERDR_WORLD_VERSION=X.Y.Z-rc.N`, npm accepts
`@ivoryheart/herdr-world@X.Y.Z-rc.N`, and Homebrew uses
`IvoryHeart/tap/herdr-world-rc` after the reviewed RC Formula PR merges.
Use the same two-formula trust step for RC installs and upgrades. Homebrew's RC
and stable Formulae conflict, so uninstall the stable Formula before installing
the RC (or RC before returning to stable). Candidates do not replace the stable GitHub Latest release or
npm `latest` tag.

This foundation starts with fresh World state. It uses
`~/.config/herdr-world` (or `%APPDATA%\herdr-world`, or `HERDR_WORLD_DATA_DIR`
when set) and browser keys under
`herdr-world:foundation-v2:`. It does not read old Herdr World bridge profiles,
Roamgate settings, or their browser preferences. Those files remain untouched for
rollback. These World paths stay the same across upgrades: an upgrade does not
create a new config directory. The plugin uses a temporary directory only while
unpacking a release archive, then removes it. Browser storage is tied to the World
origin, so opening the same service through a different hostname or port shows that
browser's separate state. Saved connection profiles and service settings remain in
the service user's config directory.

### Roll back an update

`herdr-world rollback` puts back the executable `herdr-world update` or the
installer replaced, and restarts a running managed service that uses it. It
first checks that the previous version can read World's data. A newer World
upgrades `world.sqlite` when it starts (0.4.1 uses schema 20; 0.4.0 reads up
to 19), and an older World refuses newer data and does not start. In that case
rollback refuses, says which schema each side has and changes nothing. It
checks the data folder the managed service uses, whatever the calling shell's
`HERDR_WORLD_DATA_DIR` says, and that folder too when it differs.

To go back anyway, restore the snapshot World kept when it upgraded the data;
the refusal names it. Changes made since that upgrade are lost.

1. `herdr-world service stop`.
2. In World's data folder, move `world.sqlite`, `world.sqlite-wal` and
   `world.sqlite-shm` aside.
3. Copy the named `world.sqlite.v<schema>.<id>.bak` to `world.sqlite`.
4. Run `herdr-world rollback` again.
5. `herdr-world service start`; rollback restarts only a running service.

When no matching snapshot exists, the data cannot go back to that version;
stay on the current one.

Releases before World's vault (0.4.2 and older) can't read `vault.json`, which
holds the sign-in recovery key, the session key, the Jira token and the Web
Push key once this version moves them there. Going back to one of them signs
every browser out (it makes a new recovery key and prints a new link), and
Jira and Web Push stay off until you update again. Rollback stops before such
a release and says so; `herdr-world rollback --yes` goes back anyway. Nothing
is deleted: the vault stays as it is for the next update.

### Upgrade an npm managed service

Use the same account and npm prefix that installed the service. On Linux and
macOS, upgrade while the service runs:

```bash
npm install --global --foreground-scripts @ivoryheart/herdr-world@latest
```

The global package lifecycle restarts its matching running World service onto
the new binary. It preserves the service environment file, token and data.
It leaves a deliberately stopped service stopped and refuses another
installation's service. `HERDR_WORLD_NO_SERVICE=1` skips this automatic handoff.

If npm lifecycle scripts were disabled, or an older package had no handoff,
run `herdr-world service restart` to load the newly installed version. For an
unloaded macOS job use `herdr-world service reload`. A service setup failure
prints its cause and `herdr-world service install` to retry. Check ownership
with `herdr-world service status` before changing a refused service.
For a World process started in a terminal, stop it before upgrading and run
`herdr-world` again afterwards.

Verify the **served** version after upgrading through any channel:

1. Run `herdr-world --version` to see the installed version, and
   `herdr-world service status` to check the managed service.
2. Run `herdr-world open` to open World signed in.
   In that browser, open `/api/health` on the same scheme, host and port.
   Its JSON must report `"ok": true` and a `version` matching the installed
   version. `/healthz` checks readiness only; it does not identify the version.
3. Return to World and click **Reload** if the build-change notice appears,
   or reload the tab, then check that World opens normally.

If health still reports the old version, check `herdr-world service logs` and
confirm that the service and your shell use the same npm installation and URL.

### Terminal profile settings migration

Profile definitions and chimes live in [World SQLite storage](#agent-profile-storage).
Current profile assignments and the Town master role live in four Herdr terminal tokens
(`world_terminal`, `world_profile`, `world_profile_name`, `world_master`),
readable by other clients of that Herdr. They survive pane moves and end with
the terminal, including a Herdr restart. Each World resolves profile IDs
against its own profiles; a missing profile keeps its recorded name and the
default look.

On the first complete current observation of each connection, World imports
its matching legacy assignments once. Offline hosts wait until observed;
absent terminals are dropped from the active projection. Existing valid token
assignments take precedence. The SQLite migration preserves the source JSON in
an exact hash-named backup; keep any older `.before-terminal-settings` backup too.
Pending legacy assignments, per-connection import markers and the highest Town
master revision are saved with the profiles in SQLite; do not remove these markers when restoring a World backup,
or old assignments could be imported again. Restoring the pre-migration backup
is for rollback to an older World.

### Replacing Herdr World 0.1.1 or earlier

Stop the old World process before upgrading so it does not retain port 8787. Do not
stop the Herdr runtime or an unrelated Roamgate or Herdr Web process. If another
product owns 8787, choose a different World port as described below. If
continuing with npm or Homebrew, upgrade the existing channel:

```bash
# Choose only the package-manager command that applies.
npm install --global @ivoryheart/herdr-world@latest
brew upgrade herdr-world
```

If switching from one of those channels to the standalone installer, remove its
service and old launcher first. npm cannot stop a service when it uninstalls a
package, so without `service uninstall` World keeps running the removed
version; the installer sets the service up again:

```bash
herdr-world service uninstall
npm uninstall --global @ivoryheart/herdr-world
brew uninstall herdr-world
```

The old Herdr plugin is different: its actions are asynchronous and target-scoped. For
the default target, invoke `stop`, use its returned `log_id` to wait until the action
log reports `status: succeeded`, then invoke `status` and wait for that action to report
success with output saying the bridge is not running:

```bash
herdr plugin action invoke stop --plugin ivoryheart.herdr-world
herdr plugin log list --plugin ivoryheart.herdr-world --limit 100
herdr plugin action invoke status --plugin ivoryheart.herdr-world
herdr plugin log list --plugin ivoryheart.herdr-world --limit 100
```

Repeat the same stop/log/status/log sequence for every named Herdr target that ran the
old plugin, replacing `NAME` each time:

```bash
herdr --session NAME plugin action invoke stop --plugin ivoryheart.herdr-world
herdr --session NAME plugin log list --plugin ivoryheart.herdr-world --limit 100
herdr --session NAME plugin action invoke status --plugin ivoryheart.herdr-world
herdr --session NAME plugin log list --plugin ivoryheart.herdr-world --limit 100
```

Only after every target is confirmed stopped, install the new plugin at the exact
release tag. Herdr replaces the installed plugin in place; uninstalling 0.1.1 first
is unnecessary:

```bash
herdr plugin install IvoryHeart/herdr-world --ref vX.Y.Z
```

The former desktop-tarball installer exposed `~/.local/bin/herdr-world` as a symlink
into `~/.local/share/herdr-world/vX.Y.Z/`. The new release installer recognizes and
replaces that default launcher safely while leaving the old versioned bundle available
for rollback. A custom or unrelated symlink is rejected; move it aside explicitly and
rerun the installer. The obsolete `herdr-world-installer` command and old versioned
bundle can be removed manually after the new application and profiles are verified.

Start the new release and recreate local or SSH profiles in Spaces. Old profile
files and browser preferences are deliberately neither read nor deleted. Check the
new service and profiles before removing an old versioned bundle; reinstalling the
old channel or relinking an old bundle is the rollback path. A new 0.2.x version
continues to use the same World profiles, settings, token, and browser namespace.

## Herdr installation and upgrades

World keeps an installed herdr-core. It does not upgrade core automatically;
use [core's official installation/upgrade instructions](https://github.com/herdrdev/herdr-core)
on that host, then reconnect. The
[runtime table](../openspec/specs/herdr-core-runtime/notes.md#runtime-support) covers versions and platform limits.

| Command | Effect on the default local runtime |
| --- | --- |
| `herdr-world herdr status` | Show the Herdr TUI installation and running server. |
| `herdr-world herdr setup` | Register login startup and start if down; keep a running server. With no TUI, use/install core. |
| `herdr-world herdr upgrade` | Upgrade the TUI to World's verified release and refresh its integrations/plugin. |
| `herdr-world herdr upgrade --install` | Also install core if neither runtime exists. |

Core setup uses its official HTTPS releases and checks the archive's SHA-256
before running it. macOS also verifies the signed app executable. It installs:

| Host | Location | Login startup |
| --- | --- | --- |
| Linux | `~/.local/bin/herdr-core`, with an `hc` link if free | systemd user unit |
| macOS | `~/.local/bin/herdr-core`, with an `hc` link if free | launchd LaunchAgent |
| Windows x64 | `%LOCALAPPDATA%\Programs\herdr-core` (`HC_INSTALL_DIR` overrides it), with `hc.exe` if free | Startup-folder shortcut |

An installed core is reused; **Start and connect** never replaces it.
On Windows, World reads the session's `core.lock` and opens only its existing
named pipe after checking account access. Start core without elevation so the
same account can connect.

To install or start core from the browser, open **Hosts → Manage connections →
Install herdr-core…** (local or saved Unix SSH host), review the version,
location and login startup, then confirm. On a saved core connection it uses
that session. Custom state directories and Windows SSH hosts need manual
setup. To connect an existing core, run `hc server start` there, then choose
**Add herdr-core**, its location and session. Connection/retry never starts it.

World looks for Herdr in `HERDR_BIN_PATH`, then `PATH`, then Herdr's default
location: `~/.local/bin/herdr` on Linux and macOS, or
`%LOCALAPPDATA%\Programs\Herdr\bin\herdr.exe` on Windows (`HERDR_INSTALL_DIR`
overrides both, as it does for Herdr's own installers). A Herdr that World installs
lands there, so `herdr` and `herdr update` find it afterwards.

Explicit `herdr setup` configures the default local user service even when Herdr
is already reachable. A running server is preserved: systemd reloads/enables its
unit without restarting, macOS writes/enables its LaunchAgent for the next login
without bootout/bootstrap, and Windows registers its logon task without starting
or stopping it. An unmanaged live process is not adopted by a new supervisor.
The registered definition takes effect at the next user login (or a later
explicit service start). If the running server's executable cannot be found,
setup fails with guidance to set `HERDR_BIN_PATH`; it does not download a second
runtime. Registration errors are failures, not reachability-only success.
Before registering a running server's future startup, setup requires the selected
binary to be a regular executable file. A directory or non-executable entry is
preserved and reported for repair, without changing service registration.
SSH, named sessions and custom control/render sockets remain ineligible for
managed setup. Normal World startup reconnects to Herdr without registering a
service. World service activation, downstream runtime readiness and browser/PWA
reopening are separate; this setup behavior does not verify macOS login recovery.

| Install channel or action | Runtime behavior |
| --- | --- |
| Fresh standalone install | Keep either installed runtime; otherwise install/start core and save `core-local` as default. |
| Homebrew normal launch | Same missing-only setup, outside the keg. Metadata commands and remote/custom endpoints skip it. |
| Standalone replacement or World update | Refresh the TUI, its detected Codex/Claude/Pi integrations and installed World plugin; keep core unchanged. |
| npm or Windows archive | No automatic runtime setup. Run `herdr-world herdr upgrade --install`, or use the browser setup. |

`HERDR_WORLD_SKIP_HERDR=1` skips runtime setup/upgrades; World can still restart.
A failed Homebrew bootstrap warns and leaves World available for SSH or browser
setup. Repair a broken default-path executable before retrying. For managed
TUI installations, use their package manager; World never replaces a shim or
downgrades a newer binary. **Menu → Settings → Herdr and connection details** offers **Upgrade Herdr** or
**Update Herdr integrations** when the local TUI needs them.

What the upgrade does:

1. **Binary.** It downloads the verified release and checks its checksum and
   `herdr --version` before replacing anything. On Linux and macOS the old binary
   stays beside the new one as `herdr.previous`, and a failed check restores it.
   On Windows, World runs Herdr's own `install.ps1` (checksum-pinned) with the
   verified package; that installer keeps earlier releases and switches only after
   its own checks. World upgrades a Windows Herdr only in the layout that installer
   manages: its visible bin, its `current` junction or a release directory under
   `%USERPROFILE%\.herdr` (`HERDR_HOME`), which PATH may point at directly. A Herdr
   that Herdr World 0.2.6 or earlier installed under
   `%APPDATA%\herdr-world\herdr\<version>` (found even though it is not on PATH)
   moves to Herdr's default location, and the old copy stays as a backup. Whenever
   an upgrade moves Herdr (from that legacy copy, or from a release directory on
   PATH to the default bin), World's Herdr scheduled task is re-registered at the
   new path without being restarted. A Herdr elsewhere is reported and left alone. World never downgrades
   a newer Herdr. It also leaves Homebrew, mise, asdf and Nix installs, and any
   shim, to their manager; it prints the command to use.
2. **Running server.** A Herdr server keeps running its old version until it is
   replaced. On Linux and macOS, World asks the server to hand its panes to the new
   version live, as `herdr update --handoff` does, but only when the server supports
   it and World can prove that nothing supervises it. Herdr starts the new server as
   a child of the old one, so a service manager or wrapper would end the panes or
   start a competing server when the old one exits. The proven case is Linux: the
   server owning the control socket is a daemonized Herdr (its parent is init or
   the user's systemd manager) in a terminal or login scope. Everywhere else the old
   server keeps your panes and World says that a restart is needed: macOS (no
   unprivileged check can rule out a launchd job or wrapper), Windows, any systemd
   service, a wrapper parent, an unidentifiable owner, an older server or a failed
   handoff. World never stops or restarts Herdr itself, and never hands
   a newer or unidentified server to an older release. A handoff that leaves no
   server running is reported as a failure.
3. **Harness integrations.** World supports the Codex, Claude and Pi harnesses. For
   each one installed on this machine (its `codex`, `claude` or `pi` command is on
   `PATH`), World runs `herdr integration install codex|claude|pi`. It does so
   without prompting when the integration is missing or outdated, and for every
   present harness after a Herdr upgrade: a new Herdr can change what an
   integration installs, as 0.9.5 did when it dropped Codex turn hooks. Harnesses
   that are not installed are skipped.
4. **Plugin.** If the `ivoryheart.herdr-world` plugin was installed from GitHub,
   World pins it to this World's release or release-candidate tag with
   `herdr plugin install IvoryHeart/herdr-world --ref vX.Y.Z --yes`. A linked plugin,
   a pre-merge preview or a source build is left alone.

To roll back a Linux or macOS Herdr binary, move `herdr.previous` back over `herdr`;
the running server is unaffected.

Managed setup and upgrades act on this machine's Herdr. Setup is limited to the
default local configuration: named sessions, explicit sockets and SSH targets must
be started by their operator.

Remote TUI upgrades are not available in World. Upgrade on that host with its
installation tool, then reconnect.

The Linux installation acceptance test checks real downloads, systemd startup,
core-only Town topology, TUI preservation and upgrades:

```bash
bun run test:install-linux
```

It runs in disposable containers. See the [runbook](development.md#linux-installation-acceptance)
and [release gate](release.md#linux-systemd-installation-gate) for requirements
and evidence; macOS and Windows need separate platform checks.

## Local and SSH connections

Open Manage connections to add, test, connect, disconnect, edit, or remove
profiles. Profiles are shared by authenticated browsers. Town, Board, Desk,
counts, and search aggregate the observed hosts; Hosts filters that overview.
Each terminal and Inspector retains its own connection and runtime generation.
Changing the filter or focusing another host leaves unrelated contexts open and
does not redirect their operations.

For core, use **Add herdr-core**, choose local/Unix SSH/Windows SSH and the
session (`default` unless you changed `HC_SESSION`). Set a state directory only
when core uses a custom one. For a core-only computer, this becomes the default
without an empty TUI profile; with both runtimes, the Local TUI default stays.
The launcher's core preference is separate from this saved default.

Herdr TUI Local profiles name existing control and render sockets. SSH profiles accept
only an OpenSSH alias or `user@host`. Leave remote socket fields empty to use the
default sockets below the remote user's home directory:

```text
Destination: workbox
Control socket: (empty - auto)
Render socket:  (empty - auto)
```

Put ports, jump hosts, keys, and other SSH policy in the service user's
`~/.ssh/config`. World passes a fixed noninteractive OpenSSH command, keeps host-key
checking enabled, and never stores passwords, passphrases, private keys, or arbitrary
SSH arguments. Confirm the host key and authentication from a terminal before using a
managed service, because the service cannot answer prompts.

Each connected profile owns an isolated runtime, transport, subscription set, cache,
and generation. A failed profile cannot redirect a request to another profile. World
may continue showing its last topology as stale, but stale entities cannot open a
terminal or Inspector resource. Disconnecting a profile stops only World-owned
transport; Herdr workspaces and agents continue running.

Profiles are stored atomically in `~/.config/herdr-world/connections.json` on Unix or
`%APPDATA%\herdr-world\connections.json` on Windows. Override that path with
`HERDR_WORLD_CONNECTIONS_PATH`. The containing directory and file use owner-only
permissions on Unix, and symlinked registry paths are rejected.

The CLI edits the same catalogue:

```bash
herdr-world connections add workbox --ssh workbox --auto-connect
herdr-world connections set-default workbox
herdr-world connections remove old-box
```

When the managed service is running, it admits and saves each change itself,
in the same queue as **Manage connections**. Auto-connect additions connect
immediately; removing a profile disconnects only its runtime and invalidates its
open browser contexts. Other hosts, terminals and browser sessions stay open.
Choose another default before removing the current one. Explicit Herdr socket,
SSH or session settings in the service configuration still pin its default.
`--restart` optionally restarts the service after admission; it is no longer
required on loopback. For a managed service bound to one specific non-loopback
address, live admission is unavailable: `--restart` stops the service before
saving offline and starts it after releasing registry ownership, even if the edit
is refused. Stop a foreground process before editing its registry.

Offline commands hold cross-process ownership from the fresh catalogue read
through validation and atomic save or clearing. Successful unrelated edits
accumulate. Startup and first-run discovery use the same ownership; they cannot
replace an acknowledged offline edit. The CLI rechecks service discovery under
ownership before reading. A busy registry can refuse after a five-second wait;
a starting or unreachable live owner refuses without an offline write. Process
exit releases ownership automatically, including after a crash. Keep the private
`connections.json.ownership.sqlite` sidecar in place: never delete, rename or
replace it to force an edit. With no live owner or answering legacy listener,
the CLI saves for the next start without restarting the service.

Live admission uses the selected data folder's instance-lock address (the
configured listener for older services), its local CLI token and an exact
registry-path check. Agent URL/token overrides cannot redirect connection edits.
A refused or failed live request never falls back to writing the file; after a lost reply, check the catalogue
before retrying. An older service must be upgraded before it accepts live edits.
Duplicate or unknown IDs and other input errors exit 2; persistence, I/O and
service failures exit 1.
A service retains registry ownership until its connection storage closes. This
also prevents offline writes through another data folder that selects the same
registry with `HERDR_WORLD_CONNECTIONS_PATH`. Stop that owner before editing
offline. Older binaries without this ownership protocol must be stopped before
concurrent offline edits or startup.

The command-line default remains useful for a single connection:

```bash
herdr-world --socket-path /path/to/herdr.sock \
  --client-socket-path /path/to/herdr-client.sock
herdr-world --ssh-host workbox
```

### SSH command sharing and port forwards

World keeps a private command connection for each SSH runtime, alongside its
independent terminal tunnel. Repeated file, Git and transcript reads can reuse
that command connection. If it is unavailable, commands still use the same
configured destination; they never borrow another profile's master. Set
`HERDR_WORLD_DISABLE_SSH_MASTER=1` in the service environment and restart to use
individual command connections. This does not change your OpenSSH authentication
or host-key policy. Fixed keepalives end established sessions that stop answering.

The service also supports explicit local and reverse port-forward RPCs after
login, bound to the selected connection and runtime. World does not offer
upstream's web forwarding controls yet (see the
[follow-up](upstream-follow-ups.md#browser-port-forward-controls)). As upstream,
they belong only on a page served over loopback: the forward binds where the World
server runs, so a remote browser would address the wrong machine. Authentication
is the access boundary; the service adds no forwarding-specific WebSocket-peer
restriction. An authenticated terminal can already run forwarding commands.
A forward ends with its owning runtime and is never automatically reopened.
Local forwards bind `127.0.0.1`. Reverse forwards request remote `127.0.0.1`,
but the host's `GatewayPorts yes` policy can expose the remote listener to its
network; check that host's SSH policy before exposing a local service. World's
own listener and the development proxy cannot be exposed through its reverse-forward API.

## Agent profiles and the launcher

**New agent** starts a harness in a new Herdr tab through the connection that
owns the chosen room (`tab.create`, then `agent.start` with the profile's
arguments, then a readiness wait and the first prompt). Agent kinds come from
the host's Herdr (`server.agent_manifests`); an older Herdr offers Claude and
Codex. Profiles and chimes commit atomically through the single worker into
`world.sqlite` in the private instance data directory. Existing JSON is imported
once; see [profile storage and recovery](#agent-profile-storage). Profiles refuse
text that looks like a credential and never hold one. Current profile choices
and the Town master role live in Herdr terminal tokens; a device's own chime switch and volume stay in that
browser. Herdr reports `herdr notification show` without a pane, so World
can't say which agent sent it.

To show whether a harness is installed and logged in, the service runs each
harness's own status command on the room's host (locally, or over the
connection's OpenSSH destination): `claude auth status` and
`codex login status`. It keeps only whether the harness is logged in and the
login method; the commands' other output, which can name the account, is
discarded. It also lists `SKILL.md` folders by name. A service whose `PATH`
lacks the harness still finds it in the usual install folders (such as
`~/.local/bin`). **Log in** opens a new tab and shows the harness's fixed login
command (`claude auth login`, `codex login --device-auth`), wrapped in `sh -c`
so it finds the executable the same way, with **Copy** and **Open its tab**.
You run it there and finish the login yourself. World types nothing into the
tab: Herdr can't tell a prompt from a startup script waiting for a key. Windows
hosts are not probed: their harnesses show no status, and every agent kind
their Herdr supports stays available. Log in is not offered there.

## Optional cost metrics

The Town board can show token use and reported cost from a Prometheus-compatible
HTTP API. It does not supply Board notes, strings or agent status. Open
**Menu → Settings → Integrations**, choose **Usage metrics → Connect** and save an HTTP or HTTPS
base URL, or set the service startup default:

```bash
HERDR_WORLD_OTEL_PROMETHEUS_URL=http://127.0.0.1:9090 herdr-world
```

The saved setting takes precedence over the environment, including an explicit
Disable choice, and is stored in the user-only `settings.json`. URLs with embedded
credentials, queries or fragments are rejected. Put authentication and network policy
outside this credential-free integration if the provider is not local.

The browser never contacts Prometheus. The World service polls fixed, bounded 24-hour
queries every 30 seconds for Codex token counters and Claude token/reported-cost
counters, caps response size and model rows, and does not estimate missing prices.
Provider failure appears as degraded or unavailable Economy data; connections,
topology, terminal conversations and Inspector operations continue normally.

## Built-in sources: GitHub and Jira

World shows your pull requests and tickets on Board's Work lens and as desk
badges in Town. Both sources ship with World and are on by default; switch
either off in **Settings → Integrations**. Each is read only while a visible browser
tab shows it, at most once a minute, and a failed refresh keeps the last items.
Requests answer within two seconds with what World has while a slow `gh`,
Jira or SSH lookup finishes in the background.

- **GitHub** runs `gh` as the service user. Install the
  [GitHub CLI](https://cli.github.com/) for that user and run `gh auth login`
  (for a user service, the same account the service runs as). Until then the
  source says **Sign in with gh auth login**. World stores no GitHub token.
  Merged pull requests cover the last 7 days by default (1 to 90 in
  **Settings → Integrations**, saved as `custom.world_sources.github.mergedDays`);
  World reads open authored, review-requested and assigned pull requests in
  separate requests of at most 50 each, then reads your own pull requests'
  action details before merged history. History uses cursor pages of 50, up to
  400 pull requests, under the same one-minute refresh deadline. These smaller
  requests reduce the risk of GitHub's ten-second GraphQL timeout; they cannot
  guarantee a response time. The first history page checks the count once;
  over 400 stops immediately. If the count or deadline shortens history, the
  source reports an error and keeps its last complete list. The message names
  the oldest valid merge date actually observed, or says no merge date could
  be confirmed. That date describes an observation, not continuous coverage or
  a retention cutoff. Shorten the merged window in **Settings → Integrations** and
  refresh. A shortened refresh never replaces the list or authorizes actions.
- **Issues** are those assigned to you and the open issues in up to 20
  repositories listed in **Settings → Integrations** (saved as
  `custom.world_sources.github.repos`). The first page of assigned issues
  travels with the assigned pull requests; the rest, and one search over the
  listed repositories, run after merged history, 50 at a time up to 200 per
  search. When GitHub matched more, or a page failed or ran out of time, the
  source keeps what it read and says **Showing X of Y GitHub issues.**
- **Your open pull requests** are read in more detail: checks on the head,
  changed files, and the last 30 reviews and 50 comments, which stay in the
  service (the browser gets only reviewer results and an image count). World
  reads at most 20 a refresh, 10 per request, and reads one again only when
  GitHub reports it changed, while its checks run, or after 10 minutes.
- **Merge, close and mark ready** run `gh pr merge --merge
  --match-head-commit <head>`, `gh pr close [--comment]` and `gh pr ready`
  as the service user, after a confirm in the browser. Merge reads the pull
  request again first and refuses if the head moved or a review is still
  required; World never passes `--admin`. The gh sign-in needs permission to
  merge in that repository. World records each verb run, its outcome and
  that the browser asked, in memory until the service restarts.
- **Jira Cloud** needs your site (`example.atlassian.net`), account email and an
  [API token](https://id.atlassian.com/manage-profile/security/api-tokens),
  entered in **Settings → Integrations**. The site and email are saved in
  `settings.json` (`custom.world_sources`); the token is saved in World's vault (see
  [World's vault](#worlds-vault)) and is never sent to the browser. Changing the site or email removes the saved token. The filter defaults to `(assignee = currentUser() OR watcher =
  currentUser()) AND (statusCategory != Done OR updated >= -7d) ORDER BY updated DESC`;
  up to 100 tickets are read.

To link a pull request to an agent, World reads the branch and GitHub remotes
of the agent's checkout: its reported checkout (`herdr-world agent-checkout`),
else its pane's directory, else its workspace's worktree. It runs `git` locally
for local profiles and over the profile's SSH destination for SSH profiles;
Windows hosts are not read. At most 32 checkouts are read per refresh and each
is cached for two minutes. A pull request an agent reports with `--pr` links
directly. Without `git` on that host, or for a directory that is not a
repository, pull requests and tickets still show; only that agent's desk link
is missing, and World reports no error for it. If GitHub or Jira is down,
that source shows an error and keeps its last items.

## Herdr plugin

The plugin ID is `ivoryheart.herdr-world`. For an unreleased checkout, build the
binary before linking the directory:

```bash
git clone https://github.com/IvoryHeart/herdr-world.git
cd herdr-world
bun scripts/world-plugin.ts build-source
herdr plugin link .
```

For a published release:

```bash
herdr plugin install IvoryHeart/herdr-world --ref vX.Y.Z
```

Released plugins use the system shell on Unix or Windows PowerShell on Windows
and download the manifest's exact World release, verifying its checksum, package
metadata, executable version and native plugin support before replacement. Neither
installation nor actions require Bun. Unix needs curl, tar with xz support and a
SHA-256 tool; Windows needs PowerShell and tar.exe. Older releases without native
plugin support fail with the source-build instructions above; source builds and
local linking still require Bun.

The plugin manages the same World user service as the CLI and never stops the
external Herdr runtime. Its native compatibility launcher preserves the cached
`server/herdr-world-plugin.exe <verb>` action argv, including the panel. It delegates
service work to the canonical sibling World executable, preserving plugin update
ownership. Restart refreshes generated service paths and refuses custom definitions;
start explicitly forces installation. Configured ports and credentials are preserved.
Update plugins through Herdr rather than standalone update/rollback commands.
Reinstall only when upgrading from older actions that still invoke Bun.

```bash
herdr plugin action invoke ivoryheart.herdr-world.start
herdr plugin action invoke ivoryheart.herdr-world.url
herdr plugin action invoke ivoryheart.herdr-world.status
herdr plugin action invoke ivoryheart.herdr-world.restart
herdr plugin action invoke ivoryheart.herdr-world.uninstall

herdr plugin pane open --plugin ivoryheart.herdr-world --entrypoint panel
```

The panel reports status, URL, and version and exposes start/restart/uninstall actions.

## Listener and authentication

Flags override environment variables, which override defaults. `herdr-world --help`
is authoritative.

| Flag | Environment | Default |
| --- | --- | --- |
| `--host <addr>` | `HOST` | `127.0.0.1` |
| `--port <n>` | `PORT` | `8787` |
| `--password <pw>` | `HERDR_WORLD_PASSWORD` | Generated persistent login token |
| `--socket-path <path>` | `HERDR_SOCKET_PATH` | Default Herdr control socket |
| `--client-socket-path <path>` | `HERDR_CLIENT_SOCKET_PATH` | Default Herdr render socket |
| `--ssh-host <alias>` | `HERDR_SSH_HOST` | Disabled |
| `--session <name>` | `HERDR_SESSION` | Default session |
| `--public-dir <path>` | `PUBLIC_DIR` | Embedded frontend |
| `--public-origin <origin>` | `HERDR_WORLD_PUBLIC_ORIGIN` | Disabled |
| `--tls-cert <path>` | `HERDR_WORLD_TLS_CERT` | Disabled; requires matching TLS key |
| `--tls-key <path>` | `HERDR_WORLD_TLS_KEY` | Disabled; requires certificate chain |
| `--notification-source <source>` | `HERDR_WORLD_NOTIFICATION_SOURCE` | `herdr`; `status` uses World agent-status alerts |
| `--log-level <level>` | `HERDR_WORLD_LOG_LEVEL` | `info` |
| `--open` | `OPEN_BROWSER=1` | Disabled |

### Port conflicts

World, Roamgate, and older Herdr Web processes may all try port 8787. Only one can
listen on the same address and port. World reports an occupied listener and leaves
the other process alone; it does not silently switch ports. On macOS, inspect the
owner with `lsof -nP -iTCP:8787 -sTCP:LISTEN`; on Linux use
`ss -ltnp '( sport = :8787 )'`. Stop an old World process before replacing it, or
give World a free port, for example `herdr-world --port 8788`.
`herdr-world service install` (and the installer's service step) checks its
configured listener before registering the launchd job or systemd unit, unless
World's own service already holds it, and reports a port conflict without
claiming the service started or printing its address. It leaves the preserved service config available for a port change.

For a managed World service, set `PORT=8788` in the preserved
`~/.config/herdr-world/herdr-world.env` (or `%APPDATA%\herdr-world\herdr-world.env`)
and run `herdr-world service restart`. Use that same port in the URL, reverse proxy,
and health check. The service environment file is read by the managed service;
`--port` or a shell `PORT` variable controls a foreground process. An existing
service keeps its configured port when a new version is installed.

Every listener requires login, including localhost. World creates a persistent
login token unless `HERDR_WORLD_PASSWORD` is set to a password containing
8–1024 characters; 15 or more are recommended beyond a trusted private network.
Startup warns for shorter configured passwords. With a generated token, sign in
with `herdr-world open` (a one-time link, or a 6-digit code with no screen) and
add devices with **Settings → Add a device** or `herdr-world pair` (QR code and
6-digit code, one use, two minutes). **Settings → Devices and password** lists
devices, signs them out and sets your own password (15 characters or more);
setting, changing or removing it signs every device out, and the browser you
used continues on a new session. The generated token stays a recovery key, kept in World's vault (`herdr-world auth show --reveal`). A
World started by hand listens only on 127.0.0.1 until **Let devices on my
network connect** is on. A symlinked user configuration root (for example `.config`)
is supported, while links inside World's own state directory remain rejected.
 Repeated failed login attempts receive a cooldown. A token URL establishes
an HttpOnly session and removes the token from the address bar. Privileged browser HTTP
and WebSocket admission automatically requires the browser Origin authority to equal
the request Host authority; loopback listeners also reject non-loopback Host
authorities. There is no user-managed Host or Origin allow-list. To place an
independently authenticated HTTPS reverse proxy in front of a loopback listener, set
its one exact external origin and preserve the public Host header:

```bash
HERDR_WORLD_PUBLIC_ORIGIN=https://world.example herdr-world
```

The proxy must forward `Host: world.example`; World accepts only that configured origin
in addition to its loopback authority. With an `https://` origin, sign-in cookies for
requests under that Host are Secure. Behind a proxy every client reaches World from the
proxy's address, so wrong 6-digit codes from one person can pause codes for everyone for
five minutes; QR links and `herdr-world open` keep working. The listener, proxy authentication, firewall/VPN,
and TLS remain the broader access boundary. Read [SECURITY.md](../SECURITY.md) before
exposing the listener beyond loopback.

World is a trusted single-user administration tool. It does not provide rate
limiting, multi-user roles, or a sandbox.

### World's vault

World keeps its secrets (integration tokens such as the Jira API token, the
generated sign-in recovery key, the session signing key and the Web Push
private key) in one vault: `vault.json` in its data folder,
encrypted with AES-256-GCM and readable only by your user. **Settings →
Integrations → Vault** says where its key is and lists the secrets by name,
never their values, and every open World window shows the same list, including
a change made from the CLI; `herdr-world auth show --reveal` prints the
recovery key. The service and the CLI take turns on `vault.json.lock` for every
change, so neither loses the other's write.

- **System keychain.** When the macOS Keychain, Windows Credential Manager or
  Linux Secret Service answers without a prompt, the vault's key is kept there
  (service `herdr-world-vault`). A copy of the data folder, a backup or a
  synced folder alone reveals nothing for the integration tokens and the Web
  Push key. The sign-in recovery key and session key are sealed with an
  owner-only `vault.key` instead, so a locked keychain never stops sign-in,
  signed-in devices or the agent CLI; anything that can read your files can
  read those two. While the keychain is locked World keeps running without
  waiting on it: integrations read their token again once it is unlocked, and
  Web Push stays off until World restarts after that, unless an older
  `web-push.json` still holds its private key. A user service that starts
  before you sign in to the desktop waits the same way. A vault an earlier
  build made keeps its sign-in keys in the keychain until it is opened once;
  while that keychain is locked, sign-in links, codes, your own password and
  the agent CLI work, and devices signed in earlier come back once it is
  unlocked and World restarts.
- **Encrypted file on this computer.** With no keychain in reach (no screen, a
  server, a locked keyring at the first start, or `HERDR_WORLD_VAULT_KEYCHAIN=off`),
  the key is in `vault.key` beside the vault, also owner-only. That keeps
  secrets out of logs, the browser and a copied `vault.json`, but anyone or
  anything that can read your files (another process running as you, a full
  copy of the folder) can read both.

World picks the key's place when it first makes the vault and keeps it; set
`HERDR_WORLD_VAULT_KEYCHAIN=off` before the first start to keep it in the file.
On first start after an upgrade, World moves the older plain files
(`source-secrets*.json`, `auth-token`, `session-secret.json`) and the private
key in an older `web-push.json` into the vault, removing each one (or, for
`web-push.json`, its private key) only after the vault returns its value; while the keychain is locked it keeps
reading the older integration and push files and moves them later. The log and
the Vault tab name what moved, and any older file World couldn't read (damaged,
or a link), which stays in place unused. Only the World service moves them; the
CLI of this release only reads them, so it works beside a World of an older
release still running on the same folder and leaves its files as they are.

If World can't open its vault (a damaged `vault.json`, or its key is missing or
different: a restored or synced folder without `vault.key`, a new or reset
keychain), it never replaces it. It keeps the vault as it is, refuses to save
secrets, and says why on the Vault tab, in the log, in `herdr-world vault show`
and in `herdr-world doctor`. Until then `herdr-world open`, `herdr-world pair`,
sign-in codes and your own password still sign you in, and agents' commands
keep working: World signs with a stand-in session key, kept owner-only in
`session-standin.json` so this computer's CLI uses it too, until World restarts.
Devices signed in earlier and the recovery key work again once the vault opens.
`herdr-world auth revoke-sessions` refuses meanwhile, because those devices would
come back with the vault's key; run it once the vault opens again. Put the right
key back and restart World, and every secret is back. If the key is truly gone, `herdr-world vault reset` keeps the
old vault as `vault.unreadable-<n>.json` (with its `vault.key` as
`vault.unreadable-<n>.key`), lets World start a new one and restarts the
service: devices sign in again with the new recovery key, integration tokens
are entered again, and Web Push stays off until you move `web-push.json`
aside, restart and re-enroll each browser.

## Native HTTPS

The **Code** view requires trusted HTTPS or loopback (`http://localhost:<port>`) to open Visual Studio Code.

Supply a PEM certificate chain (leaf first) and a matching unencrypted private
key, through flags or the environment settings above:

```bash
herdr-world --host 0.0.0.0 --port 8443 \
  --tls-cert /path/to/cert-chain.pem --tls-key /path/to/private-key.pem
```

Missing, unreadable, malformed, or mismatched TLS files stop startup. World
uses HTTP when neither TLS setting is supplied. HTTPS adds Secure cookies and
HTTPS startup links; authentication still follows the listener policy.
Every listener requires the configured password or generated token. Keep access private as described in [Security](../SECURITY.md).

Use certificates whose Subject Alternative Names match every client hostname or
IP address. Each device must trust the issuer; bypassing a certificate warning
does not make service workers or notification APIs available. For a private
LAN test, a local issuer such as [mkcert](https://github.com/FiloSottile/mkcert)
can issue a certificate for `localhost`, loopback addresses, and the host's LAN
address. Transfer only the issuer's public CA certificate to client devices,
never its private key. iOS also requires enabling full trust for an installed
CA profile in Certificate Trust Settings. Remove temporary trust after testing.

Protect certificate keys, keep them out of Git, and use absolute paths readable
by the service user. Issuance and renewal are external; restart World after
replacing the files. An HTTPS reverse proxy is another option; preserve its
public Host and configure `--public-origin` when proxying to loopback.

### Known issues

- [Code view needs a secure address (#1271)](https://github.com/IvoryHeart/herdr-world/issues/1271):
  plain `http://<lan-ip>:<port>` shows **Visual Studio Code needs a secure address**.
  Use localhost on the computer running World, or follow the
  [Tailscale Serve steps](./TUTORIAL.md#tailscale) for HTTPS on other devices.

## Web Push notifications

1. Open World over trusted HTTPS. On iOS/iPadOS 16.4 or newer, open the installed
   Home Screen PWA.
2. Open **Menu → Settings → Notifications & sounds**, turn on **Task
   notifications**, grant browser permission, and choose **Notify when a task
   needs you** and/or **Notify when a task finishes**.
3. Confirm the row reads **On · Background push**. If an existing browser only has local
   alerts, toggle notifications off and on to enroll it again.

Server delivery is enabled by default; each browser profile needs its own
subscription. `HERDR_WORLD_WEB_PUSH_SUBJECT` optionally supplies a `mailto:` or
HTTPS operator contact, not a delivery destination. The default is the World
repository's issues URL. An explicitly empty value disables server push;
unsetting it restores the default. Restart World after changing its environment.

The VAPID public key and subscriptions live in
`~/.config/herdr-world/web-push.json` on Unix or
`%APPDATA%\herdr-world\web-push.json` on Windows; the private key is in
[World's vault](#worlds-vault). Override the file with
`HERDR_WORLD_WEB_PUSH_PATH`. Back up this file with the vault, never share or
commit either, and use one World process per file. Corrupt data, or a private
key missing from the vault or not matching the file, is preserved and push is
disabled rather than silently rotating keys. After intentional key replacement,
reopen World and re-enroll each browser.

Delivery requires outbound HTTPS to the browser's provider: Apple
(`*.push.apple.com`), Google (`fcm.googleapis.com`), Mozilla
(`*.push.services.mozilla.com`), or Windows (`*.notify.windows.com`). World
rejects other provider destinations. No public inbound endpoint is needed.
World and the relevant Herdr connection must remain running; the device must
reach World when opening an alert. Logging out revokes that authenticated
session's subscriptions. An alert with a pane target revalidates its connection
and runtime generation; it never falls back to a different host.

If alerts fail, check HTTPS trust, browser permission, Background push enrollment,
provider connectivity, and the alert's owning Herdr connection. Local browser alerts
and background push are different delivery paths; an open-page alert alone does
not prove background enrollment.

## Logging

Logs contain one line per event with a timestamp, severity, scope, and bounded
context. The default `info` level covers lifecycle and failures. For a short
investigation, run `herdr-world --log-level debug` or set
`HERDR_WORLD_LOG_LEVEL=debug` in the service environment and restart it. Restore
`info` afterwards. Debug output can contain paths and identifiers; review and
redact diagnostic logs before sharing them. Authentication tokens are kept in
protected files rather than logged startup URLs.

Debug transport samples include Herdr method, byte counts, connection and response
latency; SSH command labels, queue/process counts and startup failures; and terminal
input-to-next-surface timing. The latter is an upper bound on echo, because unrelated
output can produce the next surface, and expires after five seconds. These samples
do not log terminal input or RPC payloads and do not establish a latency guarantee.

Browser latency samples are opt-in per browser: add `?debugLatency` to the World
URL, or set the local-storage key `herdr-world:foundation-v2:debugLatency` to `1`
and reload. They go to the console's Verbose level, time a typed key to the next
written terminal frame and record attach watchdog firings. They carry timings and
identifiers, never input.

## User service

```bash
herdr-world service install
herdr-world service status
herdr-world service restart
herdr-world service reload
herdr-world service uninstall
```

Run `herdr-world service uninstall` before removing World's package: npm
removes the files but cannot stop the service, which would keep running.

`service install` listens on `0.0.0.0:8787` by default and generates a login
token. It prints World's address, the sign-in commands (`herdr-world open`,
`herdr-world pair`) and the recovery-key file's path, never the token. Service log files are owner-only. Edit `~/.config/herdr-world/herdr-world.env` (or the matching `%APPDATA%`
file), then restart to use a different port. The service identities are:

- Linux: `~/.config/systemd/user/herdr-world.service`
- macOS: `~/Library/LaunchAgents/dev.herdr-world.plist`
- Windows: a per-user `dev.herdr-world-<key>` scheduled task

Verify readiness with `curl -fsS http://127.0.0.1:8787/healthz`, substituting the
configured port. Uninstall also finds older World-owned definitions in the user's
LaunchAgents or systemd user directory, stops/disables them and removes their
definitions. A launchd item's own label is used even if its filename differs.
Unrelated services and herdr-core's login item are left alone. Uninstall preserves
configuration and tokens, including older World configuration files. A stop or
manager error is reported and the affected definition is kept for a retry.

CLI changes to saved connections need `--restart` while the managed service runs:

```bash
herdr-world connections add core-local --core --auto-connect --restart
herdr-world connections set-default core-local --restart
herdr-world connections remove unused-host --restart
```

Each command saves its change and restarts the managed service to load it. With
World stopped, omit `--restart`. A foreground World process must be stopped before
CLI edits; use **Hosts → Manage connections** to edit connections while World stays
open. You cannot remove the current default; choose another default first.

The updater installs
a checksum-verified replacement and leaves `herdr-world.previous` for recovery.
The in-app checker follows newer release candidates on the same version line and
then the stable release; stable builds follow GitHub Latest. Automatic installation
is available only for supervised standalone binaries. Homebrew, npm, and Herdr
plugin installations must be upgraded through their installation channel.
`brew upgrade` restarts a running World service on the new version by itself,
including a service an older release registered with its versioned keg path; a
World started in a terminal is left running. Pre-merge previews have no update channel.

## Private remote access

The simplest multi-host arrangement keeps World on the user's computer and adds remote
Herdr servers as SSH profiles. The browser still connects only to the local World
origin. To open the World UI from another trusted device, put an authenticated VPN,
HTTPS reverse proxy, or SSH port forward in front of the World listener. Do not expose
World directly to the public internet.

See the [tutorial](./TUTORIAL.md#networking) for
Tailscale and SSH examples.

## Source development and builds

```bash
bun install --frozen-lockfile

# Separate terminals
bun run dev:server
bun run dev:web

# Complete local candidate
bun run check
```

The Vite URL is <http://localhost:5173>; it proxies the service on port 8787.
`bun run build` embeds the production frontend and Bun runtime in
`server/herdr-world`. Cross-platform build and package commands are listed in
[packaging](./packaging.md).

## Troubleshooting

### The default profile cannot connect

For herdr-core, run `hc server start`. A fresh core-only World connects automatically;
with saved connections, add it through **Hosts → Manage connections → Add herdr-core**
if absent. A stopped core is never started by retrying a connection.

For the Herdr TUI, confirm it is running and inspect its sockets:

```bash
herdr-world herdr status
ls ~/.config/herdr/herdr.sock ~/.config/herdr/herdr-client.sock
```

Use explicit socket paths if the server has a non-default configuration.

### An SSH profile fails

Run `ssh workbox true` as the same user that runs World. Resolve any host-key prompt,
agent/key problem, jump-host rule, or remote socket absence there. World reports
bounded diagnostics and deliberately does not retry authentication and host-key
failures. Classified transient tunnel exits and timeouts, including exit 255
during initial remote HOME discovery, use the existing
per-profile exponential backoff with jitter. By default recovery continues while
the connection is enabled; each delay is capped at 30 seconds (15–30 seconds
once capped), rather than stopping permanently after six failures. Disconnect,
removal, replacement and service shutdown cancel or retire pending recovery.
Unclassified, authentication, permission, host-key and unsupported failures do
not acquire an endless retry policy. An explicitly supplied finite retry budget
remains finite.

Cached topology stays stale and non-actionable. Town's building and reception,
and Board's host label, show **Disconnected · Reconnect** for a failed runtime.
Use **Reconnect** to reset that profile's existing recovery flow; healthy sibling
hosts keep their own runtimes. A completed connection alone does not promote old
cached topology: a current-generation snapshot is needed. See
[connection recovery](world-connection-recovery.md).

A non-interactive SSH shell can omit `herdr` from PATH even when it is installed.
POSIX World forwarding resolves the remote home and connects to the saved/inferred
Herdr sockets; it does not require a bare `herdr` command. For separate CLI
version/status diagnostics, resolve the actual native executable or its standard
installation path. PATH lookup failure is not proof of absence or version skew.
This recovery fix changes no remote installation or server.

### Another device cannot open World

Check the printed URL, authentication, listener address, firewall, and outer VPN/proxy
in that order. Binding `127.0.0.1` is intentionally local. Binding `0.0.0.0` requires
the generated token or configured password. For encryption, configure
[native HTTPS](#native-https) or an authenticated HTTPS proxy.

### The port is occupied

Only one process can listen on 8787. Stop the old World/Roamgate process or choose
another port with `--port`; do not run two shells for one installation.

## Ranger workspace assistant

Open **Ranger** in the desktop toolbar or mobile controls. Connect a model provider
using Ranger credentials, explicit Pi credentials, or a custom model endpoint.
Use the gear button in the Ranger panel for model credentials and workspace
permissions. **Menu → Settings → Integrations** manages agent integration
scripts on the selected Herdr host; it is separate from Ranger model setup.
Allow specific workspaces in Ranger settings before asking it to read status,
terminal output, agent history or Git changes. New installations allow no
workspaces. Manual approval is the default for proposed workspace actions; high
permission is an explicit setting.

Core rooms appear beside TUI workspaces. Allow the core room in Ranger's
settings, then ask for its status, Git changes or an agent's terminal screen.
Core reads use only the visible screen; history is explicitly unavailable.
Ranger can preview a new worktree or prompt for confirmation; core handles
prompt delivery under the original program and foreground, and uncertain
sends never retry automatically. Use World's launch, bin and room controls
for core lifecycle actions. A saved task retains core's durable identity and
refuses a wiped or replaced core.

Tasks run in separate service-owned conversations, either once, at an interval,
or daily. Monitoring tasks can notify only when Ranger detects a meaningful
change. Review and confirm proposed schedules before enabling them. Saved tasks
retain endpoint, Herdr server and workspace identity; a changed identity prevents
recovery. Interactive requests capture the current connection generation and
cannot continue against a replacement runtime.

**Claude Code** is an additional Ranger provider. The `claude` executable and its
sign-in must belong to the account running the World service. Ranger uses the
CLI's existing authentication rather than copying it into model-provider settings.
Its internal MCP listener is private to the service-owned driver, binds loopback
on an ephemeral port, and issues a separate capability token for each turn. It
provides Ranger's qualified tools; browsers continue to use only the World origin.
Disposing that driver stops its listener. An interrupted Claude turn fails closed
and holds queued messages for an explicit continuation.

Tasks may select **All workspaces, new ones too** over their current explicitly
allowed workspaces without enabling broader high-permission access. Membership
is recomputed for each run, then that run captures current owners. Dynamic
membership intent and run omission notices survive service restart. Fixed-scope tasks retain their existing endpoint/workspace recovery checks.
Showing a workspace or session affects only the browser that asked and still
requires its captured runtime; an unavailable target never falls back to a profile.

Ranger state and credentials live in the World data directory's `assistant`
subdirectory. `HERDR_WORLD_ASSISTANT_DIR` overrides that location. Keep this data
private. Models receive the selected workspace context; choose providers and
workspace permissions accordingly. Closing the panel does not stop tasks; use
its task controls to stop or disable them.

Saved grants for temporarily unavailable workspaces remain visible under
**Unavailable authorized workspaces**. Remove one permission without clearing
other grants, then save settings. A complete authoritative listing still removes
grants for deleted workspaces. High mode must be turned off before restricting
its all-workspace access with individual manual grants.

On Windows SSH workspaces, Ranger supports native status and terminal reads.
Agent history and Git diff reads return an unsupported-operation error before
running Unix-only resource helpers.

## Windows hosts over SSH

From a Linux or macOS World service, select **Windows** as the remote host OS
when adding an SSH profile. The Windows host needs OpenSSH, Windows PowerShell
and a running Herdr TUI 0.9.1+ session. Leave the executable and session fields empty
for discovery, or supply an absolute Windows `.exe` path and a validated session
name. SSH authentication and host trust still belong in the service user's
OpenSSH configuration. Windows profiles do not use Unix remote socket paths.

World forwards native Herdr control and terminal streams through service-owned
SSH processes. Terminal and native workspace actions are supported; file, Git,
worktree and agent-history tools requiring Unix commands remain unavailable.
Changing the Windows executable or session changes recovery identity, so saved
Ranger tasks cannot silently resume against a replacement target.

## Ranger settings and management

Ranger settings group credential source, providers, custom models and workspace
permissions. The custom-model editor shows model IDs and supported thinking
levels separately from endpoint credentials; a blank API key preserves its saved
value. Chat history is a separate navigable panel. On compact screens the
conversation minimap appears below messages.

Ranger can propose editing, pausing, resuming, cancelling and deleting existing
tasks. Management previews retain the task revision and scope, follow the current
manual/High approval policy, and expire after ten minutes or service restart.
Task edits preserve saved model, scope and agent references; a confirmed manual
edit downgrades future execution to manual approval. Delete requires prior
cancellation. Close-agent, close-pane and close-workspace previews recheck captured
occupants before dispatch and do not delete checkout files or agent history.

## Desk, watchlist and completion storage

Desk review marks, recent opens and stop metadata, watchlist pins live in `world.sqlite` in the instance data directory. All browsers
share committed changes. Include the database in a stopped data-folder backup;
its schema upgrade first preserves the existing private SQLite migration backup.

After a restart or runtime replacement, saved records remain unresolved until
World reads a complete, unambiguous list from the original connection. The same
terminal and captured known session restore Desk records. Watches
follow the terminal across pane moves. A complete current terminal absence clears
watch records and ends the Desk capture; a positive known session
replacement ends the old Desk capture as history. Ended Desk captures
are unassociated history and cannot attach again. Missing known-session evidence
and duplicate identities never attach that saved Desk capture. Agents first seen
stopped receive a fresh stop identity without inventing a historical stop time.
The 12-hour idle display window expires only the display timestamp, retaining an
unreviewed stop for later review. Unknown-session Desk reviews remain shared
within their admitted live ownership, but cannot safely carry across World or
Herdr/runtime restart: supported Herdr observations expose no runtime-instance
proof. Their acknowledgements stay in unassociated history; fresh observation
gets a new current stop. Admitting an unknown agent durably ends an earlier
known capture, preserving its acknowledgement as ended history; a later World
restart cannot forget that replacement. A null-to-known owner never inherits
the earlier review. Renewed work or later native completion progress names a new
Desk stop. Herdr restarting with new terminals therefore does not inherit old marks.

Unpin removes its exact saved watch even while the host is unavailable. The browser
carries the returned `watch_id`, so an older Unpin cannot remove a replacement.
If the same saved watch reattaches after a runtime change, Unpin removes its
current projection from the reply and every browser.
Older API callers without this field can use an unambiguous runtime-qualified
capture remembered by the current service; repeated reuse requires the returned
ID. Disconnecting one host cannot restore its old projection when another host's
storage write finishes. Pending Desk commands also lose admission
on observed agent replacement, including unknown identities and a return to the
original session. Controls and their visible wording are unchanged.

The first upgrade cannot adopt the stopped service's process memory: those stores
had no file/export with original binding evidence. Current browsers only hold
service projections. Obsolete browser-local Desk and completion keys are not
imported, because they can predate newer clears and lack original binding proof.
The first upgrade starts these families empty; subsequent committed marks survive
restarts. Board layout/Town pinned cells use the separate Board migration. Ordinary
Town placement and device preferences retain their current ownership.

No terminal text, receipt content, credentials or runtime fences enter this family.
Current Desk stops follow source/session lifetime and are never displaced by
history. Inactive/ended Desk history retains at most 500 rows, oldest-first;
known-session restart captures stay unresolved/protected during source recovery,
and are classified only by fresh observation or confirmed unavailability.
Entering reconnect recovery protects known captures again before any history
trimming, including sources already observed earlier in the process. There
are still at most 40 recent opens and 128 watches. Desk
wire metadata and serialized SQLite rows each have a 768 KiB budget, leaving
headroom below the unchanged 1 MiB frame ceiling. History yields first to the byte
budget; if current metadata alone exceeds it, World reports `Desk capacity
exceeded` and refuses the operation without evicting current stops, acknowledging
a failed review or stopping the service. Capacity preflight uses the writer's
canonical unresolved binding representation for the entire resulting plan,
reserves for the worker's commit timestamp and applies shrinking updates before
growth, so a capacity-refused observation cannot leave a committed prefix.
Malformed native identities refuse the whole observation before writes or
absence classification. The refusal is nonfatal, leaves existing rows intact,
and clears after a valid current observation; no partial filtered listing can
prove terminal absence. Without native progress, World cannot discover a complete
work/completion cycle it never observed. Process-crash tests do not establish
physical power-loss durability.

### Upgrade from separate completion checks

Schema 10 retires `world.completion_seen.list` and `.mark`: Town, Desk and Needs
you use only Desk's stop-qualified review. Upgrade atomically preserves the
original Desk/watch rows and bindings. A private service-only archive retains at
most the newest 4,096 legacy receipts, with a separate 64 MiB canonical serialized
row budget. A budget violation refuses the upgrade with a labelled error and
leaves schema 9 intact; it never raises the 1 MiB frame limit. Receipts never
appear in Desk responses and add no controls or service verbs.

After upgrade, a fresh complete unambiguous observation can convert a receipt
only for the same connection ID, terminal, known session and unchanged native
state-change sequence. It marks the current canonical Desk stop in the same
SQLite transaction that removes the receipt. Replacement, unknown ownership or
native progress permanently disqualifies it; a newer Desk review or exact Undo
cannot be overwritten. Unknown-session receipts never transfer review, because
Herdr exposes no checkable runtime-instance proof. Such work can need review once
again after upgrade. Missing sequence proof defers conversion.

Unresolved receipts drain when a fresh complete original-source observation proves
the terminal gone, or 30 days after migration, even if the source stays offline.
Restart retains the original migration deadline. The archive accepts no new
receipts; a later release will remove its table. Ordinary Desk history and current
stop protection keep their existing independent bounds.

An archive proof admitted before the 30-day deadline cannot transfer review if
the resolving Desk write reaches the deadline: the writer rechecks it within
that same SQLite savepoint. Activity must also agree with the actual World leaf.
Sparse or duplicate agent metadata that would name a different activity token
defers transfer and retains the receipt until a safe matching observation; it
never substitutes that metadata for session or native-sequence authority.
