## ADDED Requirements

### Requirement: Incremental coverage of the log window

Repeated usage refreshes SHALL advance through discovered logs within the seven-UTC-day window, reusing unchanged numeric results. The private host cache SHALL retain at most 8,192 files and 32 MiB of encoded state. Collection and response bounds SHALL remain fixed and disclose incomplete coverage to every consumer.

#### Scenario: A week exceeds one refresh's parsing allowance

- **WHEN** a stable discovered week contains more than 64 ordinary logs per harness, fits the cache and response bounds, and refreshes continue within the UTC day
- **THEN** later refreshes SHALL read remaining logs and eventually return all their retained numeric usage without rereading unchanged logs or discarding earlier results
- **AND** each refresh SHALL parse at most 64 ordinary files per harness, within 384 numeric files including at most 128 exact bound files, plus at most 64 older Codex identity-only files; existing discovery, byte, line and deadline bounds still apply

#### Scenario: A remaining bound prevents full coverage

- **WHEN** discovery, parsing, cache continuity or response capacity prevents a complete observation
- **THEN** the shared read SHALL disclose partial or truncated coverage, never claim an unread log was read, and never treat unknown usage as measured zero

#### Scenario: Cached files change, disappear or cross UTC midnight

- **WHEN** a previously read file changes, disappears, or its daily verification expires
- **THEN** the same containment, identity, rewrite and UTC rebuild rules SHALL apply; deferred work SHALL remain retryable and earlier numeric parser state SHALL NOT silently substitute for a complete fresh read
