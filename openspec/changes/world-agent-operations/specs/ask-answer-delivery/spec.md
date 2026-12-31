## ADDED Requirements

### Requirement: Questions are queryable World things

World SHALL publish retained questions from its existing World-owned asks store
through the common query path, independently and from their asking agent.
Question identity, state, asker association and saved answers SHALL agree
across these selections. Retention and visibility SHALL follow existing policy;
runtime topology SHALL NOT own question records.

#### Scenario: Read a question independently and from its asker

- **WHEN** a caller uses `herdr-world get questions --agent builder`,
  `get question q-example` and `get agent builder` at one revision
- **THEN** each selection refers to the same retained questions and asker
- **AND** a question selection exposes its saved state and answer, if any
- **AND** answered, dismissed or withdrawn retained questions are still queryable
  under existing visibility, rather than disappearing with the open Needs you set

#### Scenario: The asking agent moves or leaves its runtime

- **WHEN** a question's asker moves or is soft-removed, or a native address is reused
- **THEN** World keeps the question's captured asker association and independent
  identity, even when that asker has no current runtime placement
- **AND** World never associates it with a different agent occupying the old address

### Requirement: Question actions preserve answer authority

`herdr-world question answer` SHALL use World's existing answer command path,
authority, self-answer guards, stored answer and qualified delivery rules.
Ordinary question queries SHALL be read-only and SHALL NOT acknowledge an
answer or settle its delivery merely by retrieving it.

#### Scenario: The owner answers a question

- **WHEN** the authorized owner uses `herdr-world question answer q-example TEXT`
- **THEN** World stores the answer and records the action through its command path
- **AND** every query selection observes the same saved answer after publication
- **AND** existing original-recipient qualification and uncertain-delivery rules apply

#### Scenario: Querying does not confer answering or delivery authority

- **WHEN** an agent reads a question or saved answer through `get`
- **THEN** that read does not grant permission to answer it or acknowledge delivery
- **AND** the asker still cannot answer its own question after a move
- **AND** existing verified-asker acknowledgement after successful output retains
  its separate authority and occurrence checks
