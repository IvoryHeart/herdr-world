## ADDED Requirements

### Requirement: Crew storage stays in the existing database

World SHALL store saved definitions and running crews in its existing database,
using the table ownership, identities and admission limits in this change's
design. Crew rows SHALL never be automatically trimmed. A limit SHALL refuse
the new admission explicitly without removing old data. Wakes SHALL reuse
outbox. There SHALL be no new data-folder file or browser storage key.

#### Scenario: Capacity is reached
- **WHEN** an admission would exceed 200 saved versions, 64 open crews, 2,000 open
  work items, 32 open duties per item or 32 rules per crew
- **THEN** World refuses the whole new admission with its limit and current count,
  retains all old rows and creates no orphan Group, duty, run or wake
- **AND** 64 KB definition text and the existing 500 Groups/32 members limits are
  enforced, while ended crew history remains retained outside open counts

#### Scenario: Comments reach their limit
- **WHEN** an item already has 500 comments or a new comment exceeds 4,000 characters
- **THEN** the comment is refused explicitly and none is removed or shortened
- **AND** verdicts, end evidence and result links still record through their
  bounded structured envelope, unaffected by the comment count; large evidence
  remains at its source and is linked, never copied or silently truncated

#### Scenario: No rules have new evidence
- **WHEN** a tick observes no changed event, deadline or timer occurrence
- **THEN** it performs no database write, checkpoint update, history append or
  snapshot revision increment

#### Scenario: Activation and optional speaker survive reopening
- **WHEN** a crew is committed with no speaker and an owner activation bound to
  observed installation evidence, then the database reopens on that installation
- **THEN** the same grant, pause state, absent speaker, Run identities and rule
  occurrences remain durable without inserting a speaker or a restart pause
- **AND** private activation evidence stays in the crews row, with no extra file
  or browser key; views receive continuity status rather than raw identifiers

### Requirement: Open work protects result evidence

A result referenced by any open crew work SHALL be protected from results
retention, atomically with its Record link. Protection SHALL apply in retention
selection and the serialized writer, including relinking and reopening work.
The existing 1,000-result target SHALL evict only eligible unprotected rows;
protection SHALL take precedence over that target. Crew Records SHALL keep links,
not copies of results or questions.

#### Scenario: Every retained result is protected
- **WHEN** more than 1,000 results belong to open work
- **THEN** all remain, storage reports the protected count and no result is refused
  merely to meet the 1,000 target
- **AND** completing or explicitly closing all referencing work makes a result
  eligible for the existing retention policy; the crew Record and its source
  identity remain retained even if the result later expires

#### Scenario: Retention races a new link or a reopen
- **WHEN** a trim and an operation linking or reopening work refer to the same result
- **THEN** the serialized transaction either protects the present result before
  deletion or refuses the stale link/reopen if the result is already absent
- **AND** it never acknowledges open work with a dangling required result;
  unresolved outbox protection remains in force independently

## MODIFIED Requirements

### Requirement: Replay retention cannot resolve domain work

The change log SHALL retain at most 10,000 references and expire rows after 24
hours on writes; expired or previous-incarnation cursors SHALL explicitly require reset.

#### Scenario: Replay cursors and domain retention

- **WHEN** World prunes or replays its change history
- **THEN** It SHALL scope cursors to the service incarnation and keep references/tombstones rather than duplicate
  record bodies without a reader requiring them. Unanswered asks, unresolved
  attention intents and results linked to open crew work SHALL survive history
  pruning. A retained domain record SHALL retain its finished attention evidence;
  trimming an eligible unprotected record SHALL also trim its finished attention
  rows. PR 1 SHALL create no answer-send backlog without a consumer; the
  answer-delivery follow-up introduces that effect with its consumer.

#### Scenario: Replay expires while an answer is pending
- **WHEN** retention removes the creation replay entry
- **THEN** the open ask and unresolved intent remain durable and actionable only
  under their original dispatch rules

#### Scenario: Replay expires while crew work is open
- **WHEN** replay retention removes a result's creation entry
- **THEN** its open work, retained result and crew Record link remain durable;
  replay cursor expiry grants no permission to delete them
