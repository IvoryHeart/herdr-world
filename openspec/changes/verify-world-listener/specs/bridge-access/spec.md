## ADDED Requirements

### Requirement: Authenticate local HTTPS listeners

World SHALL verify the intended listener certificate and loopback name before sending CLI or sibling credentials over HTTPS and SHALL refuse redirects for local credential requests.

#### Scenario: Listener identity cannot be confirmed

- **WHEN** the configured or reported certificate is missing, invalid, for a different address or different from the listener certificate
- **THEN** no credential reaches that listener

#### Scenario: Self-signed listener

- **WHEN** the intended listener presents its valid configured self-signed certificate for the loopback address
- **THEN** the local client can authenticate to that listener
