## ADDED Requirements

### Requirement: A cross-World peer endpoint for shares only

World MAY accept peer calls from another person's World beyond loopback only for a share both Worlds hold. Each call SHALL be admitted by a verified identity (from an identity adapter, Tailscale in version 1) and by World's own grant, and SHALL be denied otherwise.

#### Scenario: Identity without a grant

- **WHEN** a tailnet peer with a verified identity but no grant calls the peer endpoint
- **THEN** World refuses it before reading the request body

### Requirement: Remote actors denied by default

Remote actors (a remote World, a remote person) SHALL be new actors, denied for every verb unless that verb allows them.

#### Scenario: A verb not allowed for remote actors

- **WHEN** Dev B's World calls a verb whose policy denies remote actors
- **THEN** World refuses it, whatever scopes the grant holds

### Requirement: No public exposure

The peer endpoint SHALL NOT be exposed publicly: Tailscale Serve only, never Funnel. The browser SHALL stay on one World origin.

#### Scenario: Funnel requested

- **WHEN** a configuration would publish the peer endpoint through Tailscale Funnel or any public address
- **THEN** World refuses to start the endpoint and names the setting
