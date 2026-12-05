## ADDED Requirements

### Requirement: Conversation navigation and inspection inside Chat

Chat SHALL offer the same conversation minimap component as Ranger at desktop and phone widths. Chat controls SHALL expose timeline entries, full tool arguments/output, session statistics including tokens, session file and records, transcript preview and raw export. There SHALL be one Chat composer and no separate Details conversation view. Existing send authority, bounded history loading and qualified session reads SHALL remain unchanged.

#### Scenario: Navigate a conversation on desktop or phone

- **WHEN** Chat displays multiple entries
- **THEN** the rail is visible, selecting a mark reveals its corresponding message, and a narrow window uses the component’s horizontal rail

#### Scenario: Inspect and export from Chat

- **WHEN** the user opens Chat’s timeline or session controls
- **THEN** full tool output, statistics and export remain available without replacing Chat with another conversation or creating another composer

#### Scenario: Open inspection panels from the Refresh row

- **WHEN** Chat is displayed at desktop or phone width
- **THEN** Timeline and Session controls remain visible beside Refresh, and either expanded panel has a visible, scrollable area while the single Chat composer remains available

#### Scenario: Metadata or export is unavailable

- **WHEN** a qualified session read or raw export fails
- **THEN** Chat shows the error without silently selecting another host or transcript
