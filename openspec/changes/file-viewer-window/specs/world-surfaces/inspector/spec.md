## ADDED Requirements

### Requirement: Files open in a file viewer window beside the agent

In every view (Town, Board, Desk and Spaces), a file opened from Files, quick open, a Chat or
Ranger link, a terminal link, Changes or a document link SHALL open in the file viewer of the
pane it was opened from, and the agent window or Spaces Inspector SHALL keep its Chat, Terminal
or Files tree shown. The viewer SHALL use the same preview as Files.

#### Scenario: Spaces opens files in the viewer

- **WHEN** a file opens in Spaces from the Inspector's Files tree, quick open, Changes, a link in a
  preview, a Chat link or a terminal link
- **THEN** the file opens in the viewer of the room's active pane (or the room's own viewer when
  the Inspector shows another room), and that viewer is docked beside the terminal and Inspector
  (of the Inspector's room's and the focused room's open viewers, the one the latest open targeted,
  whether from a terminal, Chat or the Inspector); the Inspector keeps its Files tree, so reading never requires
  leaving Chat

#### Scenario: Placement

- **WHEN** a file opens on desktop
- **THEN** the viewer is placed beside the agent window; in Spaces it is docked beside the room's
  terminal and Inspector
- **AND WHEN** a file opens on a phone
- **THEN** the viewer is a screen over the agent window with Back

#### Scenario: Several files

- **WHEN** the user opens a second file from the same pane
- **THEN** the viewer shows both as tabs, until the page reloads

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

- **WHEN** the user opens a file from the Files tree of an agent window or the Spaces Inspector
- **THEN** the tree stays where it is and the file opens in the viewer

### Requirement: The file viewer belongs to the pane

Each pane's viewer state (open files, the shown file, each file's scroll position, the Files
tree's open folders and a checkout picked instead of the pane's own working folder) SHALL be keyed
by the pane's connection and pane id, never by the agent's current folder, SHALL be the same in
every view of the open page, and SHALL be held in page memory only: nothing is stored, so a reload
or another device starts fresh.

#### Scenario: The viewer belongs to the pane

- **WHEN** the user opens files, scrolls, opens tree folders or picks another checkout in one pane,
  and then shows another pane of the same room
- **THEN** the other pane shows its own viewer state, and the first pane's state returns when it is
  shown again on this page
- **AND WHEN** the pane's agent finishes or waits in the bin
- **THEN** the pane keeps its viewer state
- **AND WHEN** the pane closes on a host whose panes are all observed
- **THEN** its viewer state is forgotten; an offline or stale host forgets nothing

#### Scenario: Nothing is stored

- **WHEN** the page reloads or the same room is opened on another device
- **THEN** every pane shows its own working folder with no open files, and no viewer state,
  folder or checkout choice is read from browser storage or World

## MODIFIED Requirements

### Requirement: Terminal file links use the originating Inspector

Activating a workspace file link in a terminal presented by Town or Board SHALL open the linked
file in the file viewer window of that terminal's pane, beside that terminal's exact Inspector
window, read on the terminal's originating connection. The Inspector SHALL keep its Terminal.

#### Scenario: Terminal file links use the originating Inspector acceptance rules

- **WHEN** World opens, updates or uses an Inspector and its resources
- **THEN** The action SHALL preserve the originating connection, runtime generation,
  workspace, pane and file location. It SHALL NOT change another Inspector's active resource or file
  selection, redirect to a different pane, or require a prior manual Files selection. In Spaces
  the file opens in the docked file viewer of the terminal's pane on the active connection.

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

#### Scenario: A relative reference opens the file that exists

- **WHEN** an agent's message or terminal output has a relative file reference and its folder is known (the message's recorded folder, or the terminal pane's folder)
- **THEN** the reference opens the first file that exists on that agent's host and connection under, in order: that folder, its repository root (the nearest folder at or above it holding `.git`), then the agent's starting folder when it differs; the terminal tries its workspace root last, as before
- **AND** the same shared resolver decides this for Chat, History, the Inspector conversation and terminal link detection
- **AND** a candidate inside the checkout is checked as a checkout-relative path, under the same canonical-path confinement as the read that opens it, so a candidate that escapes the checkout is skipped and the next candidate can win
- **AND** existence checks are read-only and bounded (at most 16 repository markers and one candidate per base for a link) on the originating connection and runtime generation, and a late answer from a replaced binding is discarded
- **AND** when no candidate exists, the file viewer says “File not found” with the requested path and each place looked, and no missing file is read; the terminal shows no link
- **AND** a message with no known folder stays unavailable; no other folder replaces it
