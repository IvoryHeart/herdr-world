## ADDED Requirements

### Requirement: Integration folders on a host

World SHALL discover existing harness folders from ordered nonempty variables, defaults, native profiles and marker evidence, without a settings list. It SHALL deduplicate by real path and accept at most eight folders per harness and inspect at most 64 matching home entries. A sibling requires a supported prefix, one separator and an alphanumeric suffix excluding backup names, a same-owner directory inside home and the registered file or directory markers.

#### Scenario: Integration folders on a host with multiple folders

- **WHEN** two marked configurations exist and no service variable is set
- **THEN** install, uninstall, status and sync SHALL address both, or just the discovered key or path selected with `--folder`. Status SHALL identify each folder and its evidence. Shared skill ownership SHALL be preserved and Herdr integrations SHALL run in each applicable folder.

#### Scenario: A folder appears after an uninstall

- **WHEN** a user removes a harness integration without selecting a folder
- **THEN** sync SHALL also skip configurations discovered later, including after an upgrade. An explicit selected install SHALL reenable only the selected configuration. Shared skills SHALL retain one preference and appear once.
