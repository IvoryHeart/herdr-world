# Distribution boundaries

## Purpose

Preserve downstream source, runtime and release identities. [UPSTREAM](../../../UPSTREAM.md),
[packaging](../../../docs/packaging.md) and [release](../../../docs/release.md) own exact versions
and operational details.

## Requirements

### Requirement: Minimal compatibility source
The repository SHALL derive its application foundation from an exact Roamgate synchronization
point and SHALL retain only Herdr World source, required upstream-derived source and generated legal
notices.

#### Scenario: External runtime distribution and updates

- **WHEN** World distributes or updates its application and runtime support
- **THEN** Herdr SHALL remain a separately installed external runtime: no World artifact bundles it.
  World installers and the Homebrew launcher MAY set up a missing herdr-core separately.
  Explicit Herdr TUI updates MAY upgrade the TUI to the release that World version
  verified, in Herdr's own default location; an installed core SHALL stay unchanged.

#### Scenario: Desktop archive
- **WHEN** a release archive is built
- **THEN** it contains the Herdr World executable, embedded web assets, complete generated dependency
  inventory and licence/copyright texts, asset notices and documentation, without a bundled Herdr
  runtime, a second Roamgate executable or the retired Rust compatibility bridge

#### Scenario: Installation reuses existing Herdr
- **WHEN** the standalone World installer performs a fresh install, or the Homebrew launcher starts
  the normal local World listener
- **THEN** an existing Herdr TUI or herdr-core discovered through its explicit
  binary, PATH or default location retains its version and installation owner
- **AND** when no core installation and no installed or reachable Herdr TUI
  are found, setup installs
  checksum-verified herdr-core in its own install location, starts it now and
  registers startup at login, and registers its default auto-connect World
  connection; a refused connection registration reports how to add it manually
- **AND** a reachable Herdr TUI server is reused without installing a second copy when
  its executable cannot be discovered
- **AND** an installed discovery result is admitted only after the selected entry
  is validated as a regular executable file; blocked entries are preserved and
  reported while World remains available
- **AND** a runtime appearing after lookup or during download is preserved;
  publication never replaces an existing filesystem entry
- **AND** Homebrew does not require a separate Herdr formula, bundle Herdr in its
  keg, or bootstrap for metadata/management commands or remote/custom endpoints
- **AND** failure of the optional runtime check or install warns with retry and
  opt-out guidance while World starts so remote profiles and in-app setup remain
  available

#### Scenario: Setup is skipped or World only observes
- **WHEN** `HERDR_WORLD_SKIP_HERDR=1` is set for installation or first launch,
  or World connects, retries or observes an existing runtime
- **THEN** that path does not install or start a runtime
- **AND** the opt-out leaves World available for existing and remote connections

#### Scenario: Explicit update brings Herdr forward
- **WHEN** an explicit World update, installer replacement or Herdr upgrade runs with an older Herdr TUI
- **THEN** World upgrades Herdr from the checksum-verified release and keeps a
  replaced binary for rollback
- **AND** it never downgrades a newer Herdr or Herdr server, replaces a package- or
  version-managed Herdr, or stops a running Herdr server; it hands a running server
  off live only when it can confirm that no service manager runs that server, and
  otherwise reports that a restart is needed
- **AND** an installed herdr-core remains unchanged

#### Scenario: Installer replacement finishes the World upgrade
- **WHEN** the standalone installer replaces an existing World executable with a release
  supporting update finalization
- **THEN** the new executable uses the same finalization as the CLI update, without
  selecting or downloading another World version
- **AND** it reports the Herdr upgrade/current state, harness integration and plugin
  outcomes, then restarts a running managed World service only when it uses that executable
- **AND** it reports whether the service restarted or why it did not; a failed Herdr
  step gives retry guidance and still permits the World restart
- **AND** `HERDR_WORLD_SKIP_HERDR=1` skips Herdr and its integrations while preserving
  the World restart; a failed restart reports failure without undoing the World install
- **AND** a selected older release without finalization support retains missing-only
  bootstrap and reports manual restart and upgrade guidance

#### Scenario: Explicit persistent setup finds a running Herdr
- **WHEN** the user explicitly requests managed setup for the default local session and sockets
- **THEN** World registers future user-service startup even if Herdr is already reachable,
  without restarting, stopping or activating a competing server
- **AND** missing executable discovery or failed registration reports failure rather than success
- **AND** a discovered directory or non-executable entry is preserved and refused before service mutation
- **AND** existing SSH, named-session and custom-socket setup restrictions remain enforced

#### Scenario: Uninstall current and legacy World user services
- **WHEN** the user runs `herdr-world service uninstall` on macOS or Linux
- **THEN** World removes its current and legacy user service definitions after
  successful stop/disable, using each launchd definition's actual label
- **AND** ownership evidence is required; unrelated services and herdr-core's
  login item remain untouched, configuration and tokens are preserved, and a
  service-manager failure retains the affected definition for retry

### Requirement: Reviewed release identity
Release preparation SHALL use a branch and reviewed PR. Final artifacts SHALL be built
from the final reviewed immutable release tag.

#### Scenario: Release preparation
- **WHEN** the release helper prepares a version
- **THEN** it produces a branch change without pushing main

#### Scenario: Cross-platform release candidate
- **WHEN** a reviewed `vX.Y.Z-rc.N` tag is published
- **THEN** all six desktop archives and downstream packages use that exact version,
  GitHub marks it as a prerelease, npm publishes it under `next`, a reviewed
  Homebrew PR proposes the separate RC Formula, and the stable Latest channels
  remain unchanged

### Requirement: Downstream lineage
Each World release SHALL identify its exact Roamgate synchronization point and distinguish derived
application source from compatibility with the external Herdr runtime.

#### Scenario: Stale reference
- **WHEN** validation finds a missing or stale Roamgate correlation
- **THEN** it fails rather than presenting an unrecorded upstream revision as World source

### Requirement: Single World product identity
All user-facing executables, archives, update metadata, services, configuration directories,
browser storage and Herdr plugin entries SHALL use Herdr World identities. Required licence and
copyright attribution SHALL name upstream projects without requiring them as separately installed
products. The embedded frontend and compiled service SHALL expose the same reviewed release version.

#### Scenario: Tagged application version
- **WHEN** a tagged release builds the embedded frontend and compiled service
- **THEN** both display or report that tagged version rather than a private development-manifest value

#### Scenario: Source development version
- **WHEN** World is built from a Git checkout without a reviewed release version injection
- **THEN** the frontend and service identify the reachable tag and source revision rather than
  displaying the private `0.0.0` manifest placeholder as the product version

#### Scenario: Plugin installation
- **WHEN** a user installs the `ivoryheart.herdr-world` Herdr plugin and invokes its start action
- **THEN** the plugin obtains and starts the matching Herdr World executable and exposes one World
  URL without installing or presenting Roamgate

#### Scenario: Released plugin without Bun
- **WHEN** a Unix or Windows user installs a published World plugin without Bun
- **THEN** its system installer verifies the matching World release checksum, metadata,
  executable version and native plugin support before replacing the installation
- **AND** cached `server/herdr-world-plugin.exe <verb>` actions remain usable,
  service operations retain the canonical World executable and update owner,
  and the external Herdr runtime is never stopped
- **AND** unreleased source builds and local linking explicitly continue to require Bun

#### Scenario: Existing browser state
- **WHEN** the Roamgate-derived World first runs on a browser that contains old World or Roamgate
  preference keys
- **THEN** it starts from validated World defaults and does not silently import old bridge URLs,
  credentials or presentation state

### Requirement: Computed capability feature map

The repository SHALL compute feature discovery from OpenSpec capability names, Purpose,
requirement names and adjacent notes, including surfaces, code and pitfalls.

#### Scenario: Feature discovery and source ownership

- **WHEN** contributors discover or update a feature
- **THEN** Text and
  JSON lookup SHALL expose matching spec paths, notes paths and owning Code paths without
  a committed index. Added or modified source files SHALL match at least one capability
  Code path; the existing source tree SHALL have owners before enforcement.
  Usage prose SHALL live in capability notes or the tutorial; FEATURES.md SHALL be generated
  at site build and SHALL NOT be committed or edited by feature PRs.

#### Scenario: Core desks cannot be dragged in Town

- **WHEN** an agent runs `bun run where "drag core desk"`
- **THEN** lookup includes the Town move requirement, Town drag code and herdr-core move path

#### Scenario: A new source has no capability owner

- **WHEN** a PR changes a source file not covered by any notes Code path
- **THEN** the PR check fails and names that file, regardless of any former map-impact explanation

### Requirement: Reviewed post-merge contract synchronization

Feature PRs SHALL express contract changes only in their OpenSpec change folder, alongside
implementation and capability notes.

#### Scenario: Synchronization ordering and failure

- **WHEN** completed merged changes are synchronized and archived
- **THEN** A main push SHALL queue a single bot PR that applies
  and archives completed merged changes in merge date order. Incomplete tasks SHALL remain
  active. A conflict SHALL restore that change's partial writes and stop the batch, preserving
  earlier successful archives for review. A stopped batch SHALL fail visibly even with no
  archives; successful prefixes SHALL still be published. Bot branch repairs SHALL survive
  subsequent main pushes. Automation SHALL never push to main or merge the PR.

#### Scenario: One feature changes

- **WHEN** a feature PR changes a contract
- **THEN** its contract edit is a change-folder delta rather than a direct current spec edit

#### Scenario: A later delta conflicts

- **WHEN** an earlier merged change archives successfully and a later change conflicts
- **THEN** the bot PR contains only the successful prefix, identifies the stopped change and leaves it and subsequent changes active

#### Scenario: Legacy synchronized changes precede this feature

- **WHEN** the feature-map migration encounters completed deltas already synchronized by the previous workflow
- **THEN** those deltas are archived once without rewriting current specs, and the next batch can reach unapplied deltas

#### Scenario: The first delta conflicts

- **WHEN** the oldest completed delta conflicts before any archive succeeds
- **THEN** the workflow fails and names that change in its log and summary rather than silently succeeding

### Requirement: Feature-local CLI declarations

World SHALL discover feature CLI commands from feature folders through a committed
generated index in development, tests and source-free compiled executables.
Existing help bytes, ordered command inventories, arguments, output, exit codes,
verb schemas and policies SHALL remain unchanged when adopting the extension slot.

#### Scenario: A feature declares CLI commands

- **WHEN** a feature adds its CLI declarations and regenerates the index
- **THEN** its commands appear in help and completion and its endpoint handlers
  resolve typed feature APIs without editing the shared router or service root
- **AND** duplicate names, unknown ordering anchors and cycles are refused

#### Scenario: An endpoint uses a feature API

- **WHEN** an authenticated CLI request dispatches to a feature handler
- **THEN** the existing verb admission and actor policy run before that handler
- **AND** API lookup and new effects retain the request's live recheck
- **AND** the extension introduces no startup, stop or storage ownership change

#### Scenario: Existing CLI features adopt declarations

- **WHEN** Memory and usage move their CLI implementations into their feature folders
- **THEN** full help, every command's help and ordered client/endpoint inventories
  match the captured baseline, including arguments, streams and exit codes
- **AND** the hand-recorded policy baseline stays byte-identical

### Requirement: Feature-local Town hosts

World SHALL discover Town panel or sign hosts through the existing committed web
feature index. Hosts SHALL display the shared World object without a view-owned
copy, additional source derivation or a write path around World.

#### Scenario: A feature adds a Town panel

- **WHEN** a feature declares a Town host in its own folder and regenerates the index
- **THEN** Town renders that host without a feature-specific edit to TownView or FeatureHosts
- **AND** hosts receive the same World objects, ordered by order then id, without a DOM wrapper

#### Scenario: The Town Master adopts the Town slot

- **WHEN** the existing Town Master figure and greeting panel move into their feature folder
- **THEN** their placement, toggling, shared greeting state and unmount cleanup remain identical
- **AND** canvas draw order and frame budgets remain unchanged and Town goldens have zero changed pixels

#### Scenario: The runtime setup panel adopts the Town slot

- **WHEN** the existing local runtime setup panel moves into its feature folder
- **THEN** its original aggregate-World readiness/error gate and position before the greeting figure are unchanged
- **AND** setup confirmation, greeting hold and error recovery retain their existing behavior

#### Scenario: Combined finish-line feature

- **WHEN** a synthetic feature supplies API, CLI and Town declarations
- **THEN** only generated indexes change outside its feature folders
- **AND** its API and CLI dispatch, Town mount and source-free executable discovery succeed
