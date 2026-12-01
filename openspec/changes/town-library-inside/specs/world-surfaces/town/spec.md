## ADDED Requirements

### Requirement: Town Library

Town's library SHALL open in place, inside its building, not in the place
window frame. Its exterior, lot, sign and Town entry points SHALL stay as they
are. The first level is the Reading room; All shelves grows the building
upward. Inside art SHALL follow the close-up art rules and agents up close SHALL
use the shared close-up agent.

#### Scenario: Town Library acceptance rules

- **WHEN** the user presses the library, its sign or Library in the town center ring
- **THEN** Town's camera SHALL settle on the building and its front wall SHALL
  fade to show the Reading room, without the building growing; the rest of
  Town SHALL stay visible and dimmed; Back, Escape and the location path SHALL
  step out one level at a time.

  The Reading room SHALL show at once the search field, the shared shelves
  (Yours and one per project, each with file and reader counts), New arrivals,
  and the active agents at one table per project (at most 12, then + N more).
  Each agent's name tag SHALL offer its Instructions, Rules and Memory counts,
  each opening that list, and its name opening What it reads.

  All shelves SHALL grow the building upward with floors for Yours, each
  project (at most 6, then More projects) and Agents' own notes, active agents
  first and past agents dimmed. Every source SHALL have a readable shelf card
  listing its files with load badges, each row opening the book, and offering
  + Create for a missing file or + Add a note for a memory folder.

  Every action SHALL have a focusable control with an accessible name.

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
- **WHEN** reduced motion is on and the user goes up to All shelves
- **THEN** the floors appear without growing and no book glows in a loop

#### Scenario: Phone
- **WHEN** the Library is open on a phone
- **THEN** the reading room fills the width, name tags show the name and three short counts, and cards are bottom sheets
