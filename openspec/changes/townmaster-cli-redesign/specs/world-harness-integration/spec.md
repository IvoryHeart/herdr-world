## ADDED Requirements

### Requirement: Town master guide in each published harness integration

World SHALL ship `town-master/SKILL.md` beside `herdr-world/SKILL.md` in
every supported published harness integration. It SHALL use the existing
installer, Settings, discovery, removal preferences and managed-file
ownership rules. Each guide SHALL have an independent version. The Town
master guide SHALL be self-contained and use World's CLI and live capabilities
for coordination, including verified parent reporting and supported directed
asks across paired Worlds. Public distribution SHALL follow the joint release
gate in the agent CLI contract.

#### Scenario: Upgrade a one-guide integration

- **WHEN** a published harness has only the managed World guide
- **THEN** CLI and Settings SHALL show the missing sibling and the bundle as needing update, and the next authorized install or refresh SHALL repair the bundle

#### Scenario: User-owned guide occupies either path

- **WHEN** either guide path contains unmanaged content
- **THEN** preflight SHALL preserve the content and refuse the bundle mutation before changing either guide or the Claude limits tap

#### Scenario: Remove a shared integration

- **WHEN** an operator uninstalls an integration with a shared skills folder
- **THEN** World SHALL remove both managed guides, name the affected harnesses and honor the existing shared removal preference on later automatic refresh

### Requirement: Town master seat discovery

World SHALL derive the `whoami` Town master flag from its existing seat and
an exact verified caller binding. The flag SHALL grant no additional command
authority.

#### Scenario: Stale or unverified seat claim

- **WHEN** the caller cannot be verified as the current occupant of the exact Town master seat
- **THEN** `whoami` SHALL report the flag as false
