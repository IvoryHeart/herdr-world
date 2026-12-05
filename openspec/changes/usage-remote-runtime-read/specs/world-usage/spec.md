## MODIFIED Requirements

### Requirement: Numeric usage entities from host connectors

World SHALL collect usage by default from available Claude, Codex, Pi and Gemini session files through each service-owned local or SSH runtime.

#### Scenario: Numeric usage identity, privacy and bounds

- **WHEN** World collects harness usage
- **THEN** Usage SHALL be view-neutral World entities, with deterministic digest-derived identity, source provenance, qualified connection ID and runtime generation. Published observations SHALL contain only validated numeric counters, model identifiers, timestamps and opaque attribution/deduplication evidence, never conversation content, transcript paths, native session IDs or raw source errors. A bounded private parser/offset cache MAY retain file metadata, never content: in the local worker for World's own computer, and in World's memory for a remote host. It SHALL be dropped on runtime generation change. Reads SHALL NOT allocate durable ID records. Unsupported formats and missing prerequisites SHALL be explicit.

#### Scenario: Default collection without OTel
- **WHEN** a host has readable supported harness logs and no OTel configuration
- **THEN** World returns numeric usage with harness-log provenance and no telemetry setup requirement

#### Scenario: SSH collection
- **WHEN** a remote host is collected, over SSH or through a herdr-core connection
- **THEN** World SHALL run the numeric projection itself and read the host's files only through that host's qualified connection and generation: herdr-core's `file.read` and `machine.exec` with an argument list and no shell, or plain `sh` commands over the Herdr TUI connection's SSH
- **AND** the host SHALL need nothing beyond `sh` and the runtime (no Bun, Node or Python); a missing capability SHALL make the read unavailable and never select another connection or local files

## ADDED Requirements

### Requirement: Limits per host

Each host SHALL show only its own account's usage and limits, because accounts
can differ between machines.

#### Scenario: A host's limits are its own

- **WHEN** World reads limits for a host
- **THEN** they SHALL come only from that host's logs and that host's harness login, never from another host's or World's own computer's
- **AND** World's status-line cache file SHALL be read only on World's own computer

#### Scenario: A remote account read keeps the token in the header

- **WHEN** World reads a harness's limits through its login on a remote host
- **THEN** World SHALL read only the harness's own credentials on that host through the host's connection and make the request itself; the token SHALL appear only in that request's header and never in a command line, log, event, RPC payload or store
- **AND** a host without the harness's login SHALL report it as not signed in, with no error
