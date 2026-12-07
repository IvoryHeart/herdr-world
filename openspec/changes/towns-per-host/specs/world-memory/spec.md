## MODIFIED Requirements

### Requirement: Supported host and file boundary

Memory access SHALL work on Unix hosts without Python and without Bun or Node on another host, through runtime-federation's routes. World SHALL follow links confined to the project and refuse external links, hardlinks, special/binary/non-UTF-8 files and non-Markdown entries. Cursor/oh-my-pi `.mdc` rules SHALL remain readable/searchable, with editing limited to `.md`. Windows support SHALL follow "Native Windows memory reads".

#### Scenario: Browse a rule that cannot be edited

- **WHEN** the user opens a supported `.mdc` rule
- **THEN** read and search work under the ordinary limits and management is refused

#### Scenario: A host without Python

- **WHEN** the user opens the Library for a Unix host that has no Python 3
- **THEN** the host's memory files are listed, read and searched under the ordinary limits, and saves keep their revision checks

#### Scenario: A link on another host

- **WHEN** a memory file on buildbox is a symbolic link
- **THEN** the Library reads and edits its target if it stays inside the project, preserving the link, and refuses it if the target leads outside the project

## ADDED Requirements

### Requirement: File protections on every route

The Library SHALL run local checks in Bun. On other Unix hosts it SHALL check type, link count and path identity before and after a read through the runtime, resolve contained links and refuse external links or changes. Saves SHALL recheck the content revision just before publishing a private temporary copy by rename. Native Windows reads SHALL follow the requirement below.

#### Scenario: Changed while reading

- **WHEN** a memory file on pi-lab changes between World's check before the read and its check after it
- **THEN** the read is refused with "changed while reading; refresh it", and nothing from that read is shown

#### Scenario: A save after another change

- **WHEN** the user saves a memory file on buildbox after the file changed on buildbox since it was opened
- **THEN** the save is refused as a conflict, and the file on buildbox is unchanged

#### Scenario: No Python on World's own computer

- **WHEN** World's own computer has no Python 3 and the user opens and saves a memory file there
- **THEN** the Library lists, reads and saves it, with contained links followed, external links and hardlinked files refused and the revision checked

### Requirement: Native Windows memory reads

Windows herdr-core hosts SHALL read known project instruction files through native `file.read` and show unavailable metadata/listings explicitly. They SHALL refuse create/update/delete until link, revision and atomic rename protections can be kept, with "Editing on this Windows host needs herdr-core's safe file operations (requested upstream)". This route SHALL NOT use PowerShell, cmd scripts or installed Unix tools.

#### Scenario: A Windows core with native reads only

- **WHEN** a Windows host offers `file.read` but lacks native metadata, directory listing, link resolution and atomic rename
- **THEN** known project instruction files are readable, folders/metadata that cannot be observed are explicit, every edit action is read-only with the upstream reason and no Windows shell or Unix program is run
