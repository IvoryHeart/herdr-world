## ADDED Requirements

### Requirement: Town Library

Town's library SHALL open in place, as Places that open in place requires,
with the Reading room as its first level and All shelves as its second. Its
exterior, lot, sign and Town entry points SHALL stay as they are. Inside art
SHALL be drawn for its zoom, and agents in it SHALL be close-up characters, as
Town close-up agents requires.

#### Scenario: Town Library acceptance rules

- **WHEN** the user presses the library, its sign or Library in the town center ring
- **THEN** the Library SHALL open in place at the Reading room.

  The Reading room SHALL show at once the search field, the shared shelves
  (Yours and one per project, each with file and reader counts), the Made by
  agents board, and the active agents at one table per project (at most 12,
  then + N more). Each agent's name tag SHALL offer its Instructions, Rules
  and Memory counts, each opening that list, and its name opening What it
  reads.

  All shelves SHALL grow the building upward with floors for Yours, each
  project (at most 6, then More projects) and Agents, the named subagent
  memory. Every source SHALL have a readable shelf card listing its files with
  load badges, each row opening the book, and offering + Create for a missing
  file or + Add a note for a memory folder.

#### Scenario: Search with no press
- **WHEN** the user opens the Library and types "privacy"
- **THEN** matching books glow, a results card lists privacy.md:1, and pressing that line opens the book

#### Scenario: An agent's memory in one press
- **WHEN** the user presses Memory 4 on Builder's name tag
- **THEN** a card lists MEMORY.md, decisions.md, release-line.md and flaky-tests.md with their load badges

#### Scenario: Edit a file from a shelf card
- **WHEN** the user goes up to All shelves, presses decisions.md on world's Memory card, edits it and saves
- **THEN** the file changes on its host with the read revision, and a stale revision refuses as today

#### Scenario: Reduced motion
- **WHEN** reduced motion is on and the user searches the Library
- **THEN** matching books are marked without glowing in a loop

#### Scenario: Phone
- **WHEN** the Library is open on a phone
- **THEN** the reading room fills the width, name tags show the name and three short counts, and cards are bottom sheets
