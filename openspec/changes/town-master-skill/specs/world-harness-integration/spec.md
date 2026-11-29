## MODIFIED Requirements

### Requirement: Herdr-shaped World integration per harness

World SHALL offer one integration per harness that Herdr integrates, under
Herdr's harness names, through `herdr-world integration install <harness>`,
`herdr-world integration uninstall <harness>` and `herdr-world integration
status [<harness>]`.

#### Scenario: Integration files and installation authority

- **WHEN** World installs, removes or inspects a harness integration
- **THEN** Each integration SHALL consist only of World-named files in
  the harness's own user extension folders, plus, where stated, one World-owned
  configuration entry. Each World file SHALL carry the marker lines `installed by
  herdr-world`, `HERDR_WORLD_INTEGRATION_ID=<id>` and
  `HERDR_WORLD_INTEGRATION_VERSION=<n>`. World SHALL resolve each harness's
  folders from the same variables Herdr uses, and SHALL NOT create a harness's
  configuration folder. Installation SHALL follow an explicit install command, local Settings action
  or the local discovery flow specified below; observation and normal service
  startup SHALL NOT install integrations.

#### Scenario: Status lists every harness
- **WHEN** the operator runs `herdr-world integration status`
- **THEN** it prints a summary per Herdr harness name followed by each managed skill’s name, state, version and path in Herdr's form,
  `<harness>: <state> (<path or reason>)`, where state is `current (vN)`,
  `outdated` (with `vN` when parseable), `not installed` or `unsupported`

#### Scenario: Harness folder missing
- **WHEN** the operator installs an integration for a harness whose
  configuration folder does not exist on the host
- **THEN** World writes nothing and says the folder must exist first

#### Scenario: Status from the files
- **WHEN** World's file for a harness is missing, has a lower or invalid version
  marker, or has at least the release's version
- **THEN** status reports `not installed`, `outdated` (with a version only when
  parseable) or `current (vN)` respectively, without another installation record

### Requirement: World skill for every harness

Every integration SHALL install `herdr-world/SKILL.md` and a sibling
`town-master/SKILL.md` in the harness's user skill folder. The `herdr-world`
body SHALL be the release's `herdr-world --skill` text, covering `ask`, `result`,
`task-summary` and `stamp`. The Town master guide SHALL cover the operating
routines specified below. Both SHALL carry Agent Skills frontmatter, the same
World management markers and independently versioned release content.

#### Scenario: Bundle state and lifecycle

- **WHEN** World reports, installs, updates or removes a harness integration
- **THEN** Status SHALL report each skill independently; the integration
SHALL be current only when both are current, not installed only when both are
absent, and outdated otherwise. Install and update SHALL refresh both guides;
uninstall SHALL remove both managed files, preserving unrelated content and
refusing unmanaged files before modifying either guide.

#### Scenario: Skill folder support and shared ownership

- **WHEN** World installs or uninstalls a harness skill
- **THEN** A harness without a
  documented user skill folder SHALL report `unsupported` with the reason, and
  install SHALL write nothing for it. Harnesses that share a user skill folder
  SHALL share both skill files, and uninstalling for one of them SHALL name the others
  that lose both.

#### Scenario: Install the skill for Codex
- **WHEN** the operator runs `herdr-world integration install codex`
- **THEN** `herdr-world/SKILL.md` and `town-master/SKILL.md` appear in Codex's user skill folder with the
  release's version, and status for `codex`, `pi` and `kimi` shows both paths

#### Scenario: Harness without a skill folder
- **WHEN** the operator installs the integration for a harness whose skill
  folder is not documented
- **THEN** World writes nothing and reports `unsupported` with the reason

#### Scenario: Guide changes
- **WHEN** a release changes the managed skill text
- **THEN** that skill's version is higher than the previous release's, and
  installed copies report `outdated`

#### Scenario: Update an older or incomplete installation
- **WHEN** either managed skill is missing while the other is installed, or has a lower version marker
- **THEN** status identifies that skill and the integration is outdated
- **AND** Install repairs both skills and status reports each as current

#### Scenario: Shared removal preserves user files
- **WHEN** the operator uninstalls Codex with both shared skills installed
- **THEN** both managed files are removed for Codex, Pi and Kimi, and the other readers are named
- **AND** unrelated files and nonempty skill folders remain

#### Scenario: Unmanaged sibling
- **WHEN** either skill path contains an unmanaged file
- **THEN** Install and Uninstall refuse before changing either guide or Claude configuration

### Requirement: Local Settings integration management

Settings → Agent integrations SHALL show World's integration state plus each managed skill's name, version, state and path beside
Herdr's for the local service host, with Install, Update and Remove using the
same installer and environment as the CLI. Install and uninstall SHALL be
operator-only actions; agent-originated calls SHALL be denied. Local actions
SHALL NOT mutate an SSH host or choose another connection as fallback.

#### Scenario: Install from local Settings
- **WHEN** the operator chooses Install for a supported local harness
- **THEN** the local World row reports the installed release's integration
  and Herdr's integration remains unchanged

#### Scenario: An agent tries to install
- **WHEN** an agent invokes a World integration install or uninstall verb
- **THEN** admission refuses it before filesystem mutation

## ADDED Requirements

### Requirement: Town master operating guide and verified seat check

World SHALL provide a single-file Town master operating guide and a verified `herdr-world whoami` role read. The guide SHALL use shipped runtime-neutral commands, and the read SHALL report the existing seat without adding authority.

#### Scenario: Load the Town master operating guide

- **WHEN** a harness loads the installed Town master skill
- **THEN** The `town-master` description SHALL trigger when the caller holds the Town master
role or the owner asks it to oversee, coordinate or run the Town. Its single
`SKILL.md` SHALL teach census, inspection, steering, delegation, event waits and
reporting using shipped runtime-neutral World commands. `runtime ls` SHALL be
its live capability source; it SHALL install no scripts or generated capability
list. The guide SHALL explain that the seat grants no authority and only the
owner assigns it.

#### Scenario: Read the existing seat without authority

- **WHEN** a caller runs `herdr-world whoami`
- **THEN** `herdr-world whoami` SHALL report `town_master: true|false` in human output and
its JSON result. True SHALL require a verified caller whose connection and
terminal match World's current resolved Town master. Unverified, absent and
foreign seats SHALL report false. This read SHALL NOT assign the role or grant
additional command permissions.

#### Scenario: Master and other callers
- **WHEN** the Town master and another pane each run `herdr-world whoami`
- **THEN** only the verified caller at the assigned connection and terminal reports `town_master: true`

#### Scenario: Spoofed or repeated terminal address
- **WHEN** an unverified caller claims the master's pane, or a verified caller on another connection has the same terminal address
- **THEN** `whoami` reports `town_master: false`
