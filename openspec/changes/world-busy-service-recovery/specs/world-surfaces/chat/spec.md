## ADDED Requirements

### Requirement: Chat never claims an empty conversation before reading it

Chat SHALL say it is loading the conversation until its first history read for
the pane completes, and SHALL say the conversation has no messages only after a
read says so.

#### Scenario: Chat opens on a pane with a long transcript

- **WHEN** Chat opens and its first history read has not completed
- **THEN** it says the conversation is loading, never that there are no
  messages

### Requirement: A bound pane's missing session is transient

Chat SHALL treat a `no_session` answer as transient for a pane World saw bound.
While transient, Chat SHALL keep the shown conversation, say it is re-checking
and read again a bounded number of times. When the re-checks are spent, Chat
SHALL keep the shown messages with a note that they are the last read; with
nothing shown it SHALL say the session was lost. Integration-install advice
SHALL be shown only for a pane never seen bound.

#### Scenario: A bound pane answers no session once

- **WHEN** Chat shows a bound conversation and the next answer for that pane is
  `no_session`
- **THEN** Chat keeps the messages, says it is re-checking, and the next read
  that finds the session updates the conversation in place

#### Scenario: The session stays missing

- **WHEN** a bound pane answers `no_session` through every re-check
- **THEN** Chat keeps its messages with a note that they are the last read,
  and shows neither "Conversation unavailable" nor install advice

### Requirement: Qualified evidence that a pane was bound

A pane counts as seen bound only when World publishes a session fingerprint on
its leaf, or Chat shows a bound answer read from the same connection, runtime
generation, pane and agent. Chat SHALL NOT derive this evidence from a raw
runtime session field or keep it beyond its own window.

#### Scenario: A pane never seen bound

- **WHEN** a pane with no published session fingerprint and no bound answer
  shown answers `no_session`
- **THEN** Chat shows the integration-install advice

#### Scenario: A runtime restart reuses the pane ID

- **WHEN** Chat showed a bound answer and the runtime generation, connection or
  agent of the pane changes
- **THEN** that answer is not evidence for the new occupant
