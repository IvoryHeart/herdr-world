## ADDED Requirements

### Requirement: Bounded history of a long live transcript

World SHALL read a local JSONL transcript's appended bytes only and SHALL keep a bounded recent window of it parsed. For such a transcript, Chat's older-history loading SHALL end at the start of that window. The quest, artefacts, usage-limit stop, title, commands, statistics and token totals SHALL still cover the whole session, and the ATIF download SHALL contain every step.

#### Scenario: Scrolling back past the kept window

- **WHEN** a long transcript's earlier records have been folded out of the kept window and the user loads earlier messages
- **THEN** history pages back to the window's first entry and reports no more entries, without reading the whole file

#### Scenario: Whole-session facts after folding

- **WHEN** records carrying a checklist, an artefact or a usage-limit refusal have been folded out of the kept window
- **THEN** the desk, quest and statistics still show them as a whole-file read would, and a later answer still ends the usage-limit stop

#### Scenario: Whole-session export

- **WHEN** the user downloads the ATIF trajectory of a long transcript
- **THEN** World reads the whole file once more in chunks and the download contains every step
