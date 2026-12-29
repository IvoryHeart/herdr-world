## ADDED Requirements

### Requirement: Never give up on a saved host

World SHALL keep retrying a saved, auto-connecting host while its failures are retryable. It SHALL use capped exponential backoff with jitter and no attempt limit, and reset the backoff once a connection has stayed up for the stable period. A tunnel whose local socket does not appear in time and an ssh process that does not exit SHALL be retryable. Authentication, host-key, invalid remote HOME and unclassified failures SHALL remain permanent.

#### Scenario: A host fails many times, then comes back

- **WHEN** buildbox's SSH tunnel fails to create its local socket more times than the old attempt limit, and then succeeds
- **THEN** World is still retrying and reconnects buildbox without user action

#### Scenario: A connection stays up

- **WHEN** buildbox reconnects and stays up for the stable period, and then drops
- **THEN** World retries it starting again from the base delay

### Requirement: Published host connection state

For each host that is not ready, `world.snapshot` SHALL publish on the connection's `authority`:
- its state;
- `retry_at`, the next automatic try, only while reconnecting;
- `reason`, the last error, when there is one;
- `reconnect: true`.

A browser that cannot reach World SHALL NOT offer Reconnect.

#### Scenario: A host is reconnecting

- **WHEN** buildbox is down and World will try again at a later time
- **THEN** `world.snapshot` publishes `reconnecting`, that `retry_at`, the last error and `reconnect: true` for buildbox

### Requirement: Reconnect a host now

`connections.reconnect_host` SHALL try every runtime connection of a saved host at once, reset its backoff, cancel any pending retry and rediscover the host's runtimes. It SHALL NOT act on another host's connections. `herdr-world connections reconnect <id>` SHALL call it on the live service and exit with success only when the host is ready.

#### Scenario: Reconnect from the CLI

- **WHEN** buildbox is in `error` and the user runs `herdr-world connections reconnect buildbox`
- **THEN** World tries buildbox's runtimes at once, and the command reports the host's state
