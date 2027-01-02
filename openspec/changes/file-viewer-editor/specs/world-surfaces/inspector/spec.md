## ADDED Requirements

### Requirement: The file viewer has a navigator

The file viewer SHALL show a navigator in its side panel whose top folders are the pane host's
rooms and World's Library, picked at the top. A room shows the same Files tree Files uses; the
Library lists its notes by source. Opening a file or note there SHALL open it in the viewer's
tabs, and a Library note SHALL use the same viewer and editor as a file.

#### Scenario: Open from the navigator

- **WHEN** the user picks a room in the navigator and opens a file in its tree
- **THEN** the file opens as a tab of the pane's viewer, read on that room's connection
- **AND WHEN** the user picks Library and opens a note
- **THEN** the note opens as a tab of the same viewer

#### Scenario: A narrow viewer

- **WHEN** the viewer is too narrow for the navigator and the file side by side
- **THEN** the navigator hides behind a button that shows it over the file, and opening a file
  there shows the file

### Requirement: The file viewer edits text through World

The viewer SHALL edit a text file with an editor loaded the first time a file is edited, offering
multi-cursor, find and replace, go to line and undo/redo. Save SHALL go through World: a file by
the closed World action `file.write` on its room's own connection and generation, a Library note
by the Library's revisioned update. A save SHALL be refused when the file changed since the draft
started. Folders, binary and big files SHALL stay read-only.

#### Scenario: Edit and save

- **WHEN** the user clicks Edit, changes the text and presses Save or Ctrl+S
- **THEN** the tab shows a dot while unsaved, and the save writes the file on its own host through
  `file.write`, keeping its line endings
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

### Requirement: The file viewer window moves and resizes

On desktop the viewer window SHALL move by its title bar and resize like other windows, and its
place and size SHALL be remembered per pane like a floating terminal's. On a phone it SHALL stay a
screen with Back. Only the window's place is kept; the viewer's files are still not stored.

#### Scenario: The window keeps its place

- **WHEN** the user drags the viewer by its title bar or resizes it, closes it and opens a file in
  that pane again
- **THEN** the viewer opens at the same place and size, fitted to the screen
