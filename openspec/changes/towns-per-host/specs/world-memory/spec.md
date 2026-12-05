## MODIFIED Requirements

### Requirement: Supported host and file boundary

Memory access SHALL work on any Unix host World reaches without Python, Bun or Node there, read as `runtime-federation` requires, with the protections below holding on every route. Windows hosts, symlinks, hardlinks, special files, binary files, non-UTF-8 data and non-Markdown entries SHALL refuse. Cursor and oh-my-pi `.mdc` rules SHALL remain readable and searchable under the same protections, with editing limited to `.md`.

#### Scenario: Browse a rule that cannot be edited

- **WHEN** the user opens a supported `.mdc` rule
- **THEN** read and search work under the ordinary limits and management is refused

#### Scenario: A host without Python

- **WHEN** the user opens the Library for a Unix host that has no Python 3
- **THEN** the host's memory files are listed, read and searched under the ordinary limits, and saves keep their revision checks

#### Scenario: A link on a host without Python

- **WHEN** a memory file on buildbox, which has no Python 3, is a symbolic link
- **THEN** the Library lists it as refused and never reads the file the link points to

## ADDED Requirements

### Requirement: File protections on every route

Where the host has Python 3, the Library SHALL keep using its worker. Elsewhere, World SHALL check the file and every folder above it up to the memory root with `stat`, without following links, just before and just after each read, and SHALL refuse a link, a file with more than one link, a special file, or any change between the two checks. A save SHALL recheck the revision, write a new temporary file in the same folder and rename it over the entry.

#### Scenario: Changed while reading

- **WHEN** a memory file on pi-lab, which has no Python 3, changes between World's check before the read and its check after it
- **THEN** the read is refused with "changed while reading; refresh it", and nothing from that read is shown

#### Scenario: A save after another change

- **WHEN** the user saves a memory file on buildbox, which has no Python 3, after the file changed on buildbox since it was opened
- **THEN** the save is refused as a conflict, and the file on buildbox is unchanged
