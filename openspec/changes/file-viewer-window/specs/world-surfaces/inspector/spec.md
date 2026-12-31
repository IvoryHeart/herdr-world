## ADDED Requirements

### Requirement: Files open in a file viewer window beside the agent

In Town, Board and Desk, a file opened from Files, a Chat or Ranger link, a terminal link, Changes
or a document link SHALL open in the file viewer of the agent's room, and the agent window SHALL
keep its Chat or Terminal shown. In Spaces, a Chat or terminal link SHALL open in the room's file
viewer. The viewer SHALL use the same preview as Files, and a room's open files SHALL be the same
in every view of this browser.

#### Scenario: Spaces keeps its Files preview

- **WHEN** a file opens from the Inspector's own Files in Spaces
- **THEN** the Inspector previews it in place, with review annotations and the file's changes
- **AND WHEN** a Chat or terminal link opens a file in Spaces
- **THEN** the file opens in the viewer docked beside the room's terminal and Inspector

#### Scenario: Placement

- **WHEN** a file opens on desktop
- **THEN** the viewer is placed beside the agent window; in Spaces it is docked beside the room's
  terminal and Inspector
- **AND WHEN** a file opens on a phone
- **THEN** the viewer is a screen over the agent window with Back

#### Scenario: Several files

- **WHEN** the user opens a second file in the same room
- **THEN** the viewer shows both as tabs, and the room's open files return after a reload in this
  browser

#### Scenario: A file is held by its own path

- **WHEN** a file is open in the viewer and the agent's working folder moves or is removed, or the
  agent is replaced
- **THEN** the viewer keeps reading that file by its absolute path on its originating connection,
  without the agent's worktree binding and without needing the room's current folder to exist, and
  its tab stays open

#### Scenario: The file changes or is deleted

- **WHEN** the shown file changes on the host
- **THEN** the viewer shows the new text within a few seconds
- **AND WHEN** the file is deleted
- **THEN** the viewer says it was deleted and keeps showing the last text

#### Scenario: The room's host is unavailable

- **WHEN** the room's connection is offline or stale
- **THEN** the viewer keeps the last text, says it is stale, and reads nothing from another
  connection
- **AND WHEN** the connection is current again
- **THEN** the viewer reads the file again on that connection

#### Scenario: Files keeps its tree

- **WHEN** the user opens a file from the agent window's Files tree in Town, Board or Desk
- **THEN** the tree stays in the agent window and the file opens in the viewer

## MODIFIED Requirements

### Requirement: Terminal file links use the originating Inspector

Activating a workspace file link in a terminal presented by Town or Board SHALL open the linked
file in the file viewer window of that terminal's room, beside that terminal's exact Inspector
window, read on the terminal's originating connection. The Inspector SHALL keep its Terminal.

#### Scenario: Terminal file links use the originating Inspector acceptance rules

- **WHEN** World opens, updates or uses an Inspector and its resources
- **THEN** The action SHALL preserve the originating connection, runtime generation,
  workspace, pane and file location. It SHALL NOT change another Inspector's active resource or file
  selection, redirect to a different pane, or require a prior manual Files selection. In Spaces
  the file opens in the docked file viewer of the terminal's room on the active connection.

#### Scenario: Open a link from one of several visual windows

- **WHEN** two terminal Inspectors are open and the user activates a file link in the second terminal
- **THEN** the file opens in the file viewer beside the second Inspector, and both Inspectors
  retain their resources and file state

#### Scenario: File link target retires

- **WHEN** the source Inspector's connection, runtime generation, workspace or pane retires before
  a file-link request is admitted
- **THEN** the request does not open the file in another Inspector or on another host, and the user
  receives an unavailable indication

### Requirement: Agent file references open on their originating host

Chat, Ranger and terminal local file links SHALL open the file viewer window at the referenced line on their originating connection and runtime generation, including worktrees, ignored folders and sibling repositories that the host already permits the owner to read.

#### Scenario: References outside the originating checkout

- **WHEN** an agent in the main checkout supplies an explicit absolute link to a linked worktree, a gitignored file or another repository on the same host
- **THEN** the file viewer displays that exact file and line without requiring a manual space or worktree switch, on desktop and phone
- **AND** its visible location identifies the actual repository or worktree

#### Scenario: Read authority and identity remain confined

- **WHEN** a file reference is activated
- **THEN** relative references remain confined by canonical path to the admitted checkout; traversal and symlink escapes from that root are refused
- **AND** explicit absolute references use only that host's existing filesystem-read authority and operating-system permissions
- **AND** a stale connection, generation, agent binding or late reply cannot read from or publish into another host or Inspector

#### Scenario: Ranger references carry source identity

- **WHEN** a Ranger answer includes a file link
- **THEN** its observed source identifies the connection, generation and workspace; multiple sources require an explicit source choice and an absent source produces an unavailable notice
- **AND** World never infers the host from the browser's current selection

#### Scenario: Missing reference

- **WHEN** the linked file does not exist
- **THEN** the file viewer shows “File not found”, the requested path and a Copy button
- **AND** the browser stays on World and the panel is not blank
