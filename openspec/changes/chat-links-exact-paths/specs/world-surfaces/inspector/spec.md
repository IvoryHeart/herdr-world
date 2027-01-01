## MODIFIED Requirements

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

#### Scenario: A relative reference in agent text opens only from its own folder

- **WHEN** an agent's message (Chat, History, the Inspector conversation) has a relative file reference and the folder recorded with that message is known
- **THEN** the reference opens only that folder joined with the path, the target its hover names, on that agent's host and connection; a same-named file under the repository root, the agent's starting folder or a Ranger source's workspace is never opened instead
- **AND** a candidate inside the checkout is checked as a checkout-relative path, under the same canonical-path confinement as the read that opens it
- **AND** the existence check is read-only and bounded (one candidate for a link) on the originating connection and runtime generation, and a late answer from a replaced binding is discarded
- **AND** when it does not exist, the file viewer says “File not found” with the requested path and the place looked, and no missing file is read
- **AND** a message or Ranger answer with no published folder keeps a relative path as plain text; no other folder replaces it

#### Scenario: A relative reference in terminal output opens the file that exists

- **WHEN** terminal output has a relative file reference and the terminal pane's folder is known
- **THEN** the reference opens the first file that exists on that host and connection under, in order: that folder, its repository root (the nearest folder at or above it holding `.git`), the agent's starting folder when it differs, then its workspace root, as before
- **AND** existence checks are read-only and bounded (at most 16 repository markers and one candidate per base for a link), and the terminal shows no link when no candidate exists
