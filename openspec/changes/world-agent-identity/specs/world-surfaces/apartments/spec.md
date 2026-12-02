## ADDED Requirements

### Requirement: A first census says it is still reading

What the census finds SHALL be kept in World's agent store. While a host's
census pass leaves transcripts for a later pass, World SHALL publish the
Apartments counts as still reading, and views SHALL say so instead of a count.

#### Scenario: A first census still reading

- **WHEN** a host's first census needs more than one pass
- **THEN** `world.snapshot` counts say it is still reading until the pass that reads the last transcript, or until the host disconnects
- **AND** Town's Apartments sign, its lobby board, the Apartments window and Board show that it is still reading rather than a number that keeps climbing

#### Scenario: Restart after a census

- **WHEN** World restarts after a census has recorded a host's residents
- **THEN** the residents list from the agent store at once and the census reads none of their transcripts again

## MODIFIED Requirements

### Requirement: Eviction and resident bounds

Evict SHALL require the Evict… then Evict confirmation, forget the resident and
leave its host transcript intact. Later census SHALL NOT recreate it; running
again followed by an ending World observes MAY do so. Apartments SHALL list
every resident from World's agent store, whatever its age or number, and
SHALL never trim the records automatically.

#### Scenario: Census sees an evicted transcript

- **WHEN** a later pass encounters a session the user evicted
- **THEN** it stays absent until it runs again and World witnesses its ending

#### Scenario: A session World did not start

- **WHEN** the census finds a session in a harness history that no World agent ran
- **THEN** World records it as an ended agent record holding that conversation, and Apartments lists it from the agent store like every other resident

#### Scenario: More than 5,000 residents

- **WHEN** the agent store holds more than 5,000 residents, or the census finds more than 5,000 past conversations
- **THEN** Apartments lists every one of them and every record stays in the store

#### Scenario: The residents table retires

- **WHEN** World upgrades a database whose residents table is full
- **THEN** every resident that table listed is still listed, and the census adds the sessions the table had trimmed

#### Scenario: Records repeating one conversation

- **WHEN** several agent records hold the same conversation and are the newest
- **THEN** that conversation is one resident, listed once
