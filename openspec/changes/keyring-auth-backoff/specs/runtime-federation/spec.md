## ADDED Requirements

### Requirement: Authentication retry pacing
World SHALL distinguish SSH authentication failures, including denied permissions and passphrase or agent refusal, from network failures when retrying event subscriptions or saved-host connections. Authentication retries SHALL use exponentially growing jittered delays capped at five minutes, continue without an attempt limit, and reset after success or explicit Reconnect. Stopping or disconnecting SHALL cancel the pending retry.

#### Scenario: Credentials remain locked
- **WHEN** successive subscriptions fail authentication
- **THEN** retries use growing delay windows up to the cap rather than the network retry interval
- **AND** a network failure retains the network retry interval

#### Scenario: Reconnect or successful subscription
- **WHEN** the user explicitly reconnects during an authentication wait, or a subscription succeeds
- **THEN** Reconnect attempts immediately and subsequent authentication failures start with the initial delay window

#### Scenario: Network changes while credentials are locked
- **WHEN** the network address changes during an authentication delay
- **THEN** World preserves that delay rather than waking the retry early
- **AND** host-key and unsupported-platform failures remain non-retryable
