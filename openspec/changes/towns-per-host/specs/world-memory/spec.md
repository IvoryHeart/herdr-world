## MODIFIED Requirements

### Requirement: Supported host and file boundary

Memory access SHALL work on any Unix host World reaches, without Python, Bun or Node on the host. It SHALL read through the host's herdr-core API, or with plain `sh` over SSH only on a host whose only runtime is Herdr TUI, as `runtime-federation` requires. Windows hosts, symlinks, hardlinks,
special files, binary files, non-UTF-8 data and non-Markdown entries SHALL refuse.
Cursor and oh-my-pi `.mdc` rules SHALL remain readable and searchable under the
same protections, with editing limited to `.md`.

#### Scenario: Browse a rule that cannot be edited

- **WHEN** the user opens a supported `.mdc` rule
- **THEN** read and search work under the ordinary limits and management is refused

#### Scenario: A host without Python

- **WHEN** the user opens the Library for a Unix host that has no Python 3
- **THEN** the host's memory files are listed, read and searched under the ordinary limits, and saves keep their revision checks
