## ADDED Requirements

### Requirement: Agents still being recorded

While World has not yet recorded the agents a read saw on a connection, the
World snapshot SHALL mark that connection `agents_reading`, and
`herdr-world ls --json` SHALL show the marker on that host. Once the record is
saved, World SHALL publish a new revision that carries each agent's
`agent_id` and conversation and drops the marker. A reply SHALL NOT wait for
the store.

#### Scenario: First read after a start
- **WHEN** World starts with agents running, no browser is open, and `herdr-world ls --json` asks before World has recorded the first read's agents
- **THEN** the answer marks that host `agents_reading: true`, and the next answer after the record is saved names each agent's `agent_id` and conversation without the marker

#### Scenario: Every view agrees
- **WHEN** a connection is marked `agents_reading`
- **THEN** the browser replica and `herdr-world ls --json` carry the same marker from the same revision
