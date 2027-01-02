## ADDED Requirements

### Requirement: Unreadable GitHub login retry pacing
When the GitHub CLI cannot read or use its login, World SHALL retain the existing published not-connected guidance and delay automatic authentication reads with exponentially growing jittered windows capped at five minutes. World SHALL keep retrying while sources are requested, reset the delay after success, and retry immediately on explicit Refresh Sources. Missing CLI and network failures SHALL retain their existing refresh policy.

#### Scenario: Locked login under repeated snapshot requests
- **WHEN** gh authentication fails and browsers continue requesting sources
- **THEN** snapshots show the existing not-connected state without another gh invocation before the authentication delay expires
- **AND** repeated failures increase the delay window up to the cap

#### Scenario: Credentials recover
- **WHEN** Refresh Sources is requested during the delay or an automatic attempt succeeds
- **THEN** the explicit refresh attempts immediately and a successful refresh resets authentication backoff
