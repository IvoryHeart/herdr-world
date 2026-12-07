## ADDED Requirements

### Requirement: Chat source links open in Files

Activating a local source link in Chat SHALL select **Files** in that same
Inspector, and its view selection SHALL say Files. A link that cannot open
SHALL state its reason in one line inside Files. Nothing a link opens SHALL be
shown beside the conversation, and the Chat column and its message box SHALL
keep their full width. Chat SHALL keep its scroll place while another view is in
front of it.

#### Scenario: A link cannot open

- **WHEN** a source link's file is missing, its message folder is unknown, or its
  binding is stale
- **THEN** Files is selected and shows the reason, and Chat keeps its width and
  shows no notice

#### Scenario: Return to Chat

- **WHEN** the user scrolls back in Chat, opens a link and returns to Chat
- **THEN** Chat shows the same place in the conversation

### Requirement: Chat source links of an agent without a worktree

When the agent's worktree evidence has been read and no worktree is selected,
an absolute or recorded-folder source link SHALL read on the agent's own
connection and runtime generation under the host's existing Files filesystem
rules, without a worktree binding, and Files SHALL say the file is read on the
host and offer a worktree choice. Evidence that has not been read, or a
selection being read again, SHALL NOT open a host read.

#### Scenario: A coordinator in a plain folder opens its own file

- **WHEN** an agent without a worktree has a Chat link to a file in its working
  folder
- **THEN** Files opens that file at the line, with Files selected and no
  worktree chooser in its place

### Requirement: Media previews or explains

Files SHALL preview videos inline with byte ranges. A video the browser cannot
play, and any file no preview can show, SHALL say so plainly and offer
Download; Files SHALL NOT show an empty viewer.

#### Scenario: An unplayable video

- **WHEN** a Chat link opens a video the browser cannot decode
- **THEN** Files says the video can't play in this browser and offers Download
