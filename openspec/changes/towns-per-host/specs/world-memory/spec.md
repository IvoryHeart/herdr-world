## MODIFIED Requirements

### Requirement: Supported host and file boundary

Memory access SHALL work on any Unix host World reaches, with no Python on any host and no Bun or Node on another host, read as `runtime-federation` requires, with the protections below holding on every route. Windows hosts, symlinks, hardlinks, special files, binary files, non-UTF-8 data and non-Markdown entries SHALL refuse. Cursor and oh-my-pi `.mdc` rules SHALL remain readable and searchable under the same protections, with editing limited to `.md`.

#### Scenario: Browse a rule that cannot be edited

- **WHEN** the user opens a supported `.mdc` rule
- **THEN** read and search work under the ordinary limits and management is refused

#### Scenario: A host without Python

- **WHEN** the user opens the Library for a Unix host that has no Python 3
- **THEN** the host's memory files are listed, read and searched under the ordinary limits, and saves keep their revision checks

#### Scenario: A link on another host

- **WHEN** a memory file on buildbox is a symbolic link
- **THEN** the Library lists it as refused and never reads the file the link points to

## ADDED Requirements

### Requirement: File protections on every route

The Library SHALL NOT need Python on any host. On World's own computer, World SHALL check files in its own process. On another host, through its runtime (plain `sh` on a Herdr-TUI-only host), World SHALL check the type and link count of the file and each folder up to the memory root before and after each read, refusing a link, a hardlinked or special file, or a change. A save SHALL recheck the revision just before writing, write a temporary file in the same folder and rename it into place.

#### Scenario: Changed while reading

- **WHEN** a memory file on pi-lab changes between World's check before the read and its check after it
- **THEN** the read is refused with "changed while reading; refresh it", and nothing from that read is shown

#### Scenario: A save after another change

- **WHEN** the user saves a memory file on buildbox after the file changed on buildbox since it was opened
- **THEN** the save is refused as a conflict, and the file on buildbox is unchanged

#### Scenario: No Python on World's own computer

- **WHEN** World's own computer has no Python 3 and the user opens and saves a memory file there
- **THEN** the Library lists, reads and saves it, with links and hardlinked files refused and the revision checked
