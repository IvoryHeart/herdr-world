## ADDED Requirements

### Requirement: The file viewer has a navigator

The file viewer SHALL show a navigator in its side panel with a **Files | Library** switch at
its top, Library where the pane's host has one. Files shows the host's rooms with the tree Files
uses. Library shows the host's Library for the pane's agent's project, or another or all projects,
in the Library's own colours, with who reads each file and the project's rules on one page.
Opening a file on either side SHALL open it in the viewer's tabs, with the same viewer and editor.

#### Scenario: Open from the navigator

- **WHEN** the user picks a room on the Files side and opens a file in its tree
- **THEN** the file opens as a tab of the pane's viewer, read on that room's connection
- **AND WHEN** the user switches to Library and opens a file there
- **THEN** the file opens as a tab of the same viewer

#### Scenario: The Library side

- **WHEN** the user switches the navigator to Library
- **THEN** it shows the agent's project's shelves in the Library's colours, each file with the
  agents that read it, a project picker with all projects, and Rules on one page

#### Scenario: A narrow viewer

- **WHEN** the viewer is too narrow for the navigator and the file side by side
- **THEN** the navigator hides behind a button that shows it over the file, and opening a file
  there shows the file

### Requirement: One file is one tab

The viewer SHALL hold each open file and its draft by the pane's connection and the file's
absolute path on the host. Opening the same file from Files and from the Library SHALL select
the one tab and keep its one draft; the tab keeps the way it was first read and saved.

#### Scenario: The same file from both sides

- **WHEN** a file the Library holds is open with unsaved changes from Files, and the user opens
  it from the Library
- **THEN** the viewer selects that tab, with the same draft, and no second tab opens

### Requirement: The agent window opens the project's rules

An agent window SHALL have a Library button where the host's Library reads that agent's harness.
One press SHALL open the pane's viewer beside the window at the agent's project's rules on one
page: its instructions and rules files, each with its text and the agents that read it, with the
navigator on the Library side. Each file the Library holds SHALL show a "Read by" line naming the
agents that load it, as the Library publishes them, with past readers marked.

#### Scenario: Library button

- **WHEN** the user presses Library on an agent window
- **THEN** the viewer opens at "Rules · <project>", listing the project's instructions and rules
  files with who reads each, and a file there opens as its own tab

#### Scenario: Read by

- **WHEN** a file the Library holds is shown in the viewer
- **THEN** a "Read by" line under its bar names the agents that read it, or says nobody reads it
  now

### Requirement: The file viewer edits text through World

The viewer SHALL edit a text file with an editor loaded the first time a file is edited, offering
multi-cursor, find and replace, go to line and undo/redo. Save SHALL go through World: a file by
the closed World action `file.write` on its room's own connection and generation, a Library note
by the Library's revisioned update. A save SHALL be refused when the file changed since the draft
started. Folders, binary and big files SHALL stay read-only.

#### Scenario: Edit and save

- **WHEN** the user clicks Edit, changes the text and presses Save or Ctrl+S
- **THEN** the tab shows a dot while unsaved, and the save writes the file on its own host through
  `file.write`, keeping its line endings: a CRLF file stays CRLF after editing
- **AND WHEN** a Markdown file is shown
- **THEN** it keeps its rendered view with a View/Edit switch, and View shows the draft

#### Scenario: The file changed on disk

- **WHEN** the file changes on its host while the draft has unsaved changes, or a save finds it
  changed
- **THEN** the viewer says the file changed on disk, keeps the draft and offers Reload (drop mine)
  or Keep mine; a draft with nothing unsaved follows the file without asking

#### Scenario: Read-only files

- **WHEN** the shown file is a folder, binary, an image or larger than the preview limit, or a
  Library entry the Library does not edit
- **THEN** there is no Edit and the viewer says why

#### Scenario: Unsaved changes are not lost silently

- **WHEN** the user closes a tab or leaves the page with unsaved changes
- **THEN** the viewer asks first; drafts live in page memory with the open files and are never
  stored
- **AND WHEN** the pane already edits as many files as it keeps open (12) and more files open
- **THEN** no draft is dropped: only saved files close to make room, and Edit on another file
  says to save or discard one first

### Requirement: The file viewer window moves and resizes

On desktop the viewer window SHALL move by its title bar and resize like other windows, and its
place and size SHALL be remembered per pane like a floating terminal's. On a phone it SHALL stay a
screen with Back. Only the window's place is kept; the viewer's files are still not stored.

#### Scenario: The window keeps its place

- **WHEN** the user drags the viewer by its title bar or resizes it, closes it and opens a file in
  that pane again
- **THEN** the viewer opens at the same place and size, fitted to the screen
