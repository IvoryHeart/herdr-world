## ADDED Requirements

### Requirement: Agents open a document for the owner

`herdr-world open doc <path>` SHALL open a document in the World page that saw the owner last, or with `--all` in every open page, and print its link, like every `open` kind; `--print` SHALL print only the link, and an unverified caller SHALL get the link only. A relative path SHALL be taken from the caller's folder. World SHALL never change the file.

#### Scenario: An agent opens the report it wrote

- **WHEN** a verified agent whose working folder is a room's project folder runs `herdr-world open doc docs/report.md`
- **THEN** the page that saw the owner last opens a window beside its view showing the report rendered, with its pictures
- **AND** the command prints the link and exits 0

### Requirement: Open shows only documents from folders World shows

World SHALL show a document only from inside a room's folder or an agent's working folder on that host, as the World snapshot publishes them, and never from a disk's root or a home folder. The service SHALL refuse any other path with a message naming the allowed folders (exit 3), and a page SHALL refuse a link to one. The host read SHALL check the folder again and SHALL refuse a document whose real path, symbolic links followed, is outside that folder.

#### Scenario: A file outside World's folders is refused

- **WHEN** an agent runs `herdr-world open doc /etc/hosts`, and no room's folder or agent's working folder holds it
- **THEN** the command exits 3 with a message naming the folders World shows, and no page changes
- **AND** a hand-made link to that path opens nothing and says why

#### Scenario: A symbolic link out of the folder is refused

- **WHEN** a room's project folder holds `report.txt`, a symbolic link to a file outside every folder World shows, and an agent opens it
- **THEN** the document window shows that World refused to read it, and nothing of the outside file

### Requirement: A document opens in a window that follows the file

The page SHALL show the document in a window beside Town, Board or Desk, full screen on a phone. It SHALL render Markdown with its pictures, HTML, images and PDF, and other text as it is, from an agent's working folder as from a room's folder, and SHALL show the new version when the file changes while the window is open.

#### Scenario: The document follows the file

- **WHEN** the document window is open and the agent writes a new version of the file
- **THEN** the window shows the new version within a few seconds, without the owner reloading it

#### Scenario: A phone shows it full screen

- **WHEN** the owner opens the printed link on a phone
- **THEN** the document opens full screen, and Back closes it

### Requirement: An open document stays open when the agent's folder changes

A document the owner has open, in the document window or in an agent window's Files, SHALL keep showing and refreshing by its own path whatever the agent's working folder does next. The service SHALL keep admitting a folder it once admitted for a document or an agent's worktree, in memory only and bounded, with the real-path check unchanged. Files MAY offer to switch to the agent's new folder, and SHALL change folder only when the owner chooses.

#### Scenario: The agent moves while the owner reads

- **WHEN** the owner reads a file from an agent window's Files, or a document the agent opened, and the agent's shell moves to another folder of the same repository
- **THEN** the file stays on screen and shows the new version when it changes
- **AND** Files says the agent's folder changed and offers "Switch to the agent's new folder", which opens Files there
