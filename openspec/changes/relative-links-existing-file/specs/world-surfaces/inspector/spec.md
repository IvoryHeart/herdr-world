## MODIFIED Requirements

### Requirement: Agent file references open on their originating host

Chat, Ranger and terminal local file links SHALL open Inspector Files at the referenced line on their originating connection and runtime generation, including worktrees, ignored folders and sibling repositories that the host already permits the owner to read.

#### Scenario: References outside the originating checkout

- **WHEN** an agent in the main checkout supplies an explicit absolute link to a linked worktree, a gitignored file or another repository on the same host
- **THEN** Files displays that exact file and line without requiring a manual space or worktree switch, on desktop and phone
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
- **THEN** Files shows “File not found”, the requested path and a Copy button
- **AND** the browser stays on World and the panel is not blank

#### Scenario: A relative reference opens the file that exists

- **WHEN** an agent's message or terminal output has a relative file reference and its folder is known (the message's recorded folder, or the terminal pane's folder)
- **THEN** the reference opens the first file that exists on that agent's host and connection under, in order: that folder, its repository root (the nearest folder at or above it holding `.git`), then the agent's starting folder when it differs; the terminal tries its workspace root last, as before
- **AND** the same shared resolver decides this for Chat, History, the Inspector conversation and terminal link detection
- **AND** a candidate inside the checkout is checked as a checkout-relative path, under the same canonical-path confinement as the read that opens it, so a candidate that escapes the checkout is skipped and the next candidate can win
- **AND** existence checks are read-only and bounded (at most 16 repository markers and one candidate per base for a link) on the originating connection and runtime generation, and a late answer from a replaced binding is discarded
- **AND** when no candidate exists, Files says “File not found” with the requested path and each place looked, and no missing file is read; the terminal shows no link
- **AND** a message with no known folder stays unavailable; no other folder replaces it
